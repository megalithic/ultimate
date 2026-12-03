import { expect, it, vi } from 'vitest'
import { MentionLink } from '../../extensions/conversations/mention.solid.tsx'
import {
  mentionHref,
  parseMention,
  parseMessageMention,
  parseRemoteMessageMention,
  isWebUrl,
  remarkMentions,
  splitLinks,
  splitMentions,
} from '../../web/src/components/ai/mentions.ts'
import { parse } from '../../web/src/components/markdown/parse.ts'
import type { ElementContent } from '../../web/src/components/markdown/parse.ts'
import { renderSolid } from './solid-dom-setup.ts'

const { openEntry, switchConversation, showSurface } = vi.hoisted(() => ({
  openEntry: vi.fn<(event: string, data: unknown) => void>(),
  switchConversation: vi.fn<(id: number) => void>(),
  showSurface: vi.fn<(surface: string) => void>(),
}))
vi.mock('@/sdk/solid', () => ({
  ROOT: 1,
  cn: (...names: unknown[]) => names.filter(Boolean).join(' '),
  events: { emit: openEntry },
  useDocOf: () => () => ({ conversations: { 157029: { feature: 'Sidebar' } } }),
  useConversations: () => () => [{ id: 157029, title: 'Sidebar polish landed' }],
  switchConversation,
  showSurface,
}))

const mentions = (text: string) =>
  splitMentions(text).flatMap((part) => (typeof part === 'string' ? [] : [part.text]))

it('finds conversation mentions and breadcrumbs in running text', () => {
  expect(mentions('I reopened #157029, then #157833/158003 (and #30726).')).toEqual([
    '#157029',
    '#157833/158003',
    '#30726',
  ])
})

it('leaves short numbers, words, paths, URLs and entities alone', () => {
  expect(
    mentions(
      '#1 priority, issue #12, a#157029, x/#157029, https://h.dev/p#157029, &#160;, #157029x, ##157029, #157/a',
    ),
  ).toEqual([])
})

it('finds card and message references, as written, with their message href', () => {
  const parts = splitMentions(
    'Where is card 125? See Message 209, (message 7), card #1234. Not scorecard 3.',
  )
  expect(
    parts.flatMap((part) =>
      typeof part === 'string' ? [] : [{ href: part.href, text: part.text }],
    ),
  ).toEqual([
    { href: '#message-125', text: 'card 125' },
    { href: '#message-209', text: 'Message 209' },
    { href: '#message-7', text: 'message 7' },
    { href: '#message-1234', text: 'card #1234' },
  ])
  expect(mentions('card12, card 12x, message 2.5, re-message 4, card 3/4, message #5')).toEqual([])
  expect(mentions('1. Update the card\n2. Fix the commit message\n3. Rebase')).toEqual([])
  expect(splitMentions('I will message #108130 with the fix')[1]).toMatchObject({
    href: mentionHref('108130'),
    text: '#108130',
  })
  expect(parseMessageMention('#message-125')).toBe(125)
  expect(parseMessageMention(mentionHref('125'))).toBeUndefined()
})

it('round-trips a mention through its href', () => {
  expect(parseMention(mentionHref('157029'))).toEqual({
    conversation: 157029,
    entry: undefined,
  })
  expect(parseMention(mentionHref('157029', '158003'))).toEqual({
    conversation: 157029,
    entry: 158003,
  })
  expect(parseMention('https://example.com/?conversation=1')).toBeUndefined()
})

type Node = { type: string; value?: string; url?: string; children?: Node[] }
const text = (value: string): Node => ({ type: 'text', value })

it('turns text mentions into links but never inside code or existing links', () => {
  const tree: Node = {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [text('see #157029 and '), { type: 'inlineCode', value: '#157833' }],
      },
      { type: 'code', value: 'echo #157833' },
      { type: 'link', url: 'https://x.dev', children: [text('#157833')] },
    ],
  }
  remarkMentions()(tree)
  expect(tree.children?.[0]?.children).toEqual([
    text('see '),
    { type: 'link', url: '#conversation-157029', children: [text('#157029')] },
    text(' and '),
    { type: 'inlineCode', value: '#157833' },
  ])
  expect(tree.children?.[1]).toEqual({ type: 'code', value: 'echo #157833' })
  expect(tree.children?.[2]?.children).toEqual([text('#157833')])
})

it('keeps the text of an inline HTML link as that link', () => {
  const html = (value: string): Node => ({ type: 'html', value })
  const paragraph: Node = {
    type: 'paragraph',
    children: [
      html('<a href="https://example.org">'),
      text('card 7'),
      html('</a>'),
      html('<a href="https://example.org">'),
      { type: 'strong', children: [text('card 9')] },
      html('</a>'),
      text(' card 8'),
    ],
  }
  remarkMentions()({ type: 'root', children: [paragraph] })
  expect(paragraph.children).toEqual([
    html('<a href="https://example.org">'),
    text('card 7'),
    html('</a>'),
    html('<a href="https://example.org">'),
    { type: 'strong', children: [text('card 9')] },
    html('</a>'),
    text(' '),
    { type: 'link', url: '#message-8', children: [text('card 8')] },
  ])
})

it('leaves a URL in inline code inside an inline HTML link alone, and links a tab-separated card in Markdown', () => {
  const html = (value: string): Node => ({ type: 'html', value })
  const code = { type: 'inlineCode', value: 'https://example.org/inner' }
  const paragraph: Node = {
    type: 'paragraph',
    children: [html('<a href="https://example.org">'), code, html('</a>'), text(' see card\t9')],
  }
  remarkMentions()({ type: 'root', children: [paragraph] })
  expect(paragraph.children).toEqual([
    html('<a href="https://example.org">'),
    code,
    html('</a>'),
    text(' see '),
    { type: 'link', url: '#message-9', children: [text('card\t9')] },
  ])
})

it('renders a known mention as its chip and an unknown one as its text', () => {
  const known = renderSolid(() => (
    <MentionLink core="core" href={mentionHref('157029', '158003')}>
      #157029/158003
    </MentionLink>
  ))
  const chip = known.querySelector<HTMLAnchorElement>('a[data-conversation-mention="157029"]')!
  expect(chip.querySelector('[data-feature="Sidebar"]')).not.toBeNull()
  expect(chip.textContent).toContain('/158003')
  expect(chip.title).toBe('Open #157029 at entry 158003: Sidebar polish landed')
  chip.click()
  expect(openEntry).toHaveBeenCalledExactlyOnceWith('messages:open', {
    conversation: 157029,
    entry: 158003,
  })
  expect(showSurface).toHaveBeenCalledExactlyOnceWith('agent')
  expect(switchConversation).toHaveBeenCalledExactlyOnceWith(157029)

  const unknown = renderSolid(() => (
    <MentionLink core="#999999" href={mentionHref('999999')}>
      #999999
    </MentionLink>
  ))
  expect(unknown.textContent).toBe('#999999')
  expect(unknown.querySelector('a')).toBeNull()
})

it('links message and card ids in prose, which name a card by its global id alone', () => {
  const parts = splitMentions('Answered message 706 and Card 12; see #157029/706.').filter(
    (part) => typeof part !== 'string',
  )
  expect(parts.map((part) => [part.text, part.href])).toEqual([
    ['message 706', '#message-706'],
    ['Card 12', '#message-12'],
    ['#157029/706', '#conversation-157029-706'],
  ])
  expect(parseMessageMention('#message-706')).toBe(706)
  expect(parseMessageMention(mentionHref('706'))).toBeUndefined()
  expect(mentions('a message, message-706, card 1.5, postcard 3, message 7x')).toEqual([])
  expect(
    mentions(
      'the message 5 seconds ago; insert the card 2 inches in; card 3 of 5; message 2 more times',
    ),
  ).toEqual([])
  expect(mentions('see message 706 for details, then card 12 is done')).toEqual([
    'message 706',
    'card 12',
  ])
})

it('links a message on another project, optionally on a named machine', () => {
  const parts = splitMentions(
    "sent to my-app (message 501@my-app), the laptop's message 7@.config:laptop.",
  ).filter((part) => typeof part !== 'string')
  expect(parts.map((part) => [part.text, part.href])).toEqual([
    ['message 501@my-app', '#message-501@my-app'],
    ['message 7@.config:laptop', '#message-7@.config:laptop'],
  ])
  expect(parseRemoteMessageMention('#message-501@my-app')).toEqual({
    message: 501,
    project: 'my-app',
  })
  expect(parseRemoteMessageMention('#message-7@.config:laptop')).toEqual({
    message: 7,
    project: '.config',
    machine: 'laptop',
  })
  expect(parseMessageMention('#message-501@my-app')).toBeUndefined()
  expect(parseRemoteMessageMention('#message-501')).toBeUndefined()
  expect(
    mentions(
      'message 5@3pm, message 5@ noon, card 2@x@y, card 2@x.y@z, message 5@app:host/notes, message 5@a:b:c',
    ),
  ).toEqual([])
  expect(mentions('see message 706: done. Then message 8@app.')).toEqual([
    'message 706',
    'message 8@app',
  ])
})

it('links a mention on a dotted project, which GFM would autolink as an email', () => {
  const links = (nodes: ElementContent[]): string[] =>
    nodes.flatMap((node) =>
      node.type !== 'element'
        ? []
        : node.tagName === 'a'
          ? [String(node.properties.href)]
          : links(node.children),
    )
  const hrefs = (markdown: string) => links(parse(markdown).nodes)
  expect(hrefs('message 567@.config')).toEqual(['#message-567@.config'])
  expect(hrefs('message 7@.config:laptop')).toEqual(['#message-7@.config:laptop'])
  expect(hrefs('message 501@my-app')).toEqual(['#message-501@my-app'])
  expect(hrefs('card 3@other_app')).toEqual(['#message-3@other_app'])
  expect(hrefs('Then see message 5@.config.')).toEqual(['#message-5@.config'])
  expect(hrefs('mail user@example.com or 567@.config')).toEqual([
    'mailto:user@example.com',
    'mailto:567@.config',
  ])
  expect(hrefs('message [567@example.com](mailto:567@example.com)')).toEqual([
    'mailto:567@example.com',
  ])
  expect(hrefs('message 5@x.y@z.com')).toEqual(['mailto:5@x.y'])
})

it('links every id of a list that starts with cards or messages, asides included', () => {
  const parts = splitMentions(
    'Next: cards 41 (try the flow), 42 (layout, see #157029) and 43. Messages 7 or 8, then 9.',
  ).filter((part) => typeof part !== 'string')
  expect(parts.map((part) => [part.text, part.href])).toEqual([
    ['cards 41', '#message-41'],
    ['42', '#message-42'],
    ['#157029', '#conversation-157029'],
    ['43', '#message-43'],
    ['Messages 7', '#message-7'],
    ['8', '#message-8'],
  ])
  expect(mentions('cards 12 and 13 of 20; messages 5, 6 and 7 seconds ago')).toEqual([
    'cards 12',
    'messages 5',
    '6',
  ])
  expect(mentions('two cards, 3 messages, scorecards 4 and 5')).toEqual([])
})

const links = (prose: string) =>
  splitLinks(prose).flatMap((part) => (typeof part === 'string' ? [] : [[part.text, part.href]]))

it('links http and https URLs in plain text without the punctuation around them', () => {
  expect(links('Open http://localhost:4790. Then https://example.com/a?b=1&c=2, done!')).toEqual([
    ['http://localhost:4790', 'http://localhost:4790'],
    ['https://example.com/a?b=1&c=2', 'https://example.com/a?b=1&c=2'],
  ])
  expect(links('(see https://example.com/wiki/Foo_(bar)) and (https://example.com/x)')).toEqual([
    ['https://example.com/wiki/Foo_(bar)', 'https://example.com/wiki/Foo_(bar)'],
    ['https://example.com/x', 'https://example.com/x'],
  ])
  expect(links('card 12 is at https://example.com/p#157029, #157029 is the branch')).toEqual([
    ['card 12', '#message-12'],
    ['https://example.com/p#157029', 'https://example.com/p#157029'],
    ['#157029', '#conversation-157029'],
  ])
})

it('never links a script, data or other-scheme string', () => {
  expect(
    links('javascript:alert(1) data:text/html,x file:///etc/passwd ftp://x.dev xhttp://x.dev'),
  ).toEqual([])
  expect(isWebUrl('javascript:alert(1)')).toBe(false)
  expect(isWebUrl('https://x.dev/a b')).toBe(false)
  expect(isWebUrl('HTTPS://x.dev')).toBe(true)
})

const anchors = (markdown: string) => {
  const found: [string, string][] = []
  const walk = (node: ElementContent) => {
    if (node.type !== 'element') return
    if (node.tagName === 'a')
      found.push([
        String(node.properties.href),
        node.children
          .map((c) => (c.type === 'element' ? `<${c.tagName}>` : 'value' in c ? c.value : ''))
          .join(''),
      ])
    else node.children.forEach(walk)
  }
  parse(markdown).nodes.forEach(walk)
  return found
}

it('links a URL written as inline code, keeping the code, and leaves fenced blocks as text', () => {
  expect(anchors('Up at `http://localhost:4790` and `https://x.dev/a?b=1`.')).toEqual([
    ['http://localhost:4790/', '<code>'],
    ['https://x.dev/a?b=1', '<code>'],
  ])
  expect(
    anchors(
      '`javascript:alert(1)` `https://x.dev/a b` `see https://x.dev`\n\n```sh\ncurl https://x.dev\n```',
    ),
  ).toEqual([])
  expect(anchors('bare https://x.dev/a). and (http://localhost:4790/tidewave)')).toEqual([
    ['https://x.dev/a', 'https://x.dev/a'],
    ['http://localhost:4790/tidewave', 'http://localhost:4790/tidewave'],
  ])
})

it('keeps a list of cards going across a URL or inline code in an aside', () => {
  expect(links('cards 41 (https://example.com/a), 42 and 43')).toEqual([
    ['cards 41', '#message-41'],
    ['https://example.com/a', 'https://example.com/a'],
    ['42', '#message-42'],
    ['43', '#message-43'],
  ])
  expect(
    anchors('cards 41 (see `https://x.dev/a` and **this**), 42 and 43, then `cards 9` and #157029'),
  ).toEqual([
    ['#message-41', 'cards 41'],
    ['https://x.dev/a', '<code>'],
    ['#message-42', '42'],
    ['#message-43', '43'],
    ['#conversation-157029', '#157029'],
  ])
})

it('links an upper-case scheme and never a URL in a fenced block of plain text', () => {
  expect(links('Open HTTPS://Example.com/A now')).toEqual([
    ['HTTPS://Example.com/A', 'HTTPS://Example.com/A'],
  ])
  const fenced =
    'Run this:\n```sh\ncurl https://x.dev/a # card 5\n```\nthen https://x.dev/b\n~~~\nhttp://y.dev\n'
  expect(links(fenced)).toEqual([['https://x.dev/b', 'https://x.dev/b']])
  expect(
    splitLinks(fenced)
      .map((part) => (typeof part === 'string' ? part : part.text))
      .join(''),
  ).toBe(fenced)
})

it('keeps every line of a fenced block in plain text unlinked, closed, unclosed or empty', () => {
  for (const fence of ['```', '~~~']) {
    const closed = [
      fence,
      'echo ready',
      'curl https://x.dev/in # card 5',
      fence,
      'https://x.dev/out',
    ]
    expect(links(closed.join('\n'))).toEqual([['https://x.dev/out', 'https://x.dev/out']])
    expect(links(`${fence}\n${fence}\nhttps://x.dev/out`)).toEqual([
      ['https://x.dev/out', 'https://x.dev/out'],
    ])
    expect(links(`before https://x.dev/a\n${fence}sh\none\nhttps://x.dev/in\ncard 5`)).toEqual([
      ['https://x.dev/a', 'https://x.dev/a'],
    ])
  }
  expect(
    links('```\nhttps://x.dev/in\n~~~\nhttps://x.dev/still-in\n```\nhttps://x.dev/out'),
  ).toEqual([['https://x.dev/out', 'https://x.dev/out']])
  expect(links('```https://x.dev/a``` and\n``` `x` https://x.dev/b')).toEqual([
    ['https://x.dev/a', 'https://x.dev/a'],
    ['https://x.dev/b', 'https://x.dev/b'],
  ])
})
