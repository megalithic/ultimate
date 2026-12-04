import type { ConversationId } from '@earendil-works/pi-durable'
import type { Nodes } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { splitMentions } from '@/components/ai/mentions.ts'
import { openQuestion } from '../../lib/message-state.shared.ts'
import type { Message } from '../messages/refs.ts'
import type { InboxItem } from './points.web.ts'

export const SURFACE = 'inbox'
export const SELECTED = 'ext.inbox.selected'
export const STALE_AFTER_MS = 24 * 60 * 60_000
export const amber = 'text-amber-700 dark:text-amber-300'

export const PINNED = 'ext.inbox.pinned'
export const STALE_ON_TOP = 'ext.inbox.stale-on-top'
export const FILTER = 'ext.inbox.filter'
export const EXPANDED = 'ext.inbox.expanded'
export const ALL = 'all'
export const SHOWN_PER_BLOCK = 3
export const KINDS = ['question', 'test', 'action', 'artifact', 'link', 'dream'] as const

export type Anchor = { key: string; at: number; rank?: number }
export type Selection = (Anchor & { open: boolean }) | null
export type Entry = Anchor &
  ({ message: Message; item?: undefined } | { item: InboxItem; message?: undefined })
type Sender = { conversation?: ConversationId; from?: string }
export type Row = Anchor &
  Sender & {
    title: string
    gist?: string
    more?: number
    message?: number
    kind: string
    pinned?: boolean
  }
export type Answered = Sender & { id: number; at: number; title: string }

const messageKey = (id: number) => `message:${id}`

export function keyOf(value: unknown): string | undefined {
  if (typeof value === 'number') return Number.isSafeInteger(value) ? messageKey(value) : undefined
  if (typeof value !== 'string' || !value) return undefined
  return /^\d+$/.test(value) ? messageKey(Number(value)) : value
}

export const inboxItems = (
  messages: readonly Message[],
  provided: readonly (readonly InboxItem[])[] = [],
): Entry[] =>
  [
    ...messages
      .filter(openQuestion)
      .toReversed()
      .map((message) => ({
        key: messageKey(message.id),
        at: message.at,
        message,
      })),
    ...provided.flat().map((item) => ({ key: item.key, at: item.at, item })),
  ].toSorted(byAge)

const byKey = (a: Anchor, b: Anchor) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)
const byAge = (a: Anchor, b: Anchor) => a.at - b.at || byKey(a, b)
const newestFirst = (a: Anchor, b: Anchor) => b.at - a.at || byKey(a, b)
const byPlace = (a: Anchor, b: Anchor) => (a.rank ?? 0) - (b.rank ?? 0) || newestFirst(a, b)

export function shown<T extends Anchor>(entries: readonly T[], selected: Selection): T | undefined {
  if (!selected) return entries[0]
  return (
    entries.find((entry) => entry.key === selected.key) ??
    entries.find((entry) => byPlace(entry, selected) > 0) ??
    entries.at(-1)
  )
}

export const UNLOADED = 0

export function selectionAfterChange(
  entries: readonly Anchor[],
  selected: Selection,
): Selection | undefined {
  if (!selected) return undefined
  const entry = entries.find((candidate) => candidate.key === selected.key)
  if (entry)
    return entry.at === selected.at && entry.rank === selected.rank
      ? undefined
      : { ...selected, at: entry.at, rank: entry.rank }
  const linkStillLoading = selected.at === UNLOADED
  if (linkStillLoading) return undefined
  const successor = shown(entries, selected)
  return (
    successor && { key: successor.key, at: successor.at, rank: successor.rank, open: selected.open }
  )
}

export type CardMention = {
  message: Message
  from: ConversationId
  state: 'waiting' | 'answered' | 'dismissed' | undefined
}

export function cardMention(messages: readonly Message[], id: number): CardMention | undefined {
  const message = messages.find((candidate) => candidate.id === id)
  if (message?.to !== 'user' || typeof message.from !== 'number') return undefined
  const state = openQuestion(message)
    ? 'waiting'
    : message.state === 'answered' || message.state === 'dismissed'
      ? message.state
      : undefined
  return { message, from: message.from, state }
}

export function lead(text: string) {
  const trimmed = text.trimStart()
  const bold = /^\*\*(.+?)\*\*[:.]?\s*/.exec(trimmed)
  if (bold) return { title: bold[1].trim(), body: trimmed.slice(bold[0].length) }
  const [first = '', ...rest] = trimmed.split('\n')
  return {
    title: first.replace(/^(?:\s*(?:#{1,6}(?=\s)|>|[-*+](?=\s)))+\s*/, '').trim(),
    body: rest.join('\n').trim(),
  }
}

export const asOneParagraph = (title: string) =>
  title
    .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2')
    .replace(
      /^(?:#{1,6}(?=\s|$)|[-+*](?=\s|$)|[-*_](?=[-*_\s]*$)|>|[`~](?=[`~]{2})|\[(?=[^\]]*\]:))/,
      '\\$&',
    )

const inline = unified().use(remarkParse).use(remarkGfm)
const textOf = (node: Nodes): string =>
  node.type === 'html'
    ? ''
    : node.type === 'break'
      ? ' '
      : 'value' in node
        ? node.value
        : 'children' in node
          ? node.children.map(textOf).join('')
          : ''

export const readerText = (title: string) => textOf(inline.parse(asOneParagraph(title))).trim()

export type CardLink =
  | { kind: 'url'; url: string; label: string; preview?: true }
  | { kind: 'path'; path: string; label: string }
  | { kind: 'message'; message: number; label: string }
  | { kind: 'conversation'; conversation: ConversationId; label: string }

const MAX_LINKS = 10
const loopback = /^(?:localhost|127(?:\.\d+){3}|\[::1\])$/
const localPath = /^(?:~|\/(?:Users|home|tmp|private))\/[^\s`'"<>|*]*[^\s`'"<>|*.,;:!?)]$/
const pathInProse =
  /(?<![\w/~.:-])(?:~|\/(?:Users|home|tmp|private))\/[^\s`'"<>|*()[\]]*[^\s`'"<>|*()[\].,;:!?]/g
const trailingPunctuation = /[.,;:!?]+$/

function decoded(path: string) {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

function urlLink(raw: string): CardLink | undefined {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  const host = url.hostname.replace(/^www\./, '')
  if (loopback.test(host) || host.endsWith('.ts.net')) {
    const tidewave = /tidewave/i.test(url.pathname)
    const conversation = url.searchParams.get('conversation')
    const where = url.port ? `:${url.port}` : host.split('.')[0]
    return {
      kind: 'url',
      url: url.href,
      label: `${tidewave ? 'Tidewave' : 'Preview'} ${where}${conversation ? ` #${conversation}` : ''}`,
      ...(tidewave ? {} : { preview: true as const }),
    }
  }
  const github =
    host === 'github.com' && /^\/[^/]+\/([^/]+)(?:\/(pull|issues)\/(\d+))?/.exec(url.pathname)
  const label = github
    ? github[2]
      ? `${github[2] === 'pull' ? 'PR' : 'Issue'} ${github[1]}#${github[3]}`
      : `GitHub ${github[1]}`
    : host
  return { kind: 'url', url: url.href, label }
}

const pathLink = (path: string): CardLink => ({
  kind: 'path',
  path,
  label: path.replace(/\/$/, '').split('/').at(-1) || path,
})

export function linksOf(
  texts: readonly string[],
  own: { message?: number; conversation?: ConversationId } = {},
): CardLink[] {
  const found = new Map<string, CardLink>()
  const add = (link: CardLink | undefined) => {
    if (!link || found.size >= MAX_LINKS) return
    const key =
      link.kind === 'url'
        ? link.url
        : link.kind === 'path'
          ? link.path
          : `${link.kind}:${link.kind === 'message' ? link.message : link.conversation}`
    if (!found.has(key)) found.set(key, link)
  }
  const prose = (value: string) => {
    for (const part of splitMentions(value)) {
      if (typeof part === 'string') {
        for (const [path] of part.matchAll(pathInProse)) add(pathLink(path))
        continue
      }
      if ('message' in part) {
        const id = Number(part.message)
        if (!part.project && id !== own.message)
          add({ kind: 'message', message: id, label: `Message ${id}` })
      } else if (Number(part.conversation) !== own.conversation)
        add({
          kind: 'conversation',
          conversation: Number(part.conversation) as ConversationId,
          label: `#${part.conversation}`,
        })
    }
  }
  const destination = (url: string) => {
    if (localPath.test(url)) return add(pathLink(decoded(url)))
    add(urlLink(url))
  }
  const definitions = new Map<string, string>()
  const define = (node: Nodes) => {
    if (node.type === 'definition') definitions.set(node.identifier, node.url)
    if ('children' in node) for (const child of node.children) define(child)
  }
  const visit = (node: Nodes) => {
    if (node.type === 'code' || node.type === 'html') return
    if (node.type === 'link') return destination(node.url)
    if (node.type === 'linkReference') {
      const url = definitions.get(node.identifier)
      return url === undefined ? node.children.forEach(visit) : destination(url)
    }
    if (node.type === 'inlineCode') {
      const code = node.value.trim()
      return add(
        /^https?:\/\//.test(code)
          ? urlLink(code.replace(trailingPunctuation, ''))
          : localPath.test(code)
            ? pathLink(code)
            : undefined,
      )
    }
    if (node.type === 'text') return prose(node.value)
    if ('children' in node) for (const child of node.children) visit(child)
  }
  for (const text of texts) {
    const tree = inline.parse(text)
    definitions.clear()
    define(tree)
    visit(tree)
  }
  return [...found.values()]
}

function cardLinks(message: Message) {
  const texts = [
    message.text,
    ...(message.questions ?? []).flatMap((question) => [
      question.text,
      ...(question.options ?? []).map((option) => option.detail ?? ''),
    ]),
  ]
  const conversation = typeof message.from === 'number' ? message.from : undefined
  return linksOf(texts, { message: message.id, conversation })
}

const readyToTest = /\bready (?:to|for) (?:test|try)|\b(?:try|test) (?:it|this) (?:out|now)\b/i

export type Placed = Entry & { kind: string; links: readonly CardLink[] }

export function kindOf(entry: Entry, links: readonly CardLink[]) {
  if (!entry.message) return entry.item.tag === 'preview' ? 'test' : entry.item.tag
  return links.some((link) => link.kind === 'url' && link.preview) ||
    readyToTest.test(lead(entry.message.text).title)
    ? 'test'
    : 'question'
}

export function arrange(entries: readonly Entry[]): Placed[] {
  return entries
    .map((entry): Placed => {
      const links = entry.message ? cardLinks(entry.message) : []
      return { ...entry, links, kind: kindOf(entry, links) }
    })
    .toSorted(newestFirst)
}

export function kindCounts(placed: readonly { kind: string }[]) {
  const counts = new Map<string, number>()
  for (const { kind } of placed) counts.set(kind, (counts.get(kind) ?? 0) + 1)
  const known: readonly string[] = KINDS
  const rank = (kind: string) => (known.includes(kind) ? known.indexOf(kind) : known.length)
  return [...counts]
    .map(([kind, count]) => ({ kind, count }))
    .toSorted((a, b) => rank(a.kind) - rank(b.kind) || a.kind.localeCompare(b.kind))
}

export type Pin = { key: string; at: number }
export const BLOCKS = ['pinned', 'stale', 'rest'] as const
export type BlockId = (typeof BLOCKS)[number]
export type View = {
  filter: string
  pins: readonly Pin[]
  staleOnTop: boolean
  expanded: readonly string[]
  selected?: string
  now: number
}
export type Laid<T> = T & { rank: number; pinned: boolean }
export type Block<T> = { id: BlockId; rows: Laid<T>[]; total: number; hidden: number }

export const isPinned = (pins: readonly Pin[], entry: Anchor) =>
  pins.some((pin) => pin.key === entry.key && pin.at === entry.at)

export function layout<T extends Anchor & { kind: string }>(entries: readonly T[], view: View) {
  const blockOf = (entry: T): BlockId =>
    isPinned(view.pins, entry)
      ? 'pinned'
      : view.staleOnTop && view.now - entry.at > STALE_AFTER_MS
        ? 'stale'
        : 'rest'
  const filtered = entries.filter((entry) => view.filter === ALL || entry.kind === view.filter)
  const blocks = BLOCKS.map((id, rank): Block<T> => {
    const all = filtered
      .filter((entry) => blockOf(entry) === id)
      .map((entry) => ({ ...entry, rank, pinned: id === 'pinned' }))
    const capped = id !== 'rest' && !view.expanded.includes(id)
    const beyond = all.findIndex((entry) => entry.key === view.selected) >= SHOWN_PER_BLOCK
    const rows = capped
      ? all.filter((entry, index) =>
          beyond
            ? index < SHOWN_PER_BLOCK - 1 || entry.key === view.selected
            : index < SHOWN_PER_BLOCK,
        )
      : all
    return { id, rows, total: all.length, hidden: all.length - rows.length }
  }).filter((block) => block.total > 0)
  return { blocks, visible: blocks.flatMap((block) => block.rows) }
}

const sender = (from: Message['from'] | undefined): Sender =>
  typeof from === 'number' ? { conversation: from } : { from }

export const senderOf = (entry: Entry): Sender =>
  sender(entry.message ? entry.message.from : entry.item.conversation)

export function toRow(entry: Laid<Placed>): Row {
  const { key, at, rank, kind, pinned, message, item } = entry
  return {
    key,
    at,
    rank,
    kind,
    pinned,
    ...senderOf(entry),
    title: readerText(message ? lead(message.text).title : item.title),
    gist: message ? message.questions?.[0]?.text : item.gist,
    more: Math.max(0, (message?.questions?.length ?? 0) - 1),
    message: message?.id,
  }
}

export function answeredToday(messages: readonly Message[], now: number): Answered[] {
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  return messages
    .filter((m) => m.to === 'user' && (m.state === 'answered' || m.state === 'dismissed'))
    .flatMap((m) => {
      const reply = messages.find((r) => r.from === 'user' && r.re === m.id)
      return reply && reply.at >= midnight
        ? [
            {
              ...sender(m.from),
              id: m.id,
              at: reply.at,
              title: readerText(lead(m.text).title),
            },
          ]
        : []
    })
    .toSorted((a, b) => b.at - a.at)
}
