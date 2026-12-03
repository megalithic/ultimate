import { parseConversationId, parseEntryId } from '../../../../lib/ids.shared.ts'
export const mentionPattern = /(?<![\w/#&])#(\d{3,})(?:\/(\d+))?(?![\w/])/g
const quantity =
  ' ?(?:%|percent|times|more|of|ms|s|secs?|seconds?|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?|px|mm|cm|m|inch(?:es)?|ft|feet)\\b'
const name = '[\\w-](?:[\\w.-]*[\\w-])?'
const projectName = '[A-Za-z_.](?:[\\w.-]*[\\w-])?'
const globalMessageIdMention = new RegExp(
  `(?<![\\w/#&-])(?:[Mm]essage|[Cc]ard) (\\d+)(?:@(${projectName})(?::(${name}))?)?(?![\\w/@]|[.:]\\w|${quantity})`,
  'g',
)
const idEnd = `(?![\\w/@]|[.:]\\w|${quantity})`
/** `cards 3421`, `messages 12`: the first id of a list that goes on in `listedId`. */
const pluralMention = `(?<![\\w/#&-])(?:[Mm]essages|[Cc]ards) (\\d+)${idEnd}`
/** The next id of a plural list, after an optional aside: `(try it), 3432` or ` and 3312`. */
const listedId = new RegExp(
  `^(\\s?\\((?:[^()\\n]|\\([^()\\n]*\\))*\\))?(,? (?:and|or) |, ?)(\\d+)${idEnd}`,
)
const anyMention = new RegExp(
  `${mentionPattern.source}|${globalMessageIdMention.source}|${pluralMention}`,
  'g',
)

export const mentionHref = (conversation: string, entry?: string) =>
  `#conversation-${conversation}${entry ? `-${entry}` : ''}`
export const messageHref = (message: string, project?: string, machine?: string) =>
  `#message-${message}${project ? `@${project}${machine ? `:${machine}` : ''}` : ''}`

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
      for (let next = listedId.exec(text.slice(at)); next; next = listedId.exec(text.slice(at))) {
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

const bareUrl = /(?<![\w/:@.-])https?:\/\/[^\s<>"'`]+/g
const trailing = /[.,;:!?*_~'"]+$/

/** `raw` as an http(s) URL without the punctuation and unmatched `)` that end the sentence around it. */
function trimmedUrl(raw: string) {
  let url = raw.replace(trailing, '')
  while (url.endsWith(')') && url.split('(').length < url.split(')').length)
    url = url.slice(0, -1).replace(trailing, '')
  return isWebUrl(url) ? url : undefined
}

/** True only for an absolute http or https URL, so no text ever becomes a script or other-scheme link. */
export function isWebUrl(text: string) {
  if (/\s/.test(text) || !URL.canParse(text)) return false
  const { protocol } = new URL(text)
  return protocol === 'http:' || protocol === 'https:'
}

/** Plain text split into its http(s) URLs, mentions and the text between, for prose that is not Markdown. */
export function splitLinks(text: string): (string | { text: string; href: string })[] {
  const parts: (string | { text: string; href: string })[] = []
  let last = 0
  for (const match of text.matchAll(bareUrl)) {
    const url = trimmedUrl(match[0])
    if (!url || match.index < last) continue
    parts.push(...splitMentions(text.slice(last, match.index)), {
      text: url,
      href: url,
    })
    last = match.index + url.length
  }
  parts.push(...splitMentions(text.slice(last)))
  return parts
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
    node.children = foldGfmEmailAutolinksIntoMentions(node.children).flatMap((child) => {
      const code = child.type === 'inlineCode' ? child.value?.trim() : undefined
      if (code && isWebUrl(code)) return [{ type: 'link', url: code, children: [child] }]
      if (child.type !== 'text' || !child.value || !/#|messages? |cards? /i.test(child.value)) {
        visit(child)
        return [child]
      }
      return splitMentions(child.value).map((part) =>
        typeof part === 'string'
          ? { type: 'text', value: part }
          : {
              type: 'link',
              url: part.href,
              children: [{ type: 'text', value: part.text }],
            },
      )
    })
  }
  return visit
}
