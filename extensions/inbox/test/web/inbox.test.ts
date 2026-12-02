import type { ConversationId } from '@earendil-works/pi-durable'
import { expect, it } from 'vitest'
import {
  answeredToday,
  arrange,
  inboxItems,
  keyOf,
  linksOf,
  lead,
  selectionAfterChange,
  shown,
  toRow,
  UNLOADED,
} from '../../items.web.ts'
import type { Anchor, Selection } from '../../items.web.ts'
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

it('moves on to the next oldest when the shown item is answered', () => {
  const before = inboxItems(log)
  const selected = { key: 'message:3', at: 300, open: true }
  expect(shown(before, null)?.key).toBe('message:1')
  expect(shown(before, selected)?.key).toBe('message:3')
  const after = inboxItems(
    log.map((m) => (m.id === 3 ? { ...m, state: 'answered' as const } : m)),
    [[item('shell:old', 200)]],
  )
  expect(shown(after, selected)?.key).toBe('message:7')
  expect(shown(after.slice(0, -1), { key: 'message:7', at: 700, open: false })?.key).toBe(
    'shell:old',
  )
  expect(shown([], selected)).toBeUndefined()
})

const step = (entries: Anchor[], selected: Selection) =>
  selectionAfterChange(entries, selected) ?? selected
const at = (key: string, time: number): Anchor => ({ key, at: time })

it('keeps the item that took the shown one’s place when a newer one arrives, mounted or not', () => {
  const [a, b, d] = [at('a', 10), at('b', 20), at('d', 40)]
  let selected = step([a, b], { key: 'c', at: 30, open: true })
  expect(selected).toEqual({ key: 'b', at: 20, open: true })
  selected = step([a, b, d], selected)
  expect(shown([a, b, d], selected)?.key).toBe('b')
})

it('waits for a linked key, then moves on from it by its real age', () => {
  const [a, b, c] = [at('a', 10), at('b', 20), at('c', 30)]
  let selected = step([a, c], { key: 'b', at: UNLOADED, open: true })
  expect(selected).toEqual({ key: 'b', at: UNLOADED, open: true })
  selected = step([a, b, c], selected)
  expect(selected).toEqual({ key: 'b', at: 20, open: true })
  selected = step([a, c], selected)
  expect(selected).toEqual({ key: 'c', at: 30, open: true })
})

it('moves forward past items of the same age', () => {
  const entries = inboxItems([], [[item('x:b', 10), item('x:a', 10), item('x:c', 20)]])
  expect(entries.map((entry) => entry.key)).toEqual(['x:a', 'x:b', 'x:c'])
  const left = entries.filter((entry) => entry.key !== 'x:b')
  expect(shown(left, { key: 'x:b', at: 10, open: false })?.key).toBe('x:c')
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
  expect(toRow(arrange([{ key: 'message:1', at: 1, message }])[0]).title).toBe(
    'Remove the throttle: PR 1784',
  )
  expect(
    toRow(
      arrange([
        {
          key: 'shell:a',
          at: 1,
          item: { ...item('shell:a', 1), title: `${pr} ![image](https://example.com/image.png)` },
        },
      ])[0],
    ).title,
  ).toBe('PR 1784')
  const now = Date.now()
  expect(
    answeredToday([{ ...message, state: 'answered' }, ask(2, now, { from: 'user', re: 1 })], now)[0]
      .title,
  ).toBe('Remove the throttle: PR 1784')
  expect(
    toRow(
      arrange([
        {
          key: 'message:2',
          at: 1,
          message: ask(2, 1, { text: `## Remove the \`throttle\` _now_: ${pr}\nBody` }),
        },
      ])[0],
    ).title,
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
  expect(card.group).toBe('test')
})

it('groups the list by what the user does, stale ones first in each group, and moves on in that order', () => {
  const day = 24 * 60 * 60_000
  const preview = ask(1, 5 * day, { text: 'Try http://localhost:4799/' })
  const question = ask(2, 3 * day)
  const ready = ask(3, 1 * day, { text: '**Ready to test**: the picker' })
  const items = [
    { ...item('x:act', 0), tag: 'action' },
    { ...item('x:art', 2 * day), tag: 'artifact' },
    { ...item('x:link', 4 * day), tag: 'link' },
  ]
  const placed = arrange(inboxItems([preview, question, ready], [items]))
  expect(placed.map((entry) => [entry.key, entry.group])).toEqual([
    ['message:2', 'decide'],
    ['message:3', 'test'],
    ['message:1', 'test'],
    ['x:act', 'do'],
    ['x:art', 'read'],
    ['x:link', 'read'],
  ])
  // The preview answered: the next in the list's order, an older item of a later group, takes its place.
  const selected = { key: 'message:1', at: 5 * day, rank: 1, open: true }
  const left = placed.filter((entry) => entry.key !== 'message:1')
  expect(selectionAfterChange(left, selected)).toEqual({
    key: 'x:act',
    at: 0,
    rank: 2,
    open: true,
  })
})
