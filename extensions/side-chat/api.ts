/** Side chats for other server extensions: open one on standing @ultimate without the user-only action. */
import type { ConversationId } from '@earendil-works/pi-durable'
import type { Context } from '@earendil-works/chord/context'
import { defineApi } from '../../shared/extension-api.ts'

export type SideChatService = {
  /**
   * Fork standing @ultimate at its last completed turn and submit `text`, as the `open` action's `{text}` form does.
   * `title` replaces the sidebar's "Side chat" title.
   */
  open(text: string, options: { title?: string }, ctx: Context): Promise<{ id: ConversationId }>
}
/** The side-chat service: `host.need(SideChatApi)` from a server facet that opens a side chat on @ultimate itself. */
export const SideChatApi = defineApi<SideChatService>()('side-chat')
