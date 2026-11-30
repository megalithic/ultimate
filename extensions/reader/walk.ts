import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { ignoring, isAccessDenied, isMissing, isPermissionDenied } from '../../lib/errors.shared.ts'
import { MARKDOWN } from './paths.ts'

export const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'deps', '_build'])
const LIMITS = { results: 2000, dirs: 5000, entries: 50_000, depth: 8 }

export async function walkMarkdown(
  root: string,
  signal?: AbortSignal,
  caps: Partial<typeof LIMITS> = {},
) {
  const limits = { ...LIMITS, ...caps }
  const queue = [{ path: '', depth: 0 }]
  const paths: string[] = []
  let entries = 0
  let truncated = false
  for (let index = 0; index < queue.length; index++) {
    signal?.throwIfAborted()
    const dir = queue[index]
    const children = await readdir(join(root, dir.path), {
      withFileTypes: true,
    }).catch(ignoring(isMissing, isAccessDenied, isPermissionDenied))
    signal?.throwIfAborted()
    for (const entry of children ?? []) {
      signal?.throwIfAborted()
      if (entries >= limits.entries) return { paths, truncated: true }
      entries++
      const path = join(dir.path, entry.name)
      if (entry.isDirectory()) {
        if (entry.name.startsWith('.') || SKIP.has(entry.name)) continue
        if (dir.depth >= limits.depth || queue.length >= limits.dirs) {
          truncated = true
          continue
        }
        queue.push({ path, depth: dir.depth + 1 })
      } else if (entry.isFile() && MARKDOWN.test(entry.name)) {
        paths.push(path)
        if (paths.length >= limits.results) return { paths, truncated: true }
      }
    }
  }
  return { paths, truncated }
}
