import { expect, it } from 'vitest'
import { parseConversationId } from '../../../lib/ids.ts'
import { documentPaths, listDocuments } from '../points.ts'

const one = parseConversationId(1)
const seven = parseConversationId(7)
const nine = parseConversationId(9)

it('merges offered documents with threaded files by real path, newest first', () => {
  const offered = [
    { key: 'a', path: '~/notes/old.md', title: 'Old', at: 1 },
    { key: 'b', path: '/notes/new.md', title: 'New', conversation: one, call: 'c1', at: 50 },
  ]
  const threads = {
    '/home/notes/old.md': { id: seven, from: one, path: 'old.md' },
    '/proj/plan.md': { id: nine, from: one, path: 'plan.md' },
  }
  const listed = listDocuments(offered, threads, [
    { path: '~/notes/old.md', readable: true, absolute: '/home/notes/old.md', mtime: 100 },
    { path: '/notes/new.md', readable: false },
    { path: '/home/notes/old.md', readable: true, absolute: '/home/notes/old.md', mtime: 100 },
    { path: '/proj/plan.md', readable: true, absolute: '/proj/plan.md', mtime: 70, title: 'Plan' },
  ])
  expect(listed.map((document) => [document.key, document.title, document.thread])).toEqual([
    ['a', 'Old', seven],
    ['thread:/proj/plan.md', 'Plan', nine],
    ['b', 'New', undefined],
  ])
  expect(listDocuments(offered, threads, undefined)).toHaveLength(4)
})

it('asks for at most 200 paths, newest offers first, and counts the rest', () => {
  const offered = Array.from({ length: 205 }, (_, at) => ({
    key: String(at),
    path: `/n/${at}.md`,
    title: String(at),
    at,
  }))
  const { paths, more } = documentPaths(offered, {})
  expect([paths.length, paths[0], more]).toEqual([200, '/n/204.md', 5])
  expect(listDocuments(offered, {}, undefined)).toHaveLength(200)
})
