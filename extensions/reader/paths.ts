import { constants } from 'node:fs'
import { open, realpath, stat } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, extname, isAbsolute, relative, resolve } from 'node:path'
import {
  errnoCode,
  ignoring,
  isAccessDenied,
  isMissing,
  isPermissionDenied,
  meansNone,
} from '../../lib/errors.shared.ts'
import { git } from '../../lib/git.ts'

export const MAX_BYTES = 2 * 1024 * 1024
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const IMAGE_TYPES: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}
const IMAGE = /\.(png|jpe?g|webp|gif)$/i
const O_NOFOLLOW_ANY = 0x20000000
const MAX_PATH = 1024
export const MARKDOWN = /\.(md|markdown)$/i

export const markdownPaths = (nulSeparated: string) => [
  ...new Set(nulSeparated.split('\0').filter((path) => MARKDOWN.test(path))),
]

export type Resolved = {
  path: string
  absolute: string
  root: string
  size: number
  mtime: number
  granted?: true
}

export type Workspace = { state?: string; path?: string }

export const inside = (root: string, target: string) => {
  const rel = relative(root, target)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export const real = (path: string) => realpath(path).catch(ignoring(isMissing))

const tooLarge = (path: string, maxBytes: number) =>
  new Error(`${path} is larger than ${maxBytes / 1024 / 1024} MB`)
const changed = (path: string) => new Error(`${path} changed while it was read: open it again`)

export async function gitCommonDir(cwd: string) {
  const dir = await git(
    { cwd, timeout: 10_000 },
    'rev-parse',
    '--path-format=absolute',
    '--git-common-dir',
  ).catch(meansNone)
  return dir === undefined ? undefined : real(dir)
}

export async function checkoutRoots(
  projectRoot: string,
  workspace: Workspace | undefined,
  commonDir: (cwd: string) => Promise<string | undefined>,
): Promise<string[]> {
  if (workspace?.state !== 'ready' || !workspace.path) return [projectRoot]
  const [mine, project] = await Promise.all([commonDir(workspace.path), commonDir(projectRoot)])
  return mine && mine === project ? [...new Set([workspace.path, projectRoot])] : [projectRoot]
}

const markdownPolicy = {
  extensions: MARKDOWN,
  maxBytes: MAX_BYTES,
  kind: 'markdown',
}
const imagePolicy = {
  extensions: IMAGE,
  maxBytes: MAX_IMAGE_BYTES,
  kind: 'image',
}
type Policy = typeof markdownPolicy

export type Grant = { absolute: string; time: number }
export type GrantAccess = {
  grants: readonly Grant[]
  home: string
  now?: number
}

export const activeGrants = (grants: readonly Grant[], now = Date.now()) =>
  grants
    .filter((grant) => grant.time > now - 30 * 24 * 60 * 60 * 1000)
    .toSorted((a, b) => a.time - b.time)
    .slice(-200)

const expandHome = (path: string, home: string) =>
  path.startsWith('~/') ? resolve(home, path.slice(2)) : path

export async function grantFile(input: unknown, home = homedir()) {
  if (typeof input !== 'string') throw new Error('Name a markdown file')
  const path = expandHome(input.trim(), home)
  if (!isAbsolute(path)) throw new Error('Grant an absolute path')
  if (path.length > MAX_PATH || path.includes('\0')) throw new Error('That is not a file path')
  if (!MARKDOWN.test(path)) throw new Error('Only markdown files can be read here')
  const target = await real(path)
  if (!target) throw new Error(`No such file: ${path}`)
  return resolvedFile(target, dirname(target), markdownPolicy)
}

export async function allowsSiblings(folder: string, home: string) {
  if (folder === '/' || folder === home || folder === (await real(home))) return false
  const temps = [
    await real(tmpdir()),
    '/tmp',
    '/private/tmp',
    '/var/folders',
    '/private/var/folders',
  ]
  return !temps.some((root) => root && (folder === root || inside(root, folder)))
}

async function resolveGranted(input: string, access: GrantAccess, policy: Policy) {
  const path = expandHome(input, access.home)
  if (!isAbsolute(path)) throw new Error(`${input} is outside the project`)
  if (path.length > MAX_PATH || path.includes('\0')) throw new Error('That is not a file path')
  if (!policy.extensions.test(path)) throw new Error(`Only ${policy.kind} files can be read here`)
  const target = await real(path)
  if (!target) throw new Error(`No such file: ${path}`)
  const folder = dirname(target)
  const grants = activeGrants(access.grants, access.now)
  const exact = grants.some((grant) => grant.absolute === target)
  const sibling =
    !exact &&
    grants.some((grant) => dirname(grant.absolute) === folder) &&
    (await allowsSiblings(folder, access.home))
  if (!exact && !sibling) throw new Error(`${path} is outside the project`)
  return {
    ...(await resolvedFile(target, folder, policy)),
    granted: true as const,
  }
}

async function resolveAllowed(
  input: unknown,
  roots: readonly string[],
  policy: Policy,
  access?: GrantAccess,
) {
  if (access && typeof input === 'string' && input.trim().startsWith('~/'))
    return resolveGranted(input.trim(), access, policy)
  try {
    return await resolveFile(input, roots, policy)
  } catch (error) {
    if (
      !access ||
      typeof input !== 'string' ||
      !isAbsolute(input.trim()) ||
      !(error instanceof Error) ||
      !/outside the project|No such file/.test(error.message)
    )
      throw error
    return resolveGranted(input.trim(), access, policy)
  }
}

export const resolveMarkdown = (input: unknown, roots: readonly string[], access?: GrantAccess) =>
  resolveAllowed(input, roots, markdownPolicy, access)

async function resolveFile(
  input: unknown,
  roots: readonly string[],
  policy: Policy,
): Promise<Resolved> {
  if (typeof input !== 'string' || !input.trim()) throw new Error(`Name a ${policy.kind} file`)
  const path = input.trim()
  if (path.length > MAX_PATH || path.includes('\0')) throw new Error('That is not a file path')
  if (path.startsWith('~')) throw new Error('Home paths are not allowed: use a path in the project')
  if (!policy.extensions.test(path)) throw new Error(`Only ${policy.kind} files can be read here`)

  const realRoots = [
    ...new Set((await Promise.all(roots.map(real))).filter((root) => root !== undefined)),
  ]
  if (!realRoots.length) throw new Error('No project folder to read from')
  const candidates = isAbsolute(path) ? [path] : roots.map((root) => resolve(root, path))

  let outside = false
  for (const candidate of candidates) {
    const target = await real(candidate)
    if (!target) continue
    const root = realRoots.find((each) => inside(each, target))
    if (!root) {
      outside = true
      continue
    }
    return resolvedFile(target, root, policy)
  }
  throw new Error(outside ? `${path} is outside the project` : `No such file: ${path}`)
}

async function resolvedFile(target: string, root: string, policy: Policy): Promise<Resolved> {
  if (!policy.extensions.test(target)) throw new Error(`Only ${policy.kind} files can be read here`)
  const info = await stat(target)
  if (!info.isFile()) throw new Error(`${target} is not a file`)
  if (info.size > policy.maxBytes) throw tooLarge(target, policy.maxBytes)
  return {
    path: relative(root, target),
    absolute: target,
    root,
    size: info.size,
    mtime: info.mtimeMs,
  }
}

export async function readResolved(file: Resolved) {
  const { buffer, ...read } = await readBuffer(file, markdownPolicy)
  return { ...read, text: buffer.toString('utf8') }
}

export const HEAD_BYTES = 4096

export async function readHead(absolute: string, bytes = HEAD_BYTES) {
  const nofollow = process.platform === 'darwin' ? O_NOFOLLOW_ANY : constants.O_NOFOLLOW
  const handle = await open(absolute, constants.O_RDONLY | constants.O_NONBLOCK | nofollow).catch(
    ignoring(
      isMissing,
      isAccessDenied,
      isPermissionDenied,
      (error) => errnoCode(error) === 'ELOOP',
    ),
  )
  if (!handle) return undefined
  try {
    if (!(await handle.stat()).isFile()) return undefined
    const buffer = Buffer.alloc(bytes)
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0)
    const head = buffer.subarray(0, bytesRead).toString('utf8')
    return bytesRead === bytes ? head.replace(/\uFFFD+$/, '') : head
  } finally {
    await handle.close()
  }
}

export async function readImage(input: unknown, roots: readonly string[], access?: GrantAccess) {
  const file = await resolveAllowed(input, roots, imagePolicy, access)
  const { buffer } = await readBuffer(file, imagePolicy)
  return {
    data: buffer.toString('base64'),
    mimeType: IMAGE_TYPES[extname(file.absolute).toLowerCase()],
  }
}

async function readBuffer(file: Resolved, policy: Policy) {
  const nofollow = process.platform === 'darwin' ? O_NOFOLLOW_ANY : constants.O_NOFOLLOW
  const handle = await open(file.absolute, constants.O_RDONLY | nofollow).catch(
    (error: unknown) => {
      throw errnoCode(error) === 'ELOOP' ? changed(file.path) : error
    },
  )
  try {
    const opened = await handle.stat()
    if (!opened.isFile()) throw changed(file.path)
    if (process.platform !== 'darwin') {
      const now = await real(file.absolute)
      const there = now === undefined ? undefined : await stat(now).catch(ignoring(isMissing))
      if (
        !now ||
        !inside(file.root, now) ||
        !policy.extensions.test(now) ||
        there?.dev !== opened.dev ||
        there.ino !== opened.ino
      )
        throw changed(file.path)
    }
    const buffer = Buffer.alloc(policy.maxBytes + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length)
      if (bytesRead === 0) break
      length += bytesRead
    }
    if (length > policy.maxBytes) throw tooLarge(file.path, policy.maxBytes)
    return {
      ...file,
      size: length,
      mtime: opened.mtimeMs,
      buffer: buffer.subarray(0, length),
    }
  } finally {
    await handle.close()
  }
}
