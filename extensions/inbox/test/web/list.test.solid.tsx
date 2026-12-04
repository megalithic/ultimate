import { settle } from '@ui-sdk/core/testing'
import { createAgent } from '@ui-sdk/solid/agent'
import { createMemo, createSignal, flush } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { ExtensionName, useNow } from '@/sdk/solid'
import { SOURCE_HEADER } from '../../../../shared/protocol.ts'
import type { UiUpdateRequest } from '../../../../shared/protocol.ts'
import type { FakeSource } from '../../../../test/web/fake-source.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { STALE_AFTER_MS, arrange } from '../../items.web.ts'
import type { Entry } from '../../items.web.ts'
import { List } from '../../list.solid.tsx'
import type { InboxItem } from '../../points.web.ts'
import { useInboxView } from '../../view.solid.tsx'

const harness = vi.hoisted(() => ({
  sources: [] as FakeSource[],
  writes: [] as { key: string; value: unknown; source: string | null }[],
}))
vi.mock('../../../../web/src/sdk/client.ts', async () => {
  const { createStore } = await import('../../../../web/src/sdk/store.ts')
  const { createApi } = await import('../../../../web/src/sdk/api.ts')
  const { createUiState } = await import('../../../../web/src/sdk/ui-state.ts')
  const { FakeSource, fakeSubscriptions } = await import('../../../../test/web/fake-source.ts')
  const subscriptions = fakeSubscriptions(harness.sources)
  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (input !== '/api/ui')
      return subscriptions.handle(input as string, init) ?? Response.json({ ok: true })
    const source = new Headers(init?.headers).get(SOURCE_HEADER)
    const { ops } = JSON.parse(init!.body as string) as UiUpdateRequest
    for (const { key, value } of ops) harness.writes.push({ key, value, source })
    return Response.json({ ok: true, rev: 1 })
  }
  const store = createStore({
    eventSource: (url) => {
      const stream = new FakeSource(url)
      harness.sources.push(stream)
      return stream
    },
    fetch,
  })
  const api = createApi(store, { fetch })
  return { store, api, uiState: createUiState(api.updateUi) }
})

import { store, uiState } from '../../../../web/src/sdk/client.ts'

const agent = createAgent()

const waiting = (key: string, at: number, tag: string, title = key): Entry => ({
  key,
  at,
  item: { key, at, tag, title, pane: null } satisfies InboxItem,
})

async function mount(initial: Entry[], onTestFinished: (fn: () => void) => void) {
  const [entries, setEntries] = createSignal(initial)
  store.start()
  onTestFinished(() => store.stop())
  harness.sources[0].open()
  harness.writes.length = 0
  uiState.receive({})
  function Inbox() {
    const now = useNow(60_000)
    const placed = createMemo(() => arrange(entries()))
    return <List phone={false} view={useInboxView(placed, now)} />
  }
  const container = renderSolid(() => (
    <ExtensionName value="inbox">
      <Inbox />
    </ExtensionName>
  ))
  await settle()
  const act = async (label: string, action: string, args?: unknown[]) => {
    const entry = agent.snapshot().find((found) => !found.offPage && found.label === label)
    expect(entry).toBeDefined()
    expect(await agent.act({ steps: [{ ref: entry!.ref, action, args }] })).toMatchObject({
      ok: true,
    })
    flush()
    await settle()
  }
  const rows = () =>
    [...container.querySelectorAll('[data-inbox-block]')].map((block) => [
      block.getAttribute('data-inbox-block'),
      [...block.querySelectorAll('[data-inbox-row]')].map((row) =>
        row.getAttribute('data-inbox-row'),
      ),
    ])
  return { container, act, rows, setEntries }
}

it('records the agent selecting the right one of two same-title items', async ({
  onTestFinished,
}) => {
  const now = Date.now()
  const { container, act } = await mount(
    [
      waiting('cert:12', now - 2000, 'question', 'Renew the cert'),
      waiting('cert:13', now - 1000, 'question', 'Renew the cert'),
    ],
    onTestFinished,
  )
  expect(container.querySelector('[aria-current="true"]')?.getAttribute('data-inbox-row')).toBe(
    'cert:13',
  )
  await act('Read Renew the cert (cert:12)', 'press')
  expect(container.querySelector('[aria-current="true"]')?.getAttribute('data-inbox-row')).toBe(
    'cert:12',
  )
  await uiState.flush()
  expect(harness.writes).toEqual([
    {
      key: 'ext.inbox.selected',
      value: { key: 'cert:12', at: now - 2000, rank: 2, open: true },
      source: 'agent',
    },
  ])
})

it('filters by kind, back to all on a second press, with an empty state that shows all', async ({
  onTestFinished,
}) => {
  const now = Date.now()
  const { container, act, rows, setEntries } = await mount(
    [
      waiting('a:1', now - 1000, 'action'),
      waiting('l:1', now - 2000, 'link'),
      waiting('a:2', now - 3000, 'action'),
    ],
    onTestFinished,
  )
  expect(
    [...container.querySelectorAll('[data-inbox-filters] button')].map((chip) => chip.textContent),
  ).toEqual(['All 3', 'action 2', 'link 1'])
  await act('action · 2', 'setPressed', [true])
  expect(rows()).toEqual([['rest', ['a:1', 'a:2']]])
  await uiState.flush()
  expect(harness.writes.at(-1)).toEqual({
    key: 'ext.inbox.filter',
    value: 'action',
    source: 'agent',
  })
  await act('action · 2', 'setPressed', [false])
  expect(rows()).toEqual([['rest', ['a:1', 'l:1', 'a:2']]])
  await uiState.flush()
  expect(uiState.get('ext.inbox.filter')).toBe('all')
  await act('link · 1', 'setPressed', [true])
  setEntries((all) => all.filter((entry) => entry.key !== 'l:1'))
  flush()
  expect(rows()).toEqual([])
  expect(container.textContent).toContain('No link items wait on you.')
  await act('Show all 2', 'press')
  expect(rows()).toEqual([['rest', ['a:1', 'a:2']]])
})

it('pins items above the rest, three at a time, and keeps stale ones on top until switched off', async ({
  onTestFinished,
}) => {
  const now = Date.now()
  const stale = now - STALE_AFTER_MS - 60_000
  const { act, rows } = await mount(
    [
      waiting('new', now - 1000, 'link'),
      ...[1, 2, 3, 4].map((n) => waiting(`p:${n}`, now - 1000 - n, 'action')),
      waiting('old', stale, 'question'),
    ],
    onTestFinished,
  )
  expect(rows()).toEqual([
    ['stale', ['old']],
    ['rest', ['new', 'p:1', 'p:2', 'p:3', 'p:4']],
  ])
  for (const n of [1, 2, 3, 4]) await act(`Pin p:${n} (p:${n})`, 'setPressed', [true])
  expect(rows()).toEqual([
    ['pinned', ['p:1', 'p:2', 'p:3']],
    ['stale', ['old']],
    ['rest', ['new']],
  ])
  await act('Show 1 more pinned', 'press')
  expect(rows()[0]).toEqual(['pinned', ['p:1', 'p:2', 'p:3', 'p:4']])
  await act('Show less pinned', 'press')
  expect(rows()[0]).toEqual(['pinned', ['p:1', 'p:2', 'p:3']])
  await act('Keep 1 stale on top', 'setPressed', [false])
  expect(rows()).toEqual([
    ['pinned', ['p:1', 'p:2', 'p:3']],
    ['rest', ['new', 'old']],
  ])
  await act('Show 1 more pinned', 'press')
  await act('Unpin p:2 (p:2)', 'setPressed', [false])
  expect(rows()).toEqual([
    ['pinned', ['p:1', 'p:3', 'p:4']],
    ['rest', ['new', 'p:2', 'old']],
  ])
  await uiState.flush()
  expect(uiState.get('ext.inbox.pinned')).toEqual(
    [1, 3, 4].map((n) => ({ key: `p:${n}`, at: now - 1000 - n })),
  )
  expect(uiState.get('ext.inbox.stale-on-top')).toBe(false)
})

it('changes only the toggled pin, keeping pins of items not loaded here', async ({
  onTestFinished,
}) => {
  const now = Date.now()
  const elsewhere = { key: 'message:99', at: now - 5000 }
  const { act } = await mount([waiting('a:1', now - 1000, 'action')], onTestFinished)
  uiState.set('ext.inbox.pinned', [elsewhere])
  flush()
  await act('Pin a:1 (a:1)', 'setPressed', [true])
  await uiState.flush()
  expect(uiState.get('ext.inbox.pinned')).toEqual([elsewhere, { key: 'a:1', at: now - 1000 }])
  await act('Unpin a:1 (a:1)', 'setPressed', [false])
  await uiState.flush()
  expect(uiState.get('ext.inbox.pinned')).toEqual([elsewhere])
})
