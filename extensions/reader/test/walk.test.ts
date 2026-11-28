import { mkdir, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { temp } from '../../../test/helpers.ts'
import { walkMarkdown } from '../walk.ts'

it('lists markdown breadth-first without hidden, generated or symlinked directories', async () => {
  const root = await temp('reader-walk-')
  const outside = await temp('reader-outside-')
  await writeFile(join(outside, 'secret.md'), '# outside')
  for (const name of [
    'node_modules',
    '.git',
    'dist',
    'build',
    'deps',
    '_build',
    '.hidden',
    'docs',
  ]) {
    await mkdir(join(root, name))
    await writeFile(join(root, name, 'nested.md'), '# nested')
  }
  await symlink(outside, join(root, 'linked'))
  await symlink(join(outside, 'secret.md'), join(root, 'linked.md'))
  await writeFile(join(root, 'readme.MARKDOWN'), '# root')
  await writeFile(join(root, 'plain.txt'), 'plain')
  expect(await walkMarkdown(root)).toEqual({
    paths: ['readme.MARKDOWN', join('docs', 'nested.md')],
    truncated: false,
  })
})

it('stops at the markdown result cap', async () => {
  const root = await temp('reader-cap-')
  for (const name of ['a.md', 'b.md', 'c.md']) await writeFile(join(root, name), '# file')
  const result = await walkMarkdown(root, undefined, { results: 2 })
  expect(result.paths).toHaveLength(2)
  expect(result.paths.every((path) => path.endsWith('.md'))).toBe(true)
  expect(result.truncated).toBe(true)
})

it('reads at the depth cap but does not descend beyond it', async () => {
  const root = await temp('reader-depth-')
  await mkdir(join(root, 'one', 'two'), { recursive: true })
  await writeFile(join(root, 'root.md'), '# root')
  await writeFile(join(root, 'one', 'one.md'), '# one')
  await writeFile(join(root, 'one', 'two', 'two.md'), '# two')
  expect(await walkMarkdown(root, undefined, { depth: 1 })).toEqual({
    paths: ['root.md', join('one', 'one.md')],
    truncated: true,
  })
})
