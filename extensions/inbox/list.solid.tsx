import { Clock, Pin } from '@lucide/solid'
import { For, Show, createMemo } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { Kbd } from '@/components/ui/kbd.solid.tsx'
import { Toggle, ToggleGroup } from '@/components/ui/toggle.solid.tsx'
import {
  cn,
  events,
  formatAgo,
  showSurface,
  switchConversation,
  useNow,
  useShortcut,
  useUiState,
} from '@/sdk/solid'
import { ConversationRef } from '../conversations/ui.solid.tsx'
import { KindBadge, badgeClass, hueOf } from './badge.solid.tsx'
import { ALL, SELECTED, SHOWN_PER_BLOCK, STALE_AFTER_MS, amber, shown } from './items.web.ts'
import type { Anchor, BlockId, Row, Selection } from './items.web.ts'
import type { InboxView } from './view.solid.tsx'

const rowLabel = (row: Row) =>
  `${row.title} (${row.message === undefined ? row.key : `#${row.message}`})`

function InboxRow(props: {
  row: Row
  now: number
  current: boolean
  select: (row: Anchor) => void
  togglePin: (row: Anchor) => void
}) {
  return (
    <div class="group/row relative" data-inbox-pinned={props.row.pinned ? '' : undefined}>
      <Button
        aria-current={props.current ? 'true' : undefined}
        aria-label={`Read ${rowLabel(props.row)}`}
        class={cn(
          'flex w-full flex-col items-stretch gap-1 rounded-md px-3 py-2.5 text-left focus-visible:ring-1 hover:bg-accent/40',
          props.current && 'bg-accent/60 hover:bg-accent/60',
        )}
        data-inbox-row={props.row.message ?? props.row.key}
        onClick={(event) => {
          if (event?.currentTarget instanceof HTMLElement) event.currentTarget.blur()
          props.select(props.row)
        }}
        size={null}
        variant={null}
      >
        <span class="flex min-w-0 items-center gap-2">
          <KindBadge kind={props.row.kind} />
          <Show
            when={props.row.conversation}
            fallback={
              <span class="truncate font-mono text-[10.5px] text-muted-foreground/70">
                {props.row.from}
              </span>
            }
          >
            {(id) => (
              <ConversationRef
                class="min-w-0 font-mono text-[10.5px] text-muted-foreground/70"
                id={id()}
              />
            )}
          </Show>
          <time
            class={cn(
              'ml-auto shrink-0 font-mono text-[11px] tabular-nums',
              props.now - props.row.at > STALE_AFTER_MS ? amber : 'text-muted-foreground',
            )}
            datetime={new Date(props.row.at).toISOString()}
            title={`Waiting since ${new Date(props.row.at).toLocaleString()}`}
          >
            {formatAgo(props.row.at, props.now)}
          </time>
        </span>
        <span class="truncate pe-7 text-[13px] font-medium text-foreground">{props.row.title}</span>
        <Show when={props.row.gist}>
          <span class="truncate pe-7 text-[12px] font-normal text-muted-foreground">
            {props.row.gist}
            <Show when={props.row.more}>
              <span class="font-mono text-[11px]"> +{props.row.more}</span>
            </Show>
          </span>
        </Show>
      </Button>
      <Toggle
        aria-label={`${props.row.pinned ? 'Unpin' : 'Pin'} ${rowLabel(props.row)}`}
        bind={[() => !!props.row.pinned, () => props.togglePin(props.row)]}
        class={cn(
          'absolute end-2 top-7 size-6 rounded-md p-0 text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring hover:bg-accent hover:text-foreground data-pressed:bg-transparent data-pressed:text-foreground',
          !props.row.pinned &&
            'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-60',
        )}
        size={null}
        title={props.row.pinned ? 'Unpin' : 'Pin to the top'}
        variant={null}
      >
        <Pin class={cn('size-3.5', props.row.pinned && 'fill-current')} />
      </Toggle>
    </div>
  )
}

const blockTitles: Record<BlockId, string> = {
  pinned: 'Pinned',
  stale: 'Stale',
  rest: 'Newest',
}

const keyClass = 'h-4 min-w-4 rounded-[3px] px-1 font-mono text-[10px]'

export function List(props: { view: InboxView; phone: boolean }) {
  const now = useNow(60_000)
  const [selected, setSelected] = useUiState<Selection>(SELECTED, null)
  const rows = createMemo(() => props.view.blocks().flatMap((block) => block.rows))
  const current = createMemo(() => shown(rows(), selected()))
  const select = ({ key, at, rank }: Anchor) => setSelected({ key, at, rank, open: true })
  const filter = () => props.view.filter[0]()
  const setFilter = (next: string) => props.view.filter[1](next)
  const staleOnTop = () => props.view.staleOnTop[0]()
  const setStaleOnTop = (next: boolean) => props.view.staleOnTop[1](next)
  const headed = () => props.view.blocks().length > 1 || props.view.blocks()[0]?.id !== 'rest'

  const move = (step: number) => () => {
    const row = current()
    const at = rows().findIndex((candidate) => candidate.key === row?.key)
    const next = rows()[Math.max(0, Math.min(rows().length - 1, at + step))]
    if (next) select(next)
  }
  const open = () => {
    const { conversation, message } = current() ?? {}
    if (conversation === undefined) return
    if (message !== undefined) events.emit('messages:open', { conversation, message })
    showSurface('agent')
    switchConversation(conversation)
  }
  const keys = () => ({
    when: () => !props.phone && !!current(),
    repeat: true,
  })
  useShortcut('j', move(1), () => ({
    ...keys(),
    description: 'Inbox: next item',
  }))
  useShortcut('k', move(-1), () => ({
    ...keys(),
    description: 'Inbox: previous item',
  }))
  useShortcut('shift+o', open, () => ({
    ...keys(),
    repeat: false,
    description: 'Inbox: open its conversation',
  }))

  const chip =
    'h-auto py-0.5 font-normal transition-colors hover:bg-accent/60 data-pressed:text-foreground'
  return (
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex items-center justify-between gap-3 px-5 pt-4 pb-2" data-inbox-summary>
        <span class="section-label whitespace-nowrap">
          Waiting on you · <span class={amber}>{props.view.total()}</span>
        </span>
        <Show
          when={props.view.stale().length > 0}
          fallback={
            <Show when={props.view.total() > 0}>
              <span class="section-label">oldest {formatAgo(props.view.oldest(), now())}</span>
            </Show>
          }
        >
          <Toggle
            aria-label={`Keep ${props.view.stale().length} stale on top`}
            bind={[staleOnTop, setStaleOnTop]}
            class={cn(
              '-me-1.5 h-6 shrink-0 gap-1 rounded-md px-1.5 font-mono text-[11px] font-normal whitespace-nowrap text-muted-foreground hover:text-foreground data-pressed:bg-amber-500/10',
              staleOnTop() && amber,
            )}
            size={null}
            title={`Waiting over a day, oldest ${formatAgo(props.view.oldest(), now())}. ${staleOnTop() ? 'Kept on top: press to put them back in the list.' : 'Press to keep them on top.'}`}
            variant={null}
          >
            <Clock class="size-3" />
            {props.view.stale().length} stale
            <span class="text-muted-foreground">· {staleOnTop() ? 'on top' : 'in list'}</span>
          </Toggle>
        </Show>
      </div>
      <ToggleGroup
        aria-label="Show only"
        bind={[() => [filter()], ([next]) => setFilter(next ?? ALL)]}
        class={cn(
          'flex shrink-0 gap-1 px-4 pb-2',
          props.phone
            ? 'overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] pe-8 [scrollbar-width:none]'
            : 'flex-wrap',
        )}
        data-inbox-filters
      >
        <Toggle
          aria-label={`All · ${props.view.total()}`}
          class={cn(
            badgeClass,
            chip,
            'border-border text-muted-foreground data-pressed:border-foreground/40 data-pressed:bg-accent',
          )}
          size={null}
          value={ALL}
          variant={null}
        >
          All <span class="tabular-nums opacity-70">{props.view.total()}</span>
        </Toggle>
        <For each={props.view.kinds()} keyed={(kind) => kind.kind}>
          {(kind) => (
            <Toggle
              aria-label={`${kind().kind} · ${kind().count}`}
              class={cn(
                badgeClass,
                chip,
                hueOf(kind().kind).ring,
                filter() === kind().kind && hueOf(kind().kind).fill,
              )}
              size={null}
              value={kind().kind}
              variant={null}
            >
              <span
                aria-hidden="true"
                class={cn('size-1.5 rounded-full', hueOf(kind().kind).dot)}
              />
              {kind().kind} <span class="tabular-nums opacity-70">{kind().count}</span>
            </Toggle>
          )}
        </For>
      </ToggleGroup>
      <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-4" data-inbox-list>
        <Show
          when={props.view.blocks().length > 0}
          fallback={
            <div class="flex flex-col items-start gap-2 px-3 py-6 text-[13px] text-muted-foreground">
              <span>
                No <KindBadge kind={filter()} class="mx-0.5 align-middle" /> items wait on you.
              </span>
              <Button onClick={() => setFilter(ALL)} size="sm" variant="outline">
                Show all {props.view.total()}
              </Button>
            </div>
          }
        >
          <For each={props.view.blocks()} keyed={(block) => block.id}>
            {(block) => (
              <section
                aria-label={`${blockTitles[block().id]} · ${block().total}`}
                class="not-first:mt-2"
                data-inbox-block={block().id}
              >
                <Show when={headed()}>
                  <h3
                    class={cn(
                      'section-label flex items-center gap-1.5 px-3 pt-2 pb-1',
                      block().id === 'stale' && amber,
                    )}
                  >
                    {block().id === 'pinned' ? (
                      <Pin class="size-3 fill-current" />
                    ) : block().id === 'stale' ? (
                      <Clock class="size-3" />
                    ) : null}
                    {blockTitles[block().id]} · {block().total}
                  </h3>
                </Show>
                <For each={block().rows} keyed={(row) => row.key}>
                  {(row) => (
                    <InboxRow
                      current={!props.phone && row().key === current()?.key}
                      now={now()}
                      row={row()}
                      select={select}
                      togglePin={props.view.togglePin}
                    />
                  )}
                </For>
                <Show when={block().id !== 'rest' && block().total > SHOWN_PER_BLOCK}>
                  <Button
                    aria-label={`${block().hidden > 0 ? `Show ${block().hidden} more` : 'Show less'} ${blockTitles[block().id].toLowerCase()}`}
                    class="ms-3 h-6 px-0 font-mono text-[11px] font-normal text-muted-foreground hover:text-foreground"
                    onClick={() => props.view.toggleExpanded(block().id)}
                    size={null}
                    variant={null}
                  >
                    {block().hidden > 0 ? `${block().hidden} more` : 'less'}
                  </Button>
                </Show>
              </section>
            )}
          </For>
        </Show>
      </div>
      <Show when={!props.phone}>
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/70 px-5 py-2 font-mono text-[11px] text-muted-foreground">
          <span class="flex items-center gap-1">
            <Kbd class={keyClass}>j</Kbd>
            <Kbd class={keyClass}>k</Kbd> next
          </span>
          <span class="flex items-center gap-1">
            <Kbd class={keyClass}>⇧↵</Kbd> accept picks
          </span>
          <span class="flex items-center gap-1">
            <Kbd class={keyClass}>⇧O</Kbd> open branch
          </span>
        </div>
      </Show>
    </div>
  )
}
