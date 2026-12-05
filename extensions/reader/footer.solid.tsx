import type { ConversationId } from '@earendil-works/pi-durable'
import {
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  MessageSquareIcon,
  XIcon,
} from '@lucide/solid'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Button, buttonVariants } from '@/components/ui/button.solid.tsx'
import { Textarea } from '@/components/ui/input.solid.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog.solid.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.solid.tsx'
import { cn, ROOT, showSurface, switchConversation, useConversations, useDocOf } from '@/sdk/solid'
import { StandingDoc } from '../subagents/refs.ts'
import { limits, sendProblem } from './comments.web.ts'
import type { Drafts } from './comments.web.ts'

export type SendTarget = ConversationId | 'new'

export function Footer(props: {
  drafts: Drafts
  noteUnsaved: boolean
  discardRefused: boolean
  onNote: (note: string) => void
  onDiscard: () => void
  thread?: ConversationId
  origin?: ConversationId
  shown?: ConversationId
  sending: boolean
  error?: string
  onSend: (target?: SendTarget) => Promise<void>
}) {
  const conversations = useConversations()
  const standing = useDocOf(() => ROOT, StandingDoc)
  const targets = createMemo(() => {
    const all = conversations()
    const ultimate = standing()?.ultimate
    const ids = [
      ...new Set([
        props.shown,
        ultimate,
        ...all
          .toSorted((a, b) => (b.inputAt ?? 0) - (a.inputAt ?? 0) || b.id - a.id)
          .filter((item) => item.id !== ROOT)
          .map((item) => item.id),
      ]),
    ]
      .filter((id): id is ConversationId => id !== undefined)
      .slice(0, 7)
    return ids.map((id) => {
      const title = all.find((item) => item.id === id)?.title
      return {
        id,
        label: id === ultimate ? `@ultimate · #${id}` : `#${id}${title ? ` ${title}` : ''}`,
      }
    })
  })
  const [noting, setNoting] = createSignal(false)
  const [renewing, setRenewing] = createSignal(false)
  const renewable = () => props.thread !== undefined && props.origin !== undefined
  const count = () => props.drafts.comments.length
  const over = () => count() > limits.comments
  const problem = () => sendProblem(props.drafts)
  const sendTitle = () =>
    problem() ??
    (props.thread === undefined && props.origin !== undefined
      ? `Starts a thread for this file, a branch of #${props.origin}; later Sends go to it`
      : undefined)
  return (
    <div
      class="shrink-0 border-t border-border/70 bg-sidebar px-3 py-2 md:px-4"
      data-reader-footer=""
    >
      <Show when={noting() || props.drafts.note}>
        <Textarea
          aria-label="Overall note"
          class="mb-2 block max-h-40 min-h-12 w-full resize-y rounded-md border border-border/70 bg-background px-2.5 py-1.5 text-[13px] leading-relaxed outline-none placeholder:text-muted-foreground/50 focus:border-brand/50 focus-visible:ring-0"
          onValueChange={(note) => props.onNote(note)}
          placeholder="An overall note (optional)"
          value={props.drafts.note}
        />
      </Show>
      <Show when={props.drafts.note.length > limits.text}>
        <p class="mb-2 font-mono text-[11.5px] text-error" data-reader-note-over="" role="alert">
          {props.drafts.note.length.toLocaleString('en-US')} / {limits.text.toLocaleString('en-US')}{' '}
          · shorten the note to send
        </p>
      </Show>
      <Show when={props.noteUnsaved}>
        <p class="mb-2 font-mono text-[11.5px] text-error" data-reader-unsaved="" role="alert">
          Not saved: this browser's storage is full. The note stays here until you send or shorten
          it
        </p>
      </Show>
      <Show when={props.discardRefused}>
        <p class="mb-2 font-mono text-[11.5px] text-error" data-reader-unsaved="" role="alert">
          Not discarded: this browser's storage refused it. The comments stay until you try again
        </p>
      </Show>
      <Show when={props.error}>
        {(error) => (
          <p class="mb-2 flex items-start gap-1.5 font-mono text-[11.5px] text-error" role="alert">
            <CircleAlertIcon class="mt-px size-3.5 shrink-0" />
            <span class="min-w-0 break-words">Not sent: {error()}</span>
          </p>
        )}
      </Show>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span class="flex items-center gap-1.5 font-mono text-[11.5px] text-muted-foreground">
          <MessageSquareIcon class="size-3.5 text-brand" />
          <span class={cn(over() && 'text-error')} data-reader-count="">
            {count() === 0
              ? 'No comments · add a comment to send'
              : `${count()} comment${count() === 1 ? '' : 's'}`}
            {over() && ` · at most ${limits.comments}`}
          </span>
        </span>
        <Show when={!noting() && !props.drafts.note}>
          <Button
            aria-label="Add an overall note"
            class="font-mono text-[11.5px] font-normal text-muted-foreground hover:text-foreground"
            onClick={() => setNoting(true)}
            size={null}
            variant={null}
          >
            + note
          </Button>
        </Show>
        <div class="ml-auto flex items-center gap-1.5">
          <Button
            aria-label="Discard pending comments"
            data-agent-confirm="Discards every pending comment and the note on this file."
            onClick={() => {
              setNoting(false)
              props.onDiscard()
            }}
            size="xs"
            variant="ghost"
          >
            Discard
          </Button>
          <div class="flex items-center">
            <Button
              class="rounded-e-none"
              data-reader-send=""
              disabled={
                props.sending ||
                problem() !== undefined ||
                (props.thread ?? props.origin) === undefined
              }
              onClick={() => props.onSend()}
              size="xs"
              title={sendTitle()}
            >
              {props.sending
                ? 'Sending…'
                : props.thread === undefined
                  ? 'Send to new thread'
                  : `Send to #${props.thread}`}
              <ArrowRightIcon />
            </Button>
            <DropdownMenu
              onAction={(value) =>
                value === 'new' ? setRenewing(true) : props.onSend(Number(value) as ConversationId)
              }
            >
              <DropdownMenuTrigger
                aria-label="Send review to another conversation"
                class={cn(
                  buttonVariants({ size: 'icon-xs' }),
                  'rounded-s-none border-s border-background/30',
                )}
                disabled={props.sending || problem() !== undefined}
              >
                <ChevronDownIcon class="size-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <For each={targets()}>
                  {(target) => (
                    <DropdownMenuItem value={String(target.id)}>
                      Send review to {target.label}
                    </DropdownMenuItem>
                  )}
                </For>
                <Show when={renewable()}>
                  <DropdownMenuItem
                    class="border-t border-border/60"
                    data-reader-renew=""
                    value="new"
                  >
                    Send review to a new thread for this file…
                  </DropdownMenuItem>
                </Show>
              </DropdownMenuContent>
            </DropdownMenu>
            <Dialog onOpenChange={setRenewing} open={renewing()}>
              <DialogContent class="gap-0 overflow-hidden p-0 sm:max-w-md" showCloseButton={false}>
                <div class="px-5 pt-5 pb-4">
                  <DialogTitle class="text-[15px]">Start a new thread for this file?</DialogTitle>
                  <DialogDescription class="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    This review starts a new branch of #{props.origin}, and later Sends on this file
                    go to it. #{props.thread} stays as it is, but the new thread does not see the
                    comments sent there.
                  </DialogDescription>
                </div>
                <div class="flex justify-end gap-2 border-t border-border/70 bg-sidebar px-5 py-3">
                  <Button onClick={() => setRenewing(false)} size="sm" variant="ghost">
                    Cancel
                  </Button>
                  <Button
                    data-reader-renew-confirm=""
                    onClick={() => {
                      setRenewing(false)
                      void props.onSend('new')
                    }}
                    size="sm"
                  >
                    Send to new thread
                  </Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
    </div>
  )
}

export function SentBar(props: { to: ConversationId; cleared: boolean; onClose: () => void }) {
  return (
    <output
      class="flex shrink-0 items-center gap-2 border-t border-border/70 bg-sidebar px-3 py-2 font-mono text-[11.5px] md:px-4"
      data-reader-sent=""
    >
      <Show
        when={props.cleared}
        fallback={<CircleAlertIcon class="size-3.5 shrink-0 text-warning" />}
      >
        <CheckIcon class="size-3.5 shrink-0 text-success" />
      </Show>
      <span class="min-w-0">
        <span class="text-muted-foreground">Sent to </span>
        <Button
          aria-label={`Open conversation #${props.to}`}
          class="inline font-normal text-foreground/90 hover:underline"
          onClick={() => {
            switchConversation(props.to)
            showSurface('agent')
          }}
          size={null}
          variant={null}
        >
          #{props.to}
        </Button>
        <Show when={!props.cleared}>
          <span class="text-warning" data-reader-uncleared="" role="alert">
            , but its drafts could not be cleared
          </span>
        </Show>
      </span>
      <span class="flex-1" />
      <Button
        aria-label="Dismiss send result"
        class="shrink-0 text-muted-foreground/60 hover:text-foreground"
        onClick={() => props.onClose()}
        size={null}
        variant={null}
      >
        <XIcon class="size-3.5" />
      </Button>
    </output>
  )
}
