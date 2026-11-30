import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { temp } from '../../../test/helpers.ts'
import { readFolder } from '../folder.ts'
import {
  activeGrants,
  allowsSiblings,
  grantFile,
  readImage,
  readResolved,
  resolveMarkdown,
} from '../paths.ts'
import type { GrantAccess } from '../paths.ts'
import { threadFor } from '../threads.ts'
import { parseConversationId } from '../../../lib/ids.shared.ts'

const cleanup: string[] = []
afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

async function fixture() {
  const base = await realpath(await mkdtemp(join(process.cwd(), '.reader-grants-')))
  cleanup.push(base)
  const project = join(base, 'project')
  const folder = join(base, 'plans')
  const other = join(base, 'other')
  for (const dir of [project, folder, other, join(folder, 'sub')]) await mkdir(dir)
  for (const path of [
    join(folder, 'a.md'),
    join(folder, 'b.md'),
    join(folder, 'sub/c.md'),
    join(other, 'a.md'),
  ])
    await writeFile(path, '# File')
  await writeFile(join(folder, 'shot.png'), 'image')
  const absolute = (await grantFile(join(folder, 'a.md'))).absolute
  const access: GrantAccess = {
    grants: [{ absolute, time: Date.now() }],
    home: base,
  }
  return { base, project, folder, other, absolute, access, roots: [project] }
}

it('reads an exact grant but not another folder or subfolder', async () => {
  const { absolute, access, roots, folder, other } = await fixture()
  const file = await resolveMarkdown(absolute, roots, access)
  expect(file).toMatchObject({ absolute, path: 'a.md', root: folder })
  expect((await readResolved(file)).text).toBe('# File')
  for (const path of [join(other, 'a.md'), join(folder, 'sub/c.md')])
    await expect(resolveMarkdown(path, roots, access)).rejects.toThrow(
      /outside the project|No such file/,
    )
})

it('never resolves a relative filename against a grant', async () => {
  const { access, roots } = await fixture()
  await expect(resolveMarkdown('a.md', roots, access)).rejects.toThrow(/No such file/)
  await expect(resolveMarkdown('../plans/a.md', roots, access)).rejects.toThrow(
    /outside the project/,
  )
})

it('reads direct markdown and image siblings and lists only readable files, never subfolders', async () => {
  const { absolute, access, roots, folder } = await fixture()
  expect(
    (await readResolved(await resolveMarkdown(join(folder, 'b.md'), roots, access))).text,
  ).toBe('# File')
  expect(await readImage(join(folder, 'shot.png'), roots, access)).toEqual({
    data: Buffer.from('image').toString('base64'),
    mimeType: 'image/png',
  })
  expect(await readFolder({ path: absolute }, roots, access)).toMatchObject({
    files: [
      { name: 'a.md', path: 'a.md' },
      { name: 'b.md', path: 'b.md' },
    ],
    folders: [],
  })
  await expect(readFolder({ dir: folder }, roots, access)).rejects.toThrow(/outside the project/)
})

it('restricts siblings at home, filesystem root and temp roots, while keeping exact grants', async () => {
  const { absolute, access, roots, folder } = await fixture()
  const homeAccess = { ...access, home: folder }
  expect((await readResolved(await resolveMarkdown(absolute, roots, homeAccess))).text).toBe(
    '# File',
  )
  await expect(resolveMarkdown(join(folder, 'b.md'), roots, homeAccess)).rejects.toThrow(
    /outside the project/,
  )
  expect((await readFolder({ path: absolute }, roots, homeAccess)).files).toHaveLength(1)
  expect(await allowsSiblings('/', access.home)).toBe(false)
  for (const dir of [
    '/tmp',
    '/private/tmp',
    '/var/folders',
    '/private/var/folders',
    '/private/tmp/nested',
  ])
    expect(await allowsSiblings(dir, access.home)).toBe(false)
  const tmp = await realpath(await temp('reader-grant-'))
  const path = join(tmp, 'a.md')
  await writeFile(path, '# Temp')
  await writeFile(join(tmp, 'b.md'), '# Sibling')
  const tempAccess = {
    ...access,
    grants: [{ absolute: (await grantFile(path)).absolute, time: Date.now() }],
  }
  expect((await readResolved(await resolveMarkdown(path, roots, tempAccess))).text).toBe('# Temp')
  await expect(resolveMarkdown(join(tmp, 'b.md'), roots, tempAccess)).rejects.toThrow(
    /outside the project/,
  )
})

it('expands ~/ for explicit grants and granted reads, not project paths', async () => {
  const { folder, absolute, access, roots } = await fixture()
  expect((await grantFile('~/a.md', folder)).absolute).toBe(absolute)
  expect((await resolveMarkdown('~/a.md', roots, { ...access, home: folder })).absolute).toBe(
    absolute,
  )
  await expect(resolveMarkdown('~/a.md', roots)).rejects.toThrow(/Home paths/)
  await expect(grantFile('a.md', folder)).rejects.toThrow(/absolute/)
})

it('expires grants after 30 days and keeps only the newest 200', async () => {
  const { absolute, access, roots } = await fixture()
  const now = Date.now()
  const old = { absolute, time: now - 30 * 24 * 60 * 60 * 1000 }
  await expect(resolveMarkdown(absolute, roots, { ...access, grants: [old], now })).rejects.toThrow(
    /outside the project/,
  )
  const grants = Array.from({ length: 201 }, (_, time) => ({
    absolute: String(time),
    time: now + time,
  }))
  expect(activeGrants([old, ...grants], now)).toEqual(grants.slice(1))
})

it('uses the same pure resolver for a granted file thread', async () => {
  const { absolute, access, roots } = await fixture()
  const file = await resolveMarkdown(absolute, roots, access)
  const id = parseConversationId(2)
  const from = parseConversationId(1)
  const result = await threadFor(
    {
      find: async () => undefined,
      branch: async () => ({ id }),
      record: async () => {},
    },
    file,
    from,
  )
  expect(result).toMatchObject({
    started: true,
    thread: { id, from, path: 'a.md' },
  })
})

it.runIf(process.platform === 'darwin')(
  'stores a symlink grant as a real path and guards a later parent swap',
  async () => {
    const { base, absolute, roots } = await fixture()
    const link = join(base, 'link.md')
    await symlink(absolute, link)
    const stored = await grantFile(link)
    expect(stored.absolute).toBe(absolute)
    const access = {
      grants: [{ absolute: stored.absolute, time: Date.now() }],
      home: base,
    }
    const file = await resolveMarkdown(link, roots, access)
    const original = join(base, 'original')
    await rename(join(base, 'plans'), original)
    await symlink(original, join(base, 'plans'))
    await expect(readResolved(file)).rejects.toThrow(/changed while it was read/)
  },
)
