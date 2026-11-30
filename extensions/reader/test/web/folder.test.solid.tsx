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
          { name: 'a.md', path: 'a.md', title: 'Alpha plan', description: 'What alpha is for.' },
          { name: 'b.md', path: 'b.md' },
        ],
        folders: [{ name: 'child', path: 'child' }],
        truncated: false,
      }}
    />
  ))
  const current = view.querySelector<HTMLElement>('[aria-current="page"]')!
  expect(current.textContent).toBe('Alpha plana.md')
  expect(current.title).toBe('What alpha is for.')
  expect(view.querySelector('[aria-label="Read file b.md"]')?.textContent).toBe('b.md')
  view.querySelector<HTMLButtonElement>('[aria-label="Read file b.md"]')!.click()
  expect(open).toHaveBeenCalledWith('b.md')
  await expectDistinctAgentNames(agent)
})
