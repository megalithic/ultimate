import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { bundle } from '../bundle.ts'
import { entries } from './zip-helper.ts'

it('bundles markdown and guarded images, skipping escapes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'reader-bundle-'))
  try {
    const root = join(dir, 'root')
    await mkdir(root)
    await writeFile(join(dir, 'outside.png'), 'outside')
    await writeFile(join(root, 'inside.png'), 'pixels')
    await symlink(join(dir, 'outside.png'), join(root, 'linked.png'))
    const text =
      '# Notes\n![ok](inside.png)\n![out](outside.png)\n![link](linked.png)\n![climb](../outside.png)'
    await symlink(join(dir, 'outside.png'), join(root, 'outside.png'))
    await writeFile(join(root, 'notes.md'), text)
    const result = await bundle('notes.md', [root])
    expect(entries(Buffer.from(result.data, 'base64'))).toEqual({
      'notes.md': text,
      'inside.png': 'pixels',
    })
    expect(result.skipped).toEqual(['outside.png', 'linked.png', '../outside.png'])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
