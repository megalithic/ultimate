import type { ConversationId } from '@earendil-works/pi-durable'
import { expect, it } from 'vitest'
import {
  answeredToday,
  arrange,
  inboxItems,
  kindCounts,
  keyOf,
  layout,
  linksOf,
  lead,
  selectionAfterChange,
  shown,
  toRow,
  UNLOADED,
} from '../../items.web.ts'
import type { Anchor, Selection, View } from '../../items.web.ts'
import type { InboxItem } from '../../points.web.ts'
import type { Message } from '../../../messages/refs.ts'

const ask = (id: number, at: number, fields: Partial<Message> = {}): Message => ({
  id,
  from: (40 + id) as ConversationId,
  to: 'user',
  text: `Question ${id}`,
  at,
  reply: true,
  state: 'delivered',
  ...fields,
})

const log = [
  ask(1, 100),
  ask(2, 200, { state: 'answered' }),
  ask(3, 300),
  ask(4, 400, { reply: false }),
  ask(5, 500, { to: 7 as ConversationId }),
  ask(6, 600, { state: 'dismissed' }),
  ask(7, 700),
]

const item = (key: string, at: number): InboxItem => ({
  key,
  at,
  tag: 'shell',
  title: key,
  pane: null,
})

it('lists the open questions to the user and the provided items, oldest first', () => {
  expect(inboxItems(log).map((entry) => entry.key)).toEqual(['message:1', 'message:3', 'message:7'])
  const merged = inboxItems(log, [[item('shell:a', 350)], [item('mail:b', 50)]])
  expect(merged.map((entry) => entry.key)).toEqual([
    'mail:b',
    'message:1',
    'message:3',
    'shell:a',
    'message:7',
  ])
})

const newestFirst = (entries: Anchor[]) => entries.toReversed()

it('moves on to the next older item when the shown one is answered, to the newer one at the end', () => {
  const before = newestFirst(inboxItems(log))
  const selected = { key: 'message:3', at: 300, open: true }
  expect(shown(before, null)?.key).toBe('message:7')
  expect(shown(before, selected)?.key).toBe('message:3')
  const after = newestFirst(
    inboxItems(
      log.map((m) => (m.id === 3 ? { ...m, state: 'answered' as const } : m)),
      [[item('shell:old', 200)]],
    ),
  )
  expect(shown(after, selected)?.key).toBe('shell:old')
  expect(shown(after.slice(0, -1), { key: 'message:1', at: 100, open: false })?.key).toBe(
    'shell:old',
  )
  expect(shown([], selected)).toBeUndefined()
})

const step = (entries: Anchor[], selected: Selection) =>
  selectionAfterChange(entries, selected) ?? selected
const at = (key: string, time: number): Anchor => ({ key, at: time })

it('keeps the item that took the shown one’s place when a newer one arrives, mounted or not', () => {
  const [a, b, d] = [at('a', 10), at('b', 20), at('d', 40)]
  let selected = step([b, a], { key: 'c', at: 30, open: true })
  expect(selected).toEqual({ key: 'b', at: 20, open: true })
  selected = step([d, b, a], selected)
  expect(shown([d, b, a], selected)?.key).toBe('b')
})

it('waits for a linked key, then moves on from it by its real age', () => {
  const [a, b, c] = [at('a', 10), at('b', 20), at('c', 30)]
  let selected = step([c, a], { key: 'b', at: UNLOADED, open: true })
  expect(selected).toEqual({ key: 'b', at: UNLOADED, open: true })
  selected = step([c, b, a], selected)
  expect(selected).toEqual({ key: 'b', at: 20, open: true })
  selected = step([c, a], selected)
  expect(selected).toEqual({ key: 'a', at: 10, open: true })
})

it('moves forward past items of the same age', () => {
  const entries = arrange(inboxItems([], [[item('x:b', 10), item('x:a', 10), item('x:c', 20)]]))
  expect(entries.map((entry) => entry.key)).toEqual(['x:c', 'x:a', 'x:b'])
  const left = entries.filter((entry) => entry.key !== 'x:a')
  expect(shown(left, { key: 'x:a', at: 10, open: false })?.key).toBe('x:b')
})

it('reads a link as a key, a plain number as a message id', () => {
  expect(keyOf('12')).toBe('message:12')
  expect(keyOf(12)).toBe('message:12')
  expect(keyOf('shell:3')).toBe('shell:3')
  expect(keyOf('')).toBeUndefined()
})

it('uses inline Markdown text for rows and answered labels, without link URLs or images', () => {
  const pr = '[PR 1784](https://example.com/pr/1784)'
  const text = `**Remove the throttle: ${pr}**\n\nBody`
  const message = ask(1, 1, { text })
  expect(lead(text)).toEqual({ title: `Remove the throttle: ${pr}`, body: 'Body' })
  const row = (entries: Parameters<typeof arrange>[0]) =>
    toRow({ ...arrange(entries)[0], rank: 2, pinned: false })
  expect(row([{ key: 'message:1', at: 1, message }]).title).toBe('Remove the throttle: PR 1784')
  expect(
    row([
      {
        key: 'shell:a',
        at: 1,
        item: { ...item('shell:a', 1), title: `${pr} ![image](https://example.com/image.png)` },
      },
    ]).title,
  ).toBe('PR 1784')
  const now = Date.now()
  expect(
    answeredToday([{ ...message, state: 'answered' }, ask(2, now, { from: 'user', re: 1 })], now)[0]
      .title,
  ).toBe('Remove the throttle: PR 1784')
  expect(
    row([
      {
        key: 'message:2',
        at: 1,
        message: ask(2, 1, { text: `## Remove the \`throttle\` _now_: ${pr}\nBody` }),
      },
    ]).title,
  ).toBe('Remove the throttle now: PR 1784')
})

it('turns every link on a card into one labelled target, skipping code blocks and the card itself', () => {
  const text = [
    '**Ready to test: the new picker**',
    'Preview at http://127.0.0.1:4799/?conversation=12, Tidewave at <http://localhost:4000/tidewave>.',
    'PR: [fix](https://github.com/acme/widgets/pull/42), issue https://github.com/acme/widgets/issues/7.',
    'Docs https://example.com/guide. Report in `~/notes/report.md` and ~/Downloads/shot.png; see message 31,',
    'message 30 (this card), #500 and #40 (the sender). http://127.0.0.1:4799/?conversation=12 again.',
    '```\nhttps://in-a-block.example.com\n```',
  ].join('\n')
  expect(linksOf([text], { message: 30, conversation: 40 as ConversationId })).toEqual([
    {
      kind: 'url',
      url: 'http://127.0.0.1:4799/?conversation=12',
      label: 'Preview :4799 #12',
      preview: true,
    },
    { kind: 'url', url: 'http://localhost:4000/tidewave', label: 'Tidewave :4000' },
    { kind: 'url', url: 'https://github.com/acme/widgets/pull/42', label: 'PR widgets#42' },
    { kind: 'url', url: 'https://github.com/acme/widgets/issues/7', label: 'Issue widgets#7' },
    { kind: 'url', url: 'https://example.com/guide', label: 'example.com' },
    { kind: 'path', path: '~/notes/report.md', label: 'report.md' },
    { kind: 'path', path: '~/Downloads/shot.png', label: 'shot.png' },
    { kind: 'message', message: 31, label: 'Message 31' },
    { kind: 'conversation', conversation: 500, label: '#500' },
  ])
})

it('reads paths in prose and link destinations, reference links, and keeps explicit destinations whole', () => {
  const text = [
    'Logs in /tmp/report.md, notes [here](~/notes/report.md), [search](https://example.com/?q=why?).',
    'Try [the preview][demo]; an [undefined][nope] reference stays text.',
    '',
    '[demo]: http://localhost:4799/',
  ].join('\n')
  expect(linksOf([text]).map((link) => link.label)).toEqual([
    'report.md',
    'report.md',
    'example.com',
    'Preview :4799',
  ])
  expect(
    linksOf([text]).map((link) =>
      link.kind === 'url' ? link.url : link.kind === 'path' ? link.path : '',
    ),
  ).toEqual([
    '/tmp/report.md',
    '~/notes/report.md',
    'https://example.com/?q=why?',
    'http://localhost:4799/',
  ])
  const card = arrange(inboxItems([ask(1, 1, { text })]))[0]
  expect(card.kind).toBe('test')
})

const day = 24 * 60 * 60_000

it('lists everything newest first, each with its kind: a preview or ready-to-test question is a test', () => {
  const placed = arrange(
    inboxItems(
      [
        ask(1, 5 * day, { text: 'Try http://localhost:4799/' }),
        ask(2, 3 * day),
        ask(3, 1 * day, { text: '**Ready to test**: the picker' }),
      ],
      [
        [
          { ...item('x:act', 0), tag: 'action' },
          { ...item('x:art', 2 * day), tag: 'artifact' },
          { ...item('x:link', 4 * day), tag: 'link' },
          { ...item('x:pre', 6 * day), tag: 'preview' },
          { ...item('x:odd', 7 * day), tag: 'shell' },
        ],
      ],
    ),
  )
  expect(placed.map((entry) => [entry.key, entry.kind])).toEqual([
    ['x:odd', 'shell'],
    ['x:pre', 'test'],
    ['message:1', 'test'],
    ['x:link', 'link'],
    ['message:2', 'question'],
    ['x:art', 'artifact'],
    ['message:3', 'test'],
    ['x:act', 'action'],
  ])
  expect(kindCounts(placed)).toEqual([
    { kind: 'question', count: 1 },
    { kind: 'test', count: 3 },
    { kind: 'action', count: 1 },
    { kind: 'artifact', count: 1 },
    { kind: 'link', count: 1 },
    { kind: 'shell', count: 1 },
  ])
})

const now = 10 * day
const kinded = (key: string, time: number, kind = 'action') => ({ key, at: time, kind })
const view = (fields: Partial<View> = {}): View => ({
  filter: 'all',
  pins: [],
  staleOnTop: true,
  expanded: [],
  now,
  ...fields,
})
const keysOf = (laid: ReturnType<typeof layout>) =>
  laid.blocks.map((block) => [block.id, block.rows.map((row) => row.key), block.hidden])

it('puts pinned items first and stale ones next, each shown once and at most three until expanded', () => {
  const entries = [
    kinded('new', now - 1000),
    kinded('p1', now - 2000),
    kinded('s1', now - 2 * day),
    kinded('s2', now - 3 * day),
    kinded('s3', now - 4 * day),
    kinded('s4', now - 5 * day),
    kinded('p2', now - 6 * day),
    kinded('p3', now - 7 * day),
    kinded('p4', now - 8 * day),
  ]
  const pins = ['p1', 'p2', 'p3', 'p4'].map((key) => ({
    key,
    at: entries.find((entry) => entry.key === key)!.at,
  }))
  expect(keysOf(layout(entries, view({ pins })))).toEqual([
    ['pinned', ['p1', 'p2', 'p3'], 1],
    ['stale', ['s1', 's2', 's3'], 1],
    ['rest', ['new'], 0],
  ])
  const open = layout(entries, view({ pins, expanded: ['pinned', 'stale'] }))
  expect(keysOf(open)).toEqual([
    ['pinned', ['p1', 'p2', 'p3', 'p4'], 0],
    ['stale', ['s1', 's2', 's3', 's4'], 0],
    ['rest', ['new'], 0],
  ])
  expect(new Set(open.visible.map((row) => row.key)).size).toBe(entries.length)
  expect(open.visible.filter((row) => row.pinned).map((row) => row.key)).toEqual([
    'p1',
    'p2',
    'p3',
    'p4',
  ])
  expect(keysOf(layout(entries, view({ pins, selected: 's4' })))[1]).toEqual([
    'stale',
    ['s1', 's2', 's4'],
    1,
  ])
  expect(keysOf(layout(entries, view({ pins, selected: 's2' })))[1]).toEqual([
    'stale',
    ['s1', 's2', 's3'],
    1,
  ])
  expect(keysOf(layout(entries, view({ pins: pins.slice(0, 1), staleOnTop: false })))).toEqual([
    ['pinned', ['p1'], 0],
    ['rest', ['new', 's1', 's2', 's3', 's4', 'p2', 'p3', 'p4'], 0],
  ])
  const answeredAndAskedAgain = [kinded('p1', now - 500), ...entries.slice(2)]
  expect(keysOf(layout(answeredAndAskedAgain, view({ pins })))[0]).toEqual([
    'pinned',
    ['p2', 'p3', 'p4'],
    0,
  ])
})

it('filters every block by kind and leaves no block for a kind with nothing waiting', () => {
  const entries = [
    kinded('q', now - 1000, 'question'),
    kinded('a', now - 2000, 'action'),
    kinded('old-q', now - 2 * day, 'question'),
    kinded('pinned-a', now - 3 * day, 'action'),
  ]
  const pins = [{ key: 'pinned-a', at: now - 3 * day }]
  expect(keysOf(layout(entries, view({ pins, filter: 'question' })))).toEqual([
    ['stale', ['old-q'], 0],
    ['rest', ['q'], 0],
  ])
  expect(keysOf(layout(entries, view({ pins, filter: 'action' })))).toEqual([
    ['pinned', ['pinned-a'], 0],
    ['rest', ['a'], 0],
  ])
  expect(layout(entries, view({ filter: 'link' })).blocks).toEqual([])
})

it('hands the selection to the next row in the list when the shown one leaves', () => {
  const entries = [
    kinded('new', now - 1000),
    kinded('mid', now - 2000),
    kinded('pin', now - 3000),
    kinded('old', now - 2 * day),
  ]
  const pins = [{ key: 'pin', at: now - 3000 }]
  const { visible } = layout(entries, view({ pins }))
  expect(visible.map((row) => row.key)).toEqual(['pin', 'old', 'new', 'mid'])
  const pinned = { key: 'pin', at: now - 3000, rank: 0, open: true }
  const without = (key: string) => visible.filter((row) => row.key !== key)
  expect(selectionAfterChange(without('pin'), pinned)).toMatchObject({ key: 'old', rank: 1 })
  const latest = { key: 'new', at: now - 1000, rank: 2, open: true }
  expect(selectionAfterChange(without('new'), latest)).toMatchObject({ key: 'mid', rank: 2 })
  const last = { key: 'mid', at: now - 2000, rank: 2, open: false }
  expect(selectionAfterChange(without('mid'), last)).toMatchObject({ key: 'new', open: false })
})
