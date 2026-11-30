import { createAgent } from '@ui-sdk/solid/agent'
import { createSignal, flush } from 'solid-js'
import { expect, it } from 'vitest'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { readDrafts } from '../../comments.web.ts'
import type { Change, DraftStorage } from '../../comments.web.ts'
import { DecisionBlock } from '../../decision.solid.tsx'

const agent = createAgent()

function mount(source: string, prefix: string, storage: DraftStorage = localStorage) {
  const [drafts, setDrafts] = createSignal(readDrafts(storage, prefix))
  const update = (change: Change) => {
    const ok = change(storage, prefix)
    setDrafts(readDrafts(storage, prefix))
    return ok
  }
  const lines = source.split('\n')
  const view = renderSolid(() => (
    <DecisionBlock
      block={{ source, start: 1, end: lines.length }}
      lines={lines}
      drafts={drafts()}
      update={update}
    />
  ))
  const press = (label: string) => {
    view.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click()
    flush()
  }
  const texts = () => readDrafts(storage, prefix).comments.map((draft) => draft.text)
  return { view, press, texts }
}

it('leaves decisions untouched until picked, replaces a pick and clears it', async () => {
  localStorage.clear()
  const source =
    '1. **Store:** (a) Local *(recommended)*; (b) Remote.\n2. Ordinary item\n3. **Mode:** (a) Fast; (b) Slow.'
  const { view, press, texts } = mount(source, 'decision-test:')
  expect(texts()).toEqual([])
  expect(view.textContent).toContain('Ordinary item')
  expect(view.textContent).toContain('recommended')
  expect(view.querySelector('[aria-current="true"]')).toBeNull()
  press('Decision 1 line 1: (a) Local')
  expect(texts()).toEqual(['Decision 1: (a) Local'])
  press('Decision 1 line 1: (b) Remote')
  expect(readDrafts(localStorage, 'decision-test:').comments).toMatchObject([
    { text: 'Decision 1: (b) Remote', start: 1, excerpt: source.split('\n')[0] },
  ])
  await expectDistinctAgentNames(agent)
  press('Clear decision 1 line 1')
  expect(texts()).toEqual([])
})

it('replaces a pick made before the decision moved down a line', () => {
  localStorage.clear()
  const line = '1. **Store:** (a) Local; (b) Remote.'
  const prefix = 'decision-moved:'
  localStorage.setItem(
    `${prefix}decision-1`,
    JSON.stringify({
      id: 'decision-1',
      start: 1,
      end: 1,
      excerpt: line,
      anchor: line,
      text: 'Decision 1: (a) Local',
    }),
  )
  const { view, press, texts } = mount(`Intro\n\n${line}`, prefix)
  expect(view.querySelector('[aria-current="true"]')?.textContent).toContain('Local')
  press('Decision 1 line 3: (b) Remote')
  expect(texts()).toEqual(['Decision 1: (b) Remote'])
  press('Clear decision 1 line 3')
  expect(texts()).toEqual([])
})

it('keeps the picks of two identical decision lines apart', () => {
  localStorage.clear()
  const line = '1. **Store:** (a) Local; (b) Remote.'
  const { view, press, texts } = mount(`${line}\n\n${line}`, 'decision-twins:')
  press('Decision 1 line 1: (a) Local')
  expect(view.querySelectorAll('[aria-current="true"]')).toHaveLength(1)
  press('Decision 1 line 3: (b) Remote')
  expect(texts().toSorted()).toEqual(['Decision 1: (a) Local', 'Decision 1: (b) Remote'])
  press('Clear decision 1 line 3')
  expect(texts()).toEqual(['Decision 1: (a) Local'])
})

it('never claims the pick of a decision that was deleted from the file', () => {
  localStorage.clear()
  const prefix = 'decision-gone:'
  localStorage.setItem(
    `${prefix}decision-3`,
    JSON.stringify({
      id: 'decision-3',
      start: 3,
      end: 3,
      excerpt: '2. **Mode:** (a) Fast; (b) Slow.',
      anchor: '2. **Mode:** (a) Fast; (b) Slow.',
      text: 'Decision 2: (b) Slow',
    }),
  )
  const { view, press, texts } = mount('1. **Store:** (a) Local; (b) Remote.', prefix)
  expect(view.querySelector('[aria-current="true"]')).toBeNull()
  press('Decision 1 line 1: (a) Local')
  press('Clear decision 1 line 1')
  expect(texts()).toEqual(['Decision 2: (b) Slow'])
})

it("keeps a reworded decision's old pick as its own comment through a new pick and clear", () => {
  localStorage.clear()
  const prefix = 'decision-reworded:'
  localStorage.setItem(
    `${prefix}decision-1`,
    JSON.stringify({
      id: 'decision-1',
      start: 1,
      end: 1,
      excerpt: '1. **Store:** (a) Disk; (b) Cloud.',
      anchor: '1. **Store:** (a) Disk; (b) Cloud.',
      text: 'Decision 1: (a) Disk',
    }),
  )
  const { press, texts } = mount('1. **Store:** (a) Local; (b) Remote.', prefix)
  press('Decision 1 line 1: (b) Remote')
  expect(texts().toSorted()).toEqual(['Decision 1: (a) Disk', 'Decision 1: (b) Remote'])
  press('Clear decision 1 line 1')
  expect(texts()).toEqual(['Decision 1: (a) Disk'])
})

it('keeps the saved pick when the browser refuses the new one', () => {
  const items = new Map<string, string>()
  let full = false
  const storage: DraftStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new DOMException('full', 'QuotaExceededError')
      items.set(key, value)
    },
    removeItem: (key) => void items.delete(key),
    key: (index) => [...items.keys()][index] ?? null,
    get length() {
      return items.size
    },
  }
  const line = '1. **Store:** (a) Local; (b) Remote.'
  items.set(
    'decision-refused:decision-1',
    JSON.stringify({
      id: 'decision-1',
      start: 1,
      end: 1,
      excerpt: line,
      anchor: line,
      text: 'Decision 1: (a) Local',
    }),
  )
  const { view, press, texts } = mount(`Intro\n\n${line}`, 'decision-refused:', storage)
  full = true
  press('Decision 1 line 3: (b) Remote')
  expect(texts()).toEqual(['Decision 1: (a) Local'])
  expect(view.querySelector('[role="alert"]')?.textContent).toContain('Not saved')
})
