import { expect, it } from 'vitest'
import { parseConversationId } from '../../../lib/ids.shared.ts'
import { documentPaths, listDocuments, omitted } from '../points.web.ts'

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
  const { paths, rest } = documentPaths(offered, {})
  expect([paths.length, paths[0], rest.length]).toEqual([200, '/n/204.md', 5])
  expect(listDocuments(offered, {}, undefined)).toHaveLength(200)
})

it('joins a thread to a listed alias even when the cap leaves its own path out', () => {
  const offered = Array.from({ length: 200 }, (_, at) => ({
    key: String(at),
    path: at === 199 ? '~/notes/a.md' : `/n/${at}.md`,
    title: String(at),
    at,
  }))
  const threads = { '/home/notes/a.md': { id: seven, from: one, path: 'a.md' } }
  const { paths, rest } = documentPaths(offered, threads)
  expect(rest).toEqual(['/home/notes/a.md'])
  const listed = listDocuments(offered, threads, [
    { path: '~/notes/a.md', readable: true, absolute: '/home/notes/a.md', mtime: 1 },
  ])
  expect(paths).toHaveLength(200)
  expect(listed.find((document) => document.path === '~/notes/a.md')?.thread).toBe(seven)
  expect(omitted(rest, listed)).toBe(0)
})
