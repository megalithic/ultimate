/** Reader in the browser: one markdown file, the checkout's markdown files, and each file's thread. Browser-safe. */
import type { ConversationId } from '@earendil-works/pi-durable'
import { actionRef, docRef } from '../../shared/extension-api.ts'

/** One file's thread: the branch its comments go to, the conversation it branched from, and the file as shown. */
export type Thread = { id: ConversationId; from: ConversationId; path: string }

/** A markdown file as read: shown relative to its root, known by its real absolute path; `mtime` in ms. */
export type ReadFile = {
  path: string
  absolute: string
  root: string
  text: string
  mtime: number
}

/** The checkout's markdown files, newest first; `truncated` when there were more than the list holds. */
export type ReaderFiles = {
  files: { path: string; mtime: number }[]
  truncated: boolean
}

export type ReaderFolder = {
  root: string
  folder: string
  /** Newest `mtime` first; `title` and `description` come from the file's first 4 KB (`summaryOf`), when it has them. */
  files: { name: string; path: string; mtime: number; title?: string; description?: string }[]
  folders: { name: string; path: string }[]
  truncated: boolean
}

/** User only: a markdown `path` lists its parent; `dir` lists a real project folder, with markdown files, subfolders and truncation. */
export const FolderAction = actionRef<
  ({ path: string; dir?: never } | { dir: string; path?: never }) & {
    conversation?: ConversationId
  },
  ReaderFolder
>('reader', 'folder')

/** One path's summary: a readable one gives its real path, mtime and the title and description of its first 4 KB. */
export type DocumentSummary =
  | {
      path: string
      readable: true
      absolute: string
      title?: string
      description?: string
      mtime: number
    }
  | { path: string; readable: false }

/**
 * User only: `{ paths }` (at most 200) → for each path Reader may read, its real absolute path and `summaryOf` its
 * first 4 KB; paths it may not read come back with `readable: false` and nothing else.
 */
export const SummariesAction = actionRef<
  { paths: string[]; conversation?: ConversationId },
  { files: DocumentSummary[] }
>('reader', 'summaries')

/** User only: explicitly grant one real absolute markdown file outside the project; expands `~/`. */
export const GrantAction = actionRef<{ path: string }, { absolute: string }>('reader', 'grant')

/** On the root conversation: each file's thread, by the file's real absolute path. */
export const ThreadsDoc = docRef<{ threads: Record<string, Thread> }>('reader.threads')

/**
 * User only: `{ path, conversation? }` → the markdown file (`.md`/`.markdown`, at most 2 MB). A relative path resolves
 * in `conversation`'s ready worktree of the project's repository, then the project root; an absolute one must lie
 * inside those or have a file grant (including eligible direct siblings). Relative paths never use grants.
 */
export const ReadAction = actionRef<{ path: string; conversation?: ConversationId }, ReadFile>(
  'reader',
  'read',
)
/** User only: bundle a guarded markdown path and its relative images as a base64 zip, with skipped references. */
export const BundleAction = actionRef<
  { path: string; conversation?: ConversationId },
  { name: string; data: string; skipped: string[] }
>('reader', 'bundle')

/** User only: a PNG, JPEG, WebP or GIF up to 8 MB, resolved within the same roots as `read`. */
export const ImageAction = actionRef<
  { path: string; conversation?: ConversationId },
  { data: string; mimeType: string }
>('reader', 'image')
/** User only: `{ conversation? }` → markdown Git tracks or would track, or a bounded walk of non-git folders, newest first. */
export const FilesAction = actionRef<{ conversation?: ConversationId } | null, ReaderFiles>(
  'reader',
  'files',
)
/**
 * User only: `{ path, conversation }` → the file's thread, resolved as `read` does from `conversation`: the recorded
 * branch while it exists, else a new branch of `conversation` that delivers nothing yet; `started` says it is new.
 */
export const ThreadAction = actionRef<
  { path: string; conversation: ConversationId; fresh?: boolean },
  Thread & { started: boolean }
>('reader', 'thread')
