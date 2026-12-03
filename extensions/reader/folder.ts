import { readdir, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { ignoring, isMissing } from '../../lib/errors.shared.ts'
import { summaryOf } from './blocks.shared.ts'
import { inside, MARKDOWN, readHead, real, resolveMarkdown } from './paths.ts'
import type { GrantAccess } from './paths.ts'
import type { ReaderFolder } from './refs.ts'
import { SKIP } from './walk.ts'

async function directory(input: unknown, roots: readonly string[]) {
  if (typeof input !== 'string' || input.includes('\0') || input.startsWith('~'))
    throw new Error('Name a project folder')
  for (const path of roots) {
    const root = await real(path)
    if (!root) continue
    const candidate = resolve(root, input)
    const target = await real(candidate)
    if (!target || target !== candidate || (target !== root && !inside(root, target))) continue
    if (!(await stat(target)).isDirectory()) continue
    return { root, absolute: target }
  }
  throw new Error('Folder is outside the project, symlinked or missing')
}

export async function readFolder(
  args: { path?: unknown; dir?: unknown },
  roots: readonly string[],
  access?: GrantAccess,
): Promise<ReaderFolder> {
  const location =
    args.dir !== undefined
      ? await directory(args.dir, roots)
      : await resolveMarkdown(args.path, roots, access).then((file) => ({
          granted: file.granted,
          root: file.root,
          absolute: dirname(file.absolute),
        }))
  const { root, absolute } = location
  const granted = 'granted' in location && location.granted
  const entries = await readdir(absolute, { withFileTypes: true })
  const files: { name: string; path: string }[] = []
  const folders: ReaderFolder['folders'] = []
  for (const entry of entries.slice(0, 500)) {
    if (entry.name.startsWith('.') || SKIP.has(entry.name) || entry.isSymbolicLink()) continue
    const item = {
      name: entry.name,
      path: relative(root, join(absolute, entry.name)),
    }
    if (granted) {
      if (!entry.isFile() || !MARKDOWN.test(entry.name)) continue
      try {
        await resolveMarkdown(join(absolute, entry.name), roots, access)
      } catch (error) {
        if (!(error instanceof Error)) throw error
        continue
      }
      files.push(item)
    } else if (entry.isDirectory()) folders.push(item)
    else if (entry.isFile() && MARKDOWN.test(entry.name)) files.push(item)
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const described = await Promise.all(
    files.map(async (file) => {
      const path = join(absolute, file.name)
      const [head, stats] = await Promise.all([
        readHead(path),
        stat(path).catch(ignoring(isMissing)),
      ])
      if (!stats) return []
      const dated = { ...file, mtime: stats.mtimeMs }
      return [head === undefined ? dated : { ...dated, ...summaryOf(head) }]
    }),
  ).then((all) => all.flat())
  const newest = (a: { name: string; mtime: number }, b: { name: string; mtime: number }) =>
    b.mtime - a.mtime || byName(a, b)
  return {
    root,
    folder: relative(root, absolute),
    files: described.toSorted(newest),
    folders: folders.toSorted(byName),
    truncated: entries.length > 500,
  }
}
