import { createAgent } from '@ui-sdk/solid/agent'
import { settle } from '@ui-sdk/core/testing'
import { expect, it, vi } from 'vitest'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { Documents } from '../../documents.solid.tsx'

vi.mock('@/sdk/solid', async (original) => ({
  ...(await original<typeof import('@/sdk/solid')>()),
  useAllProvided: () => () => [
    [
      { key: 'a', path: '/notes/a.md', title: 'Alpha', conversation: 3, call: 'c1', at: 2 },
      { key: 'b', path: '/notes/b.md', title: 'Beta', at: 1 },
    ],
  ],
  useDocOf: () => () => ({ threads: { '/notes/b.md': { id: 8, from: 3, path: 'b.md' } } }),
  useAction: () => ({
    data: () => ({
      files: [
        {
          path: '/notes/a.md',
          readable: true,
          absolute: '/notes/a.md',
          mtime: 1,
          title: 'Alpha plan',
        },
        { path: '/notes/b.md', readable: false },
      ],
    }),
    error: () => undefined,
    loading: () => false,
  }),
}))

const agent = createAgent()

it('lists documents with their summary title and distinct controls', async () => {
  const view = renderSolid(() => <Documents />)
  await settle()
  const text = view.querySelector('[aria-label="Reader documents"]')?.textContent ?? ''
  expect(text).toContain('Alpha plan')
  expect(text).toContain('Beta')
  expect(
    view.querySelector('[aria-label="Show the reading thread #8 of /notes/b.md"]'),
  ).not.toBeNull()
  await expectDistinctAgentNames(agent)
})
