import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context'
import { defineDoc, defineExtension, ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable'
import type { ConversationId } from '@earendil-works/pi-durable'
import { implementAction } from '../../lib/actions.ts'
import { ignoring, isMissing } from '../../lib/errors.shared.ts'
import { parseConversationId } from '../../lib/ids.shared.ts'
import type { ExtensionHost } from '../../server/extensions.ts'
import { LineageApi } from '../lineage/api.ts'
import { WorkspacesApi } from '../workspaces/api.ts'
import {
  activeGrants,
  grantFile,
  checkoutRoots,
  gitCommonDir,
  markdownPaths,
  readHead,
  readImage,
  readResolved,
  resolveMarkdown,
} from './paths.ts'
import type { Grant } from './paths.ts'
import { bundle } from './bundle.ts'
import { readFolder } from './folder.ts'
import { summaryOf } from './blocks.shared.ts'
import {
  BundleAction,
  FilesAction,
  FolderAction,
  GrantAction,
  ImageAction,
  ReadAction,
  SummariesAction,
  ThreadAction,
  ThreadsDoc,
} from './refs.ts'
import type { Thread } from './refs.ts'
import { threadFor } from './threads.ts'
import type { ThreadDeps } from './threads.ts'
import { walkMarkdown } from './walk.ts'

const FILES_LIMIT = 2000

const Threads = defineDoc<{ threads: Record<string, Thread> }>({
  kind: ThreadsDoc.kind,
  checkpointWhen: () => false,
  version: 1,
  scope: 'conversation',
  history: 'latest',
  fork: 'initial',
  initial: () => ({ threads: {} }),
})
const Grants = defineDoc<{ grants: Grant[] }>({
  kind: 'reader.grants',
  checkpointWhen: () => false,
  version: 1,
  scope: 'conversation',
  history: 'latest',
  fork: 'initial',
  initial: () => ({ grants: [] }),
})
export const docs = [Threads, Grants]

async function grantsOf(host: ExtensionHost) {
  const doc = await host.harness().snapshot(Grants, ROOT_CONVERSATION_ID, context)
  return { grants: activeGrants(doc?.grants ?? []), home: homedir() }
}

const fieldOf = (args: unknown, name: string): unknown =>
  args && typeof args === 'object' && !Array.isArray(args)
    ? (args as Record<string, unknown>)[name]
    : undefined

function conversationOf(args: unknown): ConversationId | undefined {
  const value = fieldOf(args, 'conversation')
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
    throw new Error('conversation must be a conversation id')
  return parseConversationId(value)
}

async function rootsOf(host: ExtensionHost, conversation?: ConversationId) {
  const index =
    conversation === undefined
      ? undefined
      : await host.harness().snapshot(host.need(WorkspacesApi).doc, ROOT_CONVERSATION_ID, context)
  return checkoutRoots(host.projectRoot, index?.items[String(conversation)], gitCommonDir)
}

const threadDeps = (host: ExtensionHost): ThreadDeps => ({
  find: (absolute) =>
    host.harness().commit(async (tx) => {
      const thread = (await tx.doc(Threads, ROOT_CONVERSATION_ID)).threads[absolute]
      return thread && (await tx.conversation(thread.id))
        ? { id: thread.id, from: thread.from, path: thread.path }
        : undefined
    }, context),
  branch: (input) => host.need(LineageApi).branch(input, context),
  record: (absolute, thread) =>
    host.harness().commit(async (tx) => {
      ;(await tx.doc(Threads, ROOT_CONVERSATION_ID)).threads[absolute] = thread
    }, context),
})

export const userActions = [
  'grant',
  'read',
  'image',
  'files',
  'thread',
  'folder',
  'bundle',
  'summaries',
]

export const actions = {
  bundle: implementAction(BundleAction, async (args, { host }) =>
    bundle(fieldOf(args, 'path'), await rootsOf(host, conversationOf(args)), await grantsOf(host)),
  ),
  grant: implementAction(GrantAction, async (args, { host }) => {
    const { absolute } = await grantFile(fieldOf(args, 'path'))
    await host.harness().commit(async (tx) => {
      const doc = await tx.doc(Grants, ROOT_CONVERSATION_ID)
      doc.grants = activeGrants([
        ...doc.grants.filter((grant) => grant.absolute !== absolute),
        { absolute, time: Date.now() },
      ])
    }, context)
    return { absolute }
  }),
  summaries: implementAction(SummariesAction, async (args, { host }) => {
    const paths = fieldOf(args, 'paths')
    if (
      !Array.isArray(paths) ||
      paths.length > 200 ||
      paths.some((path) => typeof path !== 'string')
    )
      throw new Error('paths must be at most 200 strings')
    const roots = await rootsOf(host, conversationOf(args))
    const access = await grantsOf(host)
    const files = await Promise.all(
      (paths as string[]).map(async (path) => {
        const file = await resolveMarkdown(path, roots, access).catch((error: unknown) => {
          if (error instanceof Error) return undefined
          throw error
        })
        const head = file && (await readHead(file.absolute))
        if (!file || head === undefined) return { path, readable: false as const }
        return {
          path,
          readable: true as const,
          absolute: file.absolute,
          mtime: file.mtime,
          ...summaryOf(head),
        }
      }),
    )
    return { files }
  }),
  folder: implementAction(FolderAction, async (args, { host }) =>
    readFolder(
      { path: fieldOf(args, 'path'), dir: fieldOf(args, 'dir') },
      await rootsOf(host, conversationOf(args)),
      await grantsOf(host),
    ),
  ),
  image: implementAction(ImageAction, async (args, { host }) =>
    readImage(
      fieldOf(args, 'path'),
      await rootsOf(host, conversationOf(args)),
      await grantsOf(host),
    ),
  ),
  read: implementAction(ReadAction, async (args, { host }) => {
    const file = await readResolved(
      await resolveMarkdown(
        fieldOf(args, 'path'),
        await rootsOf(host, conversationOf(args)),
        await grantsOf(host),
      ),
    )
    return {
      path: file.path,
      absolute: file.absolute,
      root: file.root,
      text: file.text,
      mtime: file.mtime,
    }
  }),
  files: implementAction(FilesAction, async (args, ctx) => {
    const [cwd] = (await rootsOf(ctx.host, conversationOf(args))) as [string]
    let paths: string[]
    let truncated = false
    if ((await gitCommonDir(cwd)) === undefined) {
      ;({ paths, truncated } = await walkMarkdown(cwd, ctx.signal))
    } else {
      const { stdout } = await ctx.exec(
        'git',
        ['ls-files', '-z', '-co', '--exclude-standard', '--', '*.md', '*.markdown'],
        { cwd },
      )
      paths = markdownPaths(stdout)
    }
    const files = await Promise.all(
      paths.map(async (path) => ({
        path,
        mtime: (await stat(join(cwd, path)).catch(ignoring(isMissing)))?.mtimeMs ?? 0,
      })),
    )
    const present = files.filter((file) => file.mtime > 0).toSorted((a, b) => b.mtime - a.mtime)
    return {
      files: present.slice(0, FILES_LIMIT),
      truncated: truncated || present.length > FILES_LIMIT,
    }
  }),
  thread: implementAction(ThreadAction, async (args, { host }) => {
    const from = conversationOf(args)
    if (from === undefined) throw new Error('Name the conversation the file was opened from')
    const file = await resolveMarkdown(
      fieldOf(args, 'path'),
      await rootsOf(host, from),
      await grantsOf(host),
    )
    const fresh = fieldOf(args, 'fresh')
    if (fresh !== undefined && typeof fresh !== 'boolean')
      throw new Error('fresh must be a boolean')
    const { thread, started } = await threadFor(threadDeps(host), file, from, fresh)
    return { ...thread, started }
  }),
}

export default function reader(host: ExtensionHost) {
  host.need(LineageApi)
  host.need(WorkspacesApi)
  return defineExtension({ name: 'reader' })
}
