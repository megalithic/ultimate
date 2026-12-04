import type { ConversationId } from '@earendil-works/pi-durable'
import {
  ArrowLeft,
  BookOpen,
  Copy,
  ExternalLink,
  GitBranch,
  GitPullRequest,
  Globe,
  MessageSquare,
  Pin,
} from '@lucide/solid'
import { createMemo, For, Show } from 'solid-js'
import { Markdown } from '@/components/markdown/markdown.solid.tsx'
import { Button } from '@/components/ui/button.solid.tsx'
import {
  Provided,
  api,
  cn,
  column,
  errorMessage,
  events,
  formatAgo,
  notify,
  showSurface,
  switchConversation,
  useCopy,
  useEnabled,
} from '@/sdk/solid'
import { ConversationRef } from '../conversations/ui.solid.tsx'
import { GrantAction } from '../reader/refs.ts'
import { Body, MessageExtras, MessageImages } from '../messages/ui.solid.tsx'
import { MessageQuestions } from '../questions/ui.solid.tsx'
import { Toggle } from '@/components/ui/toggle.solid.tsx'
import { KindBadge } from './badge.solid.tsx'
import { STALE_AFTER_MS, amber, asOneParagraph, kindOf, lead, senderOf } from './items.web.ts'
import type { CardLink, Entry } from './items.web.ts'
import { ItemFollowUp } from './points.web.ts'
import { useView } from './view.solid.tsx'

const MARKDOWN = /\.(?:md|markdown)$/i

const openConversation = (conversation: ConversationId) => {
  showSurface('agent')
  switchConversation(conversation)
}

function LinkButtons(props: { links: readonly CardLink[] }) {
  const reader = useEnabled('reader')
  const { copy } = useCopy()
  const read = (path: string) =>
    api.action(GrantAction, { path }).then(
      ({ absolute }) => events.emit('reader:open', { path: absolute }),
      (error: unknown) => notify({ level: 'info', message: errorMessage(error) }),
    )
  const button = (link: CardLink) => {
    if (link.kind === 'url')
      return (
        <Button
          render={(attrs) => (
            <a
              {...attrs}
              aria-label={`Open ${link.label}`}
              data-inbox-link={link.url}
              href={link.url}
              rel="noreferrer"
              target="_blank"
              title={link.url}
            />
          )}
          size="sm"
          variant="outline"
        >
          {link.preview ? (
            <ExternalLink class="size-3.5" />
          ) : link.label.startsWith('PR ') || link.label.startsWith('Issue ') ? (
            <GitPullRequest class="size-3.5" />
          ) : (
            <Globe class="size-3.5" />
          )}
          {link.label}
        </Button>
      )
    if (link.kind === 'path') {
      const readable = reader() && MARKDOWN.test(link.path)
      return (
        <Button
          aria-label={`${readable ? 'Read' : 'Copy path'} ${link.path}`}
          data-inbox-link={link.path}
          onClick={() => (readable ? read(link.path) : copy(link.path))}
          size="sm"
          title={link.path}
          variant="outline"
        >
          {readable ? <BookOpen class="size-3.5" /> : <Copy class="size-3.5" />}
          {link.label}
        </Button>
      )
    }
    if (link.kind === 'message')
      return (
        <Button
          aria-label={`Open message ${link.message}`}
          data-inbox-link={`message:${link.message}`}
          onClick={() => events.emit('messages:open', { message: link.message })}
          size="sm"
          variant="outline"
        >
          <MessageSquare class="size-3.5" />
          {link.label}
        </Button>
      )
    return (
      <Button
        aria-label={`Open conversation #${link.conversation}`}
        class="max-w-64"
        data-inbox-link={`conversation:${link.conversation}`}
        onClick={() => openConversation(link.conversation)}
        size="sm"
        variant="outline"
      >
        <ConversationRef class="text-[12px]" id={link.conversation} />
      </Button>
    )
  }
  return <For each={props.links}>{(link) => button(link)}</For>
}

export function Reading(props: {
  entry: Entry & { links?: readonly CardLink[] }
  now: number
  phone: boolean
  onBack: () => void
}) {
  const view = useView()
  const message = () => props.entry.message
  const text = createMemo(() => {
    const item = props.entry
    return item.message ? lead(item.message.text) : { title: item.item.title, body: '' }
  })
  const images = createMemo(() => {
    const item = message()
    return item?.images && typeof item.from === 'number'
      ? { from: item.from, entry: item.images.entry }
      : undefined
  })
  const sender = createMemo(() => senderOf(props.entry))
  const time = createMemo(() => new Date(props.entry.at))
  const openBranch = () => {
    const { conversation } = sender()
    if (conversation === undefined) return
    const item = message()
    if (item) events.emit('messages:open', { conversation, message: item.id })
    openConversation(conversation)
  }
  return (
    <div
      class="flex min-h-0 min-w-0 flex-1 flex-col"
      data-inbox-item={message()?.id ?? props.entry.key}
    >
      <Show when={props.phone}>
        <div class="flex h-10 shrink-0 items-center gap-2 border-b border-border/70 px-2">
          <Button
            aria-label="Back to the Inbox"
            onClick={() => props.onBack()}
            size="icon"
            variant="ghost"
          >
            <ArrowLeft class="size-4" />
          </Button>
          <span class="section-label">Inbox</span>
        </div>
      </Show>
      <div class="relative min-h-0 flex-1 overflow-y-auto">
        <div
          class={
            props.phone
              ? 'px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
              : cn(column(), 'pt-8 pb-12')
          }
        >
          <header class="flex min-w-0 flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <Show when={sender().conversation} fallback={sender().from}>
              {(conversation) => (
                <>
                  <ConversationRef id={conversation()} />
                  <span>·</span>
                </>
              )}
            </Show>
            <KindBadge kind={kindOf(props.entry, props.entry.links ?? [])} />
            <span class="ml-auto flex items-center gap-1">
              waited
              <time
                class={cn(
                  'shrink-0 font-mono text-[11px] tabular-nums',
                  props.now - props.entry.at > STALE_AFTER_MS && amber,
                )}
                datetime={time().toISOString()}
                title={`Asked ${time().toLocaleString()}`}
              >
                {formatAgo(props.entry.at, props.now)}
              </time>
            </span>
          </header>
          <h2 class="mt-3 text-[17px] leading-7 font-semibold tracking-[-0.01em]">
            <Markdown text={asOneParagraph(text().title)} without={['img']} />
          </h2>
          <Show when={text().body}>
            {(body) => <Body class="mt-1 px-0 py-0 text-[15px] leading-6" text={body()} />}
          </Show>
          <Show when={images()}>
            {(image) => (
              <div class="mt-4 overflow-hidden rounded-lg border border-border/70 bg-card/60 [&>div]:border-t-0">
                <MessageImages conversation={image().from} entry={image().entry} />
              </div>
            )}
          </Show>
          <div class="mt-4 flex flex-wrap items-center gap-2">
            <LinkButtons links={props.entry.links ?? []} />
            <Show when={view}>
              {(inbox) => (
                <Toggle
                  aria-label={inbox().pinned(props.entry) ? 'Unpin from the top' : 'Pin to the top'}
                  bind={[() => inbox().pinned(props.entry), () => inbox().togglePin(props.entry)]}
                  class="text-muted-foreground data-pressed:bg-transparent data-pressed:text-foreground"
                  size="sm"
                  title="Pinned items stay at the top of the Inbox until they leave it"
                  variant="ghost"
                >
                  <Pin class={cn('size-3.5', inbox().pinned(props.entry) && 'fill-current')} />
                  {inbox().pinned(props.entry) ? 'Pinned' : 'Pin'}
                </Toggle>
              )}
            </Show>
            <Show when={sender().conversation}>
              {(conversation) => (
                <Button
                  class="text-muted-foreground"
                  onClick={openBranch}
                  size="sm"
                  variant="ghost"
                >
                  <GitBranch class="size-3.5" /> Open in branch #{conversation()}
                </Button>
              )}
            </Show>
          </div>
          <div class={props.phone ? 'mt-5' : 'mt-6'}>
            <Show when={message()} fallback={props.entry.item?.pane}>
              {(question) => (
                <div class="overflow-hidden rounded-lg border border-border/70 bg-card/60">
                  <Provided input={{ message: question() }} point={MessageExtras} />
                  <MessageQuestions keys={!props.phone} message={question()} />
                </div>
              )}
            </Show>
          </div>
          <Show when={props.entry.item?.conversation !== undefined && props.entry.item}>
            {(item) => <Provided input={item()} point={ItemFollowUp} />}
          </Show>
        </div>
      </div>
    </div>
  )
}
