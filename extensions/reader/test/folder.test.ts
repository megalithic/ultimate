import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readFolder } from '../folder.ts'

it('lists root siblings and subfolders without hidden, skipped or symlink entries', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reader-folder-'))
  try {
    await Promise.all(
      ['a.md', 'b.markdown', '.hidden.md', 'other.txt'].map((name) =>
        writeFile(join(root, name), 'text'),
      ),
    )
    await writeFile(join(root, 'a.md'), '---\ntitle: Alpha\n---\n# Heading\n\nFirst. Second.')
    await Promise.all(['child', '.hidden', 'node_modules'].map((name) => mkdir(join(root, name))))
    await symlink(join(root, 'a.md'), join(root, 'link.md'))
    await symlink(join(root, 'child'), join(root, 'linked'))
    expect(await readFolder({ path: 'a.md' }, [root])).toEqual({
      root,
      folder: '',
      files: [
        { name: 'a.md', path: 'a.md', title: 'Alpha', description: 'First.' },
        { name: 'b.markdown', path: 'b.markdown', description: 'text' },
      ],
      folders: [{ name: 'child', path: 'child' }],
      truncated: false,
    })
    expect((await readFolder({ dir: 'child' }, [root])).folder).toBe('child')
    await expect(readFolder({ dir: '..' }, [root])).rejects.toThrow('Folder is outside')
    await expect(readFolder({ dir: 'linked' }, [root])).rejects.toThrow('Folder is outside')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
