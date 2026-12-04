import { crc32, deflateSync } from 'node:zlib'
import type { ImageContent, Message } from '@earendil-works/pi-ai'
import type { GenerationHooks, HookApi, ToolHooks } from '@earendil-works/pi-durable'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context'
import { createModels } from '@earendil-works/pi-ai/models'
import {
  fauxAssistantMessage,
  fauxProvider,
  fauxToolCall,
} from '@earendil-works/pi-ai/providers/faux'
import { AgentDoc, createRegistry, Harness, MemoryStorage } from '@earendil-works/pi-durable'
import { createTestExtensionHost } from '../../../test/helpers.ts'
import codingTools from '../server.ts'
import { createNodePhotonImages } from '@earendil-works/pi-durable/images/node'
import { expect, it } from 'vitest'
import { imageFitHooks } from '../image-fit.ts'

function png(width: number, height: number): ImageContent {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data])
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  const rows = Buffer.alloc((width + 1) * height, 128)
  for (let row = 0; row < height; row++) rows[row * (width + 1)] = 0
  const bytes = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
  return { type: 'image', data: bytes.toString('base64'), mimeType: 'image/png' }
}

function expectFits(image: ImageContent) {
  expect(image.mimeType).toBe('image/png')
  const bytes = Buffer.from(image.data, 'base64')
  expect(bytes.readUInt32BE(16)).toBeLessThanOrEqual(2000)
  expect(bytes.readUInt32BE(20)).toBeLessThanOrEqual(2000)
}

async function fixture() {
  const images = await createNodePhotonImages({ worker: false })
  const hooks = imageFitHooks(images)
  const tool = hooks[0].handlers as ToolHooks
  const generation = hooks[1].handlers as GenerationHooks
  const api = { snapshot: async () => undefined } as unknown as HookApi
  return { tool, generation, api }
}

it('fits an MCP-like tool image before it enters history', async () => {
  const { tool, api } = await fixture()
  const result = await tool.afterTool(
    { type: 'toolCall', name: 'mcp.export_png', id: 'export', arguments: {} },
    { output: [png(1029, 3168)] },
    api,
    context,
  )
  expect(result?.output).toHaveLength(1)
  const image = result!.output![0]
  expect(image.type).toBe('image')
  if (image.type !== 'image') throw new Error('Expected fitted image')
  expectFits(image)
})

it('repairs old history with 22 images without replacing the other image objects', async () => {
  const { generation, api } = await fixture()
  const small = png(12, 12)
  const tall = png(1029, 3168)
  const messages: Message[] = Array.from({ length: 22 }, (_, i) => ({
    role: 'user',
    content: [i === 10 ? tall : small],
    timestamp: 0,
  }))
  messages[10] = {
    role: 'toolResult',
    toolCallId: 'export',
    toolName: 'mcp.export_png',
    content: [tall],
    isError: false,
    timestamp: 0,
  }
  const result = await generation.beforeRequest({ messages }, api, context)
  expect(result?.messages).toHaveLength(22)
  for (const message of result!.messages) {
    if (typeof message.content === 'string') throw new Error('Expected blocks')
    const image = message.content[0]
    if (image.type !== 'image') throw new Error('Expected image')
    expectFits(image)
  }
  for (const index of Array.from({ length: 22 }, (_, i) => i).filter((i) => i !== 10)) {
    const message = result!.messages[index]
    expect(message).toBe(messages[index])
    expect((message.content as ImageContent[])[0]).toBe(small)
  }
  expect((messages[10].content as ImageContent[])[0]).toBe(tall)
})

it('returns undefined when no image exceeds the model limits', async () => {
  const { generation, api } = await fixture()
  const messages: Message[] = [{ role: 'user', content: [png(12, 12)], timestamp: 0 }]
  expect(await generation.beforeRequest({ messages }, api, context)).toBeUndefined()
})

it('fits stored tool-result images for an existing coding-tools-only agent before the provider request', async () => {
  const images = await createNodePhotonImages({ worker: false })
  const registry = createRegistry()
  registry.install(
    codingTools(
      createTestExtensionHost({
        images,
        home: '',
        userHome: '/home/someone',
        skills: () => [],
        need: () => ({}),
        onOpen: () => {},
        react: () => {},
      }),
    ),
  )
  const models = createModels()
  const faux = fauxProvider()
  let received: Message[] = []
  faux.setResponses([
    (request) => {
      received = request.messages
      return fauxAssistantMessage('Recovered')
    },
  ])
  models.setProvider(faux.provider)
  const harness = await Harness.open(new MemoryStorage(), { models, registry }, context)
  try {
    const conversation = await harness.root(context, {
      agent: { model: { provider: 'faux', modelId: 'faux-1' } },
    })
    const tall = png(1029, 3168)
    await conversation.commit(async (tx) => {
      ;(await tx.doc(AgentDoc, conversation.id)).extensions = ['coding-tools']
      await tx.appendEntry(conversation.id, {
        kind: 'pi.user',
        model: [
          { role: 'user', content: Array.from({ length: 21 }, () => png(12, 12)), timestamp: 0 },
        ],
      })
      await tx.appendEntry(conversation.id, {
        kind: 'pi.assistant',
        model: [
          fauxAssistantMessage([fauxToolCall('mcp.export_png', {}, { id: 'export' })], {
            stopReason: 'toolUse',
          }),
        ],
      })
      await tx.appendEntry(conversation.id, {
        kind: 'pi.tool-result',
        model: [
          {
            role: 'toolResult',
            toolCallId: 'export',
            toolName: 'mcp.export_png',
            content: [tall],
            isError: false,
            timestamp: 0,
          },
        ],
      })
    }, context)
    expect((await harness.snapshot(AgentDoc, conversation.id, context))?.extensions).toEqual([
      'coding-tools',
    ])
    const receipt = await conversation.submit({ type: 'input', content: 'Try again' }, context)
    expect(await receipt.wait(context)).toMatchObject({ status: 'done' })
    const result = received.find((message) => message.role === 'toolResult')
    expect(result).toBeDefined()
    if (result?.role !== 'toolResult') throw new Error('Expected tool result at provider')
    expect(result.content).toHaveLength(1)
    const image = result.content[0]
    if (image.type !== 'image') throw new Error('Expected image at provider')
    expectFits(image)
  } finally {
    await harness.close(context)
  }
})
