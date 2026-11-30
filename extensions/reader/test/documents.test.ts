import { expect, it } from 'vitest'
import { parseConversationId } from '../../../lib/ids.ts'
import { listDocuments } from '../points.ts'

it('merges offered documents with threaded files, newest first, without duplicates', () => {
  const one = parseConversationId(1)
  const seven = parseConversationId(7)
  const nine = parseConversationId(9)
  const listed = listDocuments(
    [
      { key: 'a', path: '/notes/old.md', title: 'Old', at: 1 },
      { key: 'b', path: '/notes/new.md', title: 'New', conversation: one, call: 'c1', at: 5 },
    ],
    {
      '/notes/old.md': { id: seven, from: one, path: 'old.md' },
      '/proj/plan.md': { id: nine, from: one, path: 'plan.md' },
    },
  )
  expect(listed.map((document) => [document.path, document.thread])).toEqual([
    ['/notes/new.md', undefined],
    ['/notes/old.md', seven],
    ['/proj/plan.md', nine],
  ])
  expect(listed.at(-1)).toMatchObject({ title: 'plan.md', conversation: one })
})
