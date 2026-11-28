import { createAgent } from '@ui-sdk/solid/agent'
import { createSignal, flush } from 'solid-js'
import { expect, it } from 'vitest'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { readDrafts } from '../../comments.ts'
import type { Change } from '../../comments.ts'
import { DecisionBlock } from '../../decision.solid.tsx'

const agent = createAgent()

it('leaves decisions untouched until picked, replaces a pick and clears it', async () => {
  localStorage.clear()
  const source =
    '1. **Store:** (a) Local *(recommended)*; (b) Remote.\n2. Ordinary item\n3. **Mode:** (a) Fast; (b) Slow.'
  const prefix = 'decision-test:'
  const [drafts, setDrafts] = createSignal(readDrafts(localStorage, prefix))
  const update = (change: Change) => {
    const ok = change(localStorage, prefix)
    setDrafts(readDrafts(localStorage, prefix))
    return ok
  }
  const view = renderSolid(() => (
    <DecisionBlock block={{ source, start: 1, end: 3 }} drafts={drafts()} update={update} />
  ))
  expect(readDrafts(localStorage, prefix).comments).toEqual([])
  expect(view.textContent).toContain('Ordinary item')
  expect(view.textContent).toContain('recommended')
  expect(view.querySelector('[aria-current="true"]')).toBeNull()
  const buttons = view.querySelectorAll<HTMLButtonElement>('button')
  buttons[0].click()
  flush()
  expect(readDrafts(localStorage, prefix).comments).toHaveLength(1)
  expect(readDrafts(localStorage, prefix).comments[0].text).toBe('Decision 1: (a) Local')
  buttons[1].click()
  flush()
  expect(readDrafts(localStorage, prefix).comments).toHaveLength(1)
  expect(readDrafts(localStorage, prefix).comments[0]).toMatchObject({
    text: 'Decision 1: (b) Remote',
    start: 1,
    excerpt: source.split('\n')[0],
  })
  await expectDistinctAgentNames(agent)
  view.querySelector<HTMLButtonElement>('[aria-label="Clear decision 1 line 1"]')!.click()
  flush()
  expect(readDrafts(localStorage, prefix).comments).toEqual([])
})
