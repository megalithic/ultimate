import { basename, dirname, isAbsolute, posix, resolve } from 'node:path'
import { imagePath, imageRefs, isLocalHref } from './blocks.shared.ts'
import { readImage, readResolved, resolveMarkdown } from './paths.ts'
import type { GrantAccess } from './paths.ts'
import { zip } from './zip.ts'

const MAX_BYTES = 50 * 1024 * 1024

export async function bundle(input: unknown, roots: readonly string[], access?: GrantAccess) {
  const file = await readResolved(await resolveMarkdown(input, roots, access))
  const files = [{ name: basename(file.absolute), data: Buffer.from(file.text) }]
  const skipped: string[] = []
  for (const ref of imageRefs(file.text)) {
    const path = imagePath(ref)
    if (!isLocalHref(ref) || isAbsolute(path) || !path || path.startsWith('#')) continue
    const name = posix.normalize(path)
    if (name === '..' || name.startsWith('../') || name.includes('\\')) {
      skipped.push(ref)
      continue
    }
    if (files.some((entry) => entry.name === name)) continue
    try {
      const image = await readImage(resolve(dirname(file.absolute), path), roots, access)
      const data = Buffer.from(image.data, 'base64')
      const candidate = [...files, { name, data }]
      if (zip(candidate).length > MAX_BYTES) {
        skipped.push(ref)
        continue
      }
      files.push({ name, data })
    } catch {
      skipped.push(ref)
    }
  }
  return {
    name: `${basename(file.absolute)}.zip`,
    data: Buffer.from(zip(files)).toString('base64'),
    skipped,
  }
}
