import type { ConversationId } from '@earendil-works/pi-durable'
import { definePoint } from '../../web/src/sdk/types.ts'
import type { DocumentSummary, Thread } from './refs.ts'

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
  absolute?: string
  mtime?: number
}

export const DOCUMENTS_LIMIT = 200

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function documentPaths(offered: readonly ReaderDocument[], threads: Record<string, Thread>) {
  const unique = [
    ...new Set([
      ...offered.toSorted((a, b) => b.at - a.at).map((document) => document.path),
      ...Object.keys(threads),
    ]),
  ]
  return { paths: unique.slice(0, DOCUMENTS_LIMIT), rest: unique.slice(DOCUMENTS_LIMIT) }
}

export function listDocuments(
  offered: readonly ReaderDocument[],
  threads: Record<string, Thread>,
  summaries: readonly DocumentSummary[] | undefined,
): ListedDocument[] {
  const summary = new Map(summaries?.map((file) => [file.path, file]))
  const wanted = new Set(documentPaths(offered, threads).paths)
  const byFile = new Map<string, ListedDocument>()
  const add = (document: ListedDocument) => {
    const listed = byFile.get(document.path)
    if (listed) {
      listed.thread ??= document.thread
      return
    }
    if (!wanted.has(document.path)) return
    const found = summary.get(document.path)
    const readable = found?.readable ? found : undefined
    const identity = readable?.absolute ?? document.path
    const known = byFile.get(identity)
    if (known) {
      known.thread ??= document.thread
      return
    }
    byFile.set(identity, {
      ...document,
      title: readable?.title ?? document.title,
      description: document.description ?? readable?.description,
      ...(readable && { absolute: readable.absolute, mtime: readable.mtime }),
    })
  }
  for (const document of offered.toSorted((a, b) => b.at - a.at)) add({ ...document })
  for (const [absolute, thread] of Object.entries(threads))
    add({
      key: `thread:${absolute}`,
      path: absolute,
      title: nameOf(absolute),
      conversation: thread.from,
      at: 0,
      thread: thread.id,
    })
  const recency = (document: ListedDocument) => Math.max(document.at, document.mtime ?? 0)
  return [...byFile.values()].toSorted((a, b) => recency(b) - recency(a))
}

export const omitted = (rest: readonly string[], listed: readonly ListedDocument[]) => {
  const shown = new Set(listed.flatMap((document) => [document.path, document.absolute]))
  return rest.filter((path) => !shown.has(path)).length
}
