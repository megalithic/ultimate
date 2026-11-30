import type { ConversationId } from '@earendil-works/pi-durable'
import type { Context } from '@earendil-works/chord/context'
import { defineApi } from '../../shared/extension-api.ts'

/** Side chat uses dictation for the microphone and shortcut, read-aloud for playback, and page-agent for the `ui` tool. */
export const requires = ['dictation', 'read-aloud', 'page-agent']

/** A question card's Talk it through and the Inbox's question pane open a side chat; without questions or inbox only that part is missing. */
export const wants = ['questions', 'inbox']

export type SideChatService = {
  /**
   * Fork standing @ultimate at its last completed turn into a side chat of its own and submit `text`; the user's own
   * side chat of @ultimate stays as it is. `title` replaces the sidebar's "Side chat" title. Throws when @ultimate has no
   * finished turn yet.
   */
  open(text: string, options: { title?: string }, ctx: Context): Promise<{ id: ConversationId }>
}
/** Side chats for other server extensions: `host.need(SideChatApi)` opens one on @ultimate without the user-only action. */
export const SideChatApi = defineApi<SideChatService>()('side-chat')
