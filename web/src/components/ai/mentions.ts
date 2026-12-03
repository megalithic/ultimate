import { parseConversationId, parseEntryId } from '../../../../lib/ids.shared.ts'
export const mentionPattern = /(?<![\w/#&])#(\d{3,})(?:\/(\d+))?(?![\w/])/g
const quantity =
  ' ?(?:%|percent|times|more|of|ms|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?|px|mm|cm|m|inch(?:es)?|ft|feet)\\b'
const name = '[\\w-](?:[\\w.-]*[\\w-])?'
const projectName = '[A-Za-z_.](?:[\\w.-]*[\\w-])?'
const globalMessageIdMention = new RegExp(
  `(?<![\\w/#&-])(?:[Mm]essage[ \\t]|[Cc]ard[ \\t]#?)(\\d+)(?:@(${projectName})(?::(${name}))?)?(?![\\w/@]|[.,:]\\d|[.:]\\w|${quantity})`,
  'g',
)
const idEnd = `(?![\\w/@]|[.:]\\w|${quantity})`
const pluralListStart = `(?<![\\w/#&-])(?:[Mm]essages|[Cc]ards) (\\d+)${idEnd}`
const nextListedIdAfterAnAside = new RegExp(
  `^(\\s?\\((?:[^()\\n]|\\([^()\\n]*\\))*\\))?(,? (?:and|or) |, ?)(\\d+)${idEnd}`,
)
const anyMention = new RegExp(
  `${mentionPattern.source}|${globalMessageIdMention.source}|${pluralListStart}`,
  'g',
)

export const mentionHref = (conversation: string, entry?: string) =>
  `#conversation-${conversation}${entry ? `-${entry}` : ''}`
export const messageHref = (message: string, project?: string, machine?: string) =>
  `#message-${message}${project ? `@${project}${machine ? `:${machine}` : ''}` : ''}`

export const messageMentionHref = (message: string) => `#message-${message}`

export function parseMention(href: string) {
  const match = /^#conversation-(\d+)(?:-(\d+))?$/.exec(href)
  return match
    ? {
        conversation: parseConversationId(Number(match[1])),
        entry: match[2] ? parseEntryId(Number(match[2])) : undefined,
      }
    : undefined
}

export function parseMessageMention(href: string) {
  const match = /^#message-(\d+)$/.exec(href)
  const id = match ? Number(match[1]) : NaN
  return Number.isSafeInteger(id) ? id : undefined
}

export function parseRemoteMessageMention(href: string) {
  const match = new RegExp(`^#message-(\\d+)@(${projectName})(?::(${name}))?$`).exec(href)
  const message = match ? Number(match[1]) : NaN
  return match && Number.isSafeInteger(message)
    ? { message, project: match[2], ...(match[3] ? { machine: match[3] } : {}) }
    : undefined
}

export const isMentionHref = (href: string) =>
  parseMention(href) !== undefined ||
  parseMessageMention(href) !== undefined ||
  parseRemoteMessageMention(href) !== undefined

type Mention = { text: string; href: string } & (
  | { conversation: string; entry?: string }
  | { message: string; project?: string; machine?: string }
)

const messageMention = (text: string, message: string): Mention => ({
  message,
  text,
  href: messageHref(message),
})

export function splitMentions(text: string): (string | Mention)[] {
  const parts: (string | Mention)[] = []
  let last = 0
  const pattern = new RegExp(anyMention.source, 'g')
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    if (match.index > last) parts.push(text.slice(last, match.index))
    if (match[6] !== undefined) {
      parts.push(messageMention(match[0], match[6]))
      let at = match.index + match[0].length
      for (
        let next = nextListedIdAfterAnAside.exec(text.slice(at));
        next;
        next = nextListedIdAfterAnAside.exec(text.slice(at))
      ) {
        const [whole, aside, joiner, id] = next
        if (aside) parts.push(...splitMentions(aside))
        parts.push(joiner, messageMention(id, id))
        at += whole.length
      }
      last = pattern.lastIndex = at
      continue
    }
    parts.push(
      match[3] === undefined
        ? {
            conversation: match[1],
            entry: match[2],
            text: match[0],
            href: mentionHref(match[1], match[2]),
          }
        : {
            message: match[3],
            ...(match[4] ? { project: match[4] } : {}),
            ...(match[5] ? { machine: match[5] } : {}),
            text: match[0],
            href: messageHref(match[3], match[4], match[5]),
          },
    )
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push(text.slice(last))
  return parts
}

const bareUrl = /(?<![\w/:@.-])https?:\/\/[^\s<>"'`]+/gi
const trailing = /[.,;:!?*_~'"]+$/

function urlWithoutTheSentencePunctuationAroundIt(raw: string) {
  let url = raw.replace(trailing, '')
  while (url.endsWith(')') && url.split('(').length < url.split(')').length)
    url = url.slice(0, -1).replace(trailing, '')
  return isWebUrl(url) ? url : undefined
}

export function isWebUrl(text: string) {
  if (/\s/.test(text) || !URL.canParse(text)) return false
  const { protocol } = new URL(text)
  return protocol === 'http:' || protocol === 'https:'
}

type Linked = string | { text: string; href: string }

const opaque = '\uE000'

function splitMentionsAcross(segments: readonly (string | undefined)[]) {
  const pieces: (string | Mention)[][] = segments.map(() => [])
  const starts: number[] = []
  let length = 0
  for (const text of segments) {
    starts.push(length)
    length += (text ?? opaque).length
  }
  const segmentAt = (offset: number) => starts.findLastIndex((start) => start <= offset)
  let at = 0
  for (const part of splitMentions(segments.map((text) => text ?? opaque).join(''))) {
    const text = typeof part === 'string' ? part : part.text
    if (typeof part !== 'string') pieces[segmentAt(at)].push(part)
    else
      for (let from = 0; from < text.length;) {
        const segment = segmentAt(at + from)
        const to = Math.min(text.length, (starts[segment + 1] ?? length) - at)
        if (segments[segment] !== undefined) pieces[segment].push(text.slice(from, to))
        from = to
      }
    at += text.length
  }
  return pieces
}

const fenceLine = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/

function fencedBlocks(text: string) {
  const blocks: { from: number; to: number }[] = []
  let open: { from: number; fence: string } | undefined
  let at = 0
  for (const line of text.split('\n')) {
    const fence = fenceLine.exec(line)?.[1]
    if (!open && fence) open = { from: at, fence }
    else if (
      open &&
      fence?.[0] === open.fence[0] &&
      fence.length >= open.fence.length &&
      !line.slice(line.indexOf(fence) + fence.length).trim()
    ) {
      blocks.push({ from: open.from, to: at + line.length })
      open = undefined
    }
    at += line.length + 1
  }
  if (open) blocks.push({ from: open.from, to: text.length })
  return blocks
}

export function splitLinks(text: string): Linked[] {
  const kept: { from: number; to: number; part: Linked }[] = []
  for (const block of fencedBlocks(text))
    kept.push({ ...block, part: text.slice(block.from, block.to) })
  for (const match of text.matchAll(bareUrl)) {
    const url = urlWithoutTheSentencePunctuationAroundIt(match[0])
    const inKept = kept.some((span) => match.index < span.to && match.index >= span.from)
    if (url && !inKept)
      kept.push({ from: match.index, to: match.index + url.length, part: { text: url, href: url } })
  }
  kept.sort((a, b) => a.from - b.from)
  const segments: (string | undefined)[] = []
  let last = 0
  for (const span of kept) {
    segments.push(text.slice(last, span.from), undefined)
    last = span.to
  }
  segments.push(text.slice(last))
  const pieces = splitMentionsAcross(segments)
  return pieces.flatMap((piece, index) =>
    segments[index] === undefined ? [kept[(index - 1) / 2].part] : piece,
  )
}

type Node = {
  type: string
  value?: string
  children?: Node[]
  url?: string
  position?: { start: { offset?: number }; end: { offset?: number } }
}

const literalEmailAutolinkText = (node: Node) => {
  const text = node.type === 'link' && node.children?.length === 1 ? node.children[0] : undefined
  const value = text?.type === 'text' ? text.value : undefined
  const span = node.position && (node.position.end.offset ?? 0) - (node.position.start.offset ?? 0)
  return value && node.url === `mailto:${value}` && span === value.length ? value : undefined
}

const mentionCovers = (text: string, from: number, to: number) => {
  let at = 0
  return splitMentions(text).some((part) => {
    at += (typeof part === 'string' ? part : part.text).length
    return typeof part !== 'string' && at - part.text.length <= from && at >= to
  })
}

function foldGfmEmailAutolinksIntoMentions(children: Node[]) {
  const out: Node[] = []
  for (let i = 0; i < children.length; i++) {
    const [before, link, after] = [out.at(-1), children[i], children[i + 1]]
    const email = literalEmailAutolinkText(link)
    if (before?.type !== 'text' || !before.value || !email) {
      out.push(link)
      continue
    }
    const rest = after?.type === 'text' ? (after.value ?? '') : ''
    const text = before.value + email + rest
    if (!mentionCovers(text, before.value.length, before.value.length + email.length)) {
      out.push(link)
      continue
    }
    before.value = text
    if (after?.type === 'text') i++
  }
  return out
}

export function remarkMentions() {
  const visit = (node: Node) => {
    const preservesExistingLink = () => node.type === 'link' || node.type === 'linkReference'
    if (!node.children || preservesExistingLink()) return
    const folded = foldGfmEmailAutolinksIntoMentions(node.children)
    let open = false
    const insideHtmlLink = folded.map((child) => {
      if (child.type === 'html' && child.value) {
        if (/^<a[\s>]/i.test(child.value)) open = true
        if (/^<\/a\s*>/i.test(child.value)) open = false
      }
      return open
    })
    const children = folded.map((child, index) => {
      const code = child.type === 'inlineCode' ? child.value?.trim() : undefined
      return code && isWebUrl(code) && !insideHtmlLink[index]
        ? { type: 'link', url: code, children: [child] }
        : child
    })
    const segments = children.map((child, index) =>
      !insideHtmlLink[index] && child.type === 'text' && child.value ? child.value : undefined,
    )
    const pieces = segments.some((text) => text && /#|messages?[ \t]|cards?[ \t]/i.test(text))
      ? splitMentionsAcross(segments)
      : undefined
    node.children = children.flatMap((child, index) => {
      if (insideHtmlLink[index]) return [child]
      if (!pieces || segments[index] === undefined) {
        visit(child)
        return [child]
      }
      return pieces[index].map((part) =>
        typeof part === 'string'
          ? { type: 'text', value: part }
          : { type: 'link', url: part.href, children: [{ type: 'text', value: part.text }] },
      )
    })
  }
  return visit
}
