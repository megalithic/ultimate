import { createAgent } from '@ui-sdk/solid/agent'
import { expect, it, vi } from 'vitest'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { FolderEntries } from '../../folder.solid.tsx'

const agent = createAgent()

it('renders folder controls with distinct agent names and marks the current file', async () => {
  const open = vi.fn<(path: string) => void>()
  const view = renderSolid(() => (
    <FolderEntries
      current="a.md"
      onOpen={open}
      data={{
        root: '/project',
        folder: '',
        files: [
          { name: 'a.md', path: 'a.md' },
          { name: 'b.md', path: 'b.md' },
        ],
        folders: [{ name: 'child', path: 'child' }],
        truncated: false,
      }}
    />
  ))
  expect(view.querySelector('[aria-current="page"]')?.textContent).toBe('a.md')
  view.querySelector<HTMLButtonElement>('[aria-label="Read file b.md"]')!.click()
  expect(open).toHaveBeenCalledWith('b.md')
  await expectDistinctAgentNames(agent)
})
