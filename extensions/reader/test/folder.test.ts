import { mkdtemp, mkdir, writeFile, symlink, rm, utimes } from 'node:fs/promises'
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
    await utimes(join(root, 'a.md'), 1_000, 1_000)
    await utimes(join(root, 'b.markdown'), 2_000, 2_000)
    await symlink(join(root, 'a.md'), join(root, 'link.md'))
    await symlink(join(root, 'child'), join(root, 'linked'))
    expect(await readFolder({ path: 'a.md' }, [root])).toEqual({
      root,
      folder: '',
      files: [
        { name: 'b.markdown', path: 'b.markdown', mtime: 2_000_000, description: 'text' },
        { name: 'a.md', path: 'a.md', mtime: 1_000_000, title: 'Alpha', description: 'First.' },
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

it('lists files newest first, by modification time, then by name', async () => {
  const root = await mkdtemp(join(tmpdir(), 'reader-folder-'))
  try {
    const times = {
      'epoch.md': 0,
      'a-old.md': 1_000,
      'z-new.md': 3_000,
      'm-mid.md': 2_000,
      'b-mid.md': 2_000,
    }
    for (const [name, seconds] of Object.entries(times)) {
      await writeFile(join(root, name), `# ${name}`)
      await utimes(join(root, name), seconds, seconds)
    }
    const { files } = await readFolder({ path: 'a-old.md' }, [root])
    expect(files.map((file) => file.name)).toEqual([
      'z-new.md',
      'b-mid.md',
      'm-mid.md',
      'a-old.md',
      'epoch.md',
    ])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
