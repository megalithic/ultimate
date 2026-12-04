import { createHash } from 'node:crypto'
import type { ImageContent, Message, TextContent } from '@earendil-works/pi-ai'
import { AgentDoc, defineExtension, GenerationTask, hook } from '@earendil-works/pi-durable'
import { createFitImagesExtension, fitImage } from '@earendil-works/pi-durable/images/fit'
import { imageLimits } from '@earendil-works/pi-durable/tools'
import type { ImageLimits } from '@earendil-works/pi-durable/tools'
import type { ExtensionHost } from '../../server/extensions.ts'

function dimensions(data: string) {
  const header = Buffer.from(data.slice(0, 48), 'base64')
  if (header.length >= 24 && header.subarray(0, 8).toString('hex') === '89504e470d0a1a0a')
    return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
  if (header.length >= 10 && /^GIF8[79]a$/.test(header.toString('ascii', 0, 6)))
    return { width: header.readUInt16LE(6), height: header.readUInt16LE(8) }
  if (
    header.length >= 30 &&
    header.toString('ascii', 0, 4) === 'RIFF' &&
    header.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const format = header.toString('ascii', 12, 16)
    if (format === 'VP8X')
      return { width: header.readUIntLE(24, 3) + 1, height: header.readUIntLE(27, 3) + 1 }
    if (format === 'VP8L' && header[20] === 0x2f) {
      const bits = header.readUInt32LE(21)
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }
    }
    if (format === 'VP8 ' && header.toString('hex', 23, 26) === '9d012a')
      return { width: header.readUInt16LE(26) & 0x3fff, height: header.readUInt16LE(28) & 0x3fff }
  }
  if (header[0] !== 0xff || header[1] !== 0xd8) return undefined
  const bytes = Buffer.from(data, 'base64')
  let offset = 2
  while (offset + 3 < bytes.length) {
    if (bytes[offset++] !== 0xff) return undefined
    while (bytes[offset] === 0xff) offset++
    const marker = bytes[offset++]
    if (marker === 0xda || marker === 0xd9) return undefined
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
    if (offset + 2 > bytes.length) return undefined
    const length = bytes.readUInt16BE(offset)
    if (length < 2 || offset + length > bytes.length) return undefined
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 7) return undefined
      return { width: bytes.readUInt16BE(offset + 5), height: bytes.readUInt16BE(offset + 3) }
    }
    offset += length
  }
  return undefined
}

export default function imageFit(host: ExtensionHost) {
  const cache = new Map<string, { limits: ImageLimits; block: ImageContent | TextContent }>()
  return defineExtension({
    name: 'image-fit',
    hooks: [
      ...createFitImagesExtension(host.images).hooks!,
      hook(GenerationTask, {
        beforeRequest: async (request, api, context) => {
          let limits: ImageLimits | undefined
          let messages: Message[] | undefined
          for (let i = 0; i < request.messages.length; i++) {
            const message = request.messages[i]
            if (
              (message.role !== 'user' && message.role !== 'toolResult') ||
              typeof message.content === 'string'
            )
              continue
            let content: (ImageContent | TextContent)[] | undefined
            for (let j = 0; j < message.content.length; j++) {
              const block = message.content[j]
              if (block.type !== 'image') continue
              const size = dimensions(block.data)
              if (!size) continue
              if (!limits) {
                const ref = (await api.snapshot(AgentDoc, api.conversationId, context))?.model
                const model =
                  ref === undefined ? undefined : api.models.getModel(ref.provider, ref.modelId)
                limits = imageLimits(model)
              }
              if (size.width <= limits.maxWidth && size.height <= limits.maxHeight) continue
              const key = createHash('sha256').update(block.data).digest('hex')
              let fitted = cache.get(key)
              if (
                !fitted ||
                fitted.limits.maxWidth !== limits.maxWidth ||
                fitted.limits.maxHeight !== limits.maxHeight ||
                fitted.limits.maxBytes !== limits.maxBytes
              ) {
                const result = await fitImage(
                  Buffer.from(block.data, 'base64'),
                  block.mimeType,
                  limits,
                  host.images,
                )
                fitted = {
                  limits,
                  block:
                    result.kind === 'omitted' ? { type: 'text', text: result.note } : result.image,
                }
                if (cache.size >= 64) cache.delete(cache.keys().next().value!)
                cache.set(key, fitted)
              }
              content ??= [...message.content]
              content[j] = fitted.block
            }
            if (content) {
              messages ??= [...request.messages]
              messages[i] = { ...message, content }
            }
          }
          return messages ? { messages } : undefined
        },
      }),
    ],
  })
}
