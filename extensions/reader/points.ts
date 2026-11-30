import type { ConversationId } from '@earendil-works/pi-durable'
import { definePoint } from '../../web/src/sdk/types.ts'
import type { Thread } from './refs.ts'

export type ReaderDocument = {
  key: string
  path: string
  title: string
  description?: string
  conversation?: ConversationId
  call?: string
  at: number
}

export const ReaderDocuments = definePoint<null, ReaderDocument[]>('reader.documents')

export type ListedDocument = {
  key: string
  path: string
  title: string
  description?: string
  conversation?: ConversationId
  call?: string
  at: number
  thread?: ConversationId
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function listDocuments(
  offered: readonly ReaderDocument[],
  threads: Record<string, Thread>,
): ListedDocument[] {
  const byPath = new Map<string, ListedDocument>()
  for (const document of offered) byPath.set(document.path, { ...document })
  for (const [absolute, thread] of Object.entries(threads)) {
    const known = byPath.get(absolute)
    if (known) known.thread = thread.id
    else
      byPath.set(absolute, {
        key: `thread:${absolute}`,
        path: absolute,
        title: nameOf(absolute),
        conversation: thread.from,
        at: 0,
        thread: thread.id,
      })
  }
  return [...byPath.values()].toSorted((a, b) => b.at - a.at)
}
