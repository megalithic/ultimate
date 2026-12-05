import type { ConversationId } from '@earendil-works/pi-durable'
import { createAgent } from '@ui-sdk/solid/agent'
import { settle } from '@ui-sdk/core/testing'
import { createSignal } from 'solid-js'
import { expect, it, vi } from 'vitest'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { Footer } from '../../footer.solid.tsx'
import type { SendTarget } from '../../footer.solid.tsx'

vi.mock('@/sdk/solid', async (original) => ({
  ...(await original<typeof import('@/sdk/solid')>()),
  useConversations: () => () => [
    { id: 2, title: 'Shown', inputAt: 2 },
    { id: 3, title: 'Recent', inputAt: 3 },
    { id: 4, title: 'Recent', inputAt: 1 },
    { id: 42, title: 'Ultimate', inputAt: 0 },
  ],
  useDocOf: () => () => ({ ultimate: 42 }),
}))

const agent = createAgent()

it('offers distinct targets and sends to the chosen conversation, not the file thread', async () => {
  const send = vi.fn<(target?: SendTarget) => Promise<void>>().mockResolvedValue(undefined)
  const view = renderSolid(() => (
    <Footer
      drafts={{
        note: '',
        comments: [
          { id: 'one', start: 1, end: 1, anchor: 'line', excerpt: 'line', text: 'review' },
        ],
      }}
      noteUnsaved={false}
      discardRefused={false}
      onNote={() => {}}
      onDiscard={() => {}}
      shown={2 as ConversationId}
      origin={2 as ConversationId}
      thread={8 as ConversationId}
      sending={false}
      onSend={send}
    />
  ))
  view.querySelector<HTMLButtonElement>('[data-reader-send]')!.click()
  expect(send).toHaveBeenCalledWith()
  send.mockClear()
  view
    .querySelector<HTMLButtonElement>('[aria-label="Send review to another conversation"]')!
    .click()
  await settle()
  await expectDistinctAgentNames(agent)
  expect(view.textContent).toContain('@ultimate · #42')
  const item = [...view.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((node) =>
    node.textContent?.includes('#3 Recent'),
  )!
  item.click()
  await settle()
  expect(send).toHaveBeenCalledExactlyOnceWith(3)
})

it('sends to a new thread for the file only after confirming, and offers it only when the file has a thread', async () => {
  const send = vi.fn<(target?: SendTarget) => Promise<void>>().mockResolvedValue(undefined)
  const [thread, setThread] = createSignal<ConversationId | undefined>(8 as ConversationId)
  const view = renderSolid(() => (
    <Footer
      drafts={{
        note: '',
        comments: [
          { id: 'one', start: 1, end: 1, anchor: 'line', excerpt: 'line', text: 'review' },
        ],
      }}
      noteUnsaved={false}
      discardRefused={false}
      onNote={() => {}}
      onDiscard={() => {}}
      shown={2 as ConversationId}
      origin={2 as ConversationId}
      thread={thread()}
      sending={false}
      onSend={send}
    />
  ))
  const open = async () => {
    view
      .querySelector<HTMLButtonElement>('[aria-label="Send review to another conversation"]')!
      .click()
    await settle()
  }
  await open()
  view.querySelector<HTMLElement>('[data-reader-renew]')!.click()
  await settle()
  expect(send).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('Start a new thread for this file?')
  expect(document.body.textContent).toContain('does not see the comments sent there')
  document.querySelector<HTMLButtonElement>('[data-reader-renew-confirm]')!.click()
  await settle()
  expect(send).toHaveBeenCalledExactlyOnceWith('new')
  setThread(undefined)
  await settle()
  await open()
  expect(view.querySelector('[data-reader-renew]')).toBeNull()
})
