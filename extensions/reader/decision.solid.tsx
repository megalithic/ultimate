import { createMemo, createSignal, For, Show } from 'solid-js'
import { Markdown } from '@/components/markdown/markdown.solid.tsx'
import { Button } from '@/components/ui/button.solid.tsx'
import { cn } from '@/sdk/solid'
import { decisionsOf, decisionText, place } from './blocks.ts'
import type { Block, Decision, DecisionOption } from './blocks.ts'
import { dropComment, putComment } from './comments.ts'
import type { Change, Drafts } from './comments.ts'

export function DecisionCard(props: {
  decision: Decision
  source: string
  lines: readonly string[]
  drafts: Drafts
  update: (change: Change) => boolean
}) {
  const id = () => `decision-${props.decision.line}`
  const mine = () =>
    props.drafts.comments.filter((draft) => {
      if (!draft.id.startsWith('decision-') || draft.anchor !== props.source) return false
      const at = place(draft, props.lines)
      return !at.changed && at.start === props.decision.line
    })
  const selected = () => mine().find((draft) => draft.id === id())?.text ?? mine()[0]?.text
  const [refused, setRefused] = createSignal(false)
  const dropping =
    (staticIds: string[]): Change =>
    (storage, prefix) =>
      staticIds.map((each) => dropComment(each)(storage, prefix)).every(Boolean)
  const pick = (option: DecisionOption) => {
    const put = putComment({
      id: id(),
      start: props.decision.line,
      end: props.decision.line,
      excerpt: props.source,
      anchor: props.source,
      text: decisionText(props.decision, option),
    })
    const drop = dropping(
      mine()
        .map((draft) => draft.id)
        .filter((each) => each !== id()),
    )
    setRefused(!props.update((storage, prefix) => put(storage, prefix) && drop(storage, prefix)))
  }
  return (
    <section class="my-3 rounded-lg border border-border/70 bg-background/40 p-3">
      <h3 class="mbs-0 mbe-2 text-sm font-medium">
        <Markdown
          class="[&_p]:m-0 [&_p]:inline"
          text={`${props.decision.number}\\. ${props.decision.topic}`}
        />
      </h3>
      <div class="grid gap-1.5">
        <For each={props.decision.options}>
          {(option) => (
            <Button
              aria-label={`Decision ${props.decision.number} line ${props.decision.line}: (${option.key}) ${option.text}`}
              data-reader-export-text=""
              aria-current={
                selected() === decisionText(props.decision, option) ? 'true' : undefined
              }
              class={cn(
                'h-auto justify-start whitespace-normal rounded-md border p-2.5 text-start text-sm font-normal',
                selected() === decisionText(props.decision, option)
                  ? 'border-brand/50 bg-brand/10'
                  : 'border-border/70 bg-background/40 hover:bg-muted/60',
              )}
              onClick={() => pick(option)}
              size={null}
              variant={null}
            >
              <span class="font-mono text-muted-foreground">({option.key})</span>
              <span class="min-w-0 flex-1">
                <Markdown class="[&_p]:m-0 [&_p]:inline" text={option.text} />
                <Show when={option.why}>
                  <span class="block text-xs text-muted-foreground">{option.why}</span>
                </Show>
              </span>
              <Show when={option.recommended}>
                <span class="rounded-full border border-brand/30 bg-brand/10 px-1.5 py-px font-mono text-[10px] text-brand">
                  recommended
                </span>
              </Show>
            </Button>
          )}
        </For>
      </div>
      <Show when={selected()}>
        <Button
          data-reader-ui=""
          aria-label={`Clear decision ${props.decision.number} line ${props.decision.line}`}
          onClick={() => setRefused(!props.update(dropping(mine().map((draft) => draft.id))))}
          size="xs"
          variant="ghost"
        >
          Clear
        </Button>
      </Show>
      <Show when={refused()}>
        <p class="text-xs text-error" role="alert">
          Not saved: this browser refused the change. Try again.
        </p>
      </Show>
    </section>
  )
}

export function DecisionBlock(props: {
  block: Block
  lines: readonly string[]
  drafts: Drafts
  update: (change: Change) => boolean
}) {
  const parts = createMemo(() => {
    const lines = props.block.source.split('\n')
    const runs: { source: string; decision?: Decision }[] = []
    let from = 0
    for (const decision of decisionsOf(props.block.source, props.block.start)) {
      const at = decision.line - props.block.start
      if (at > from) runs.push({ source: lines.slice(from, at).join('\n') })
      runs.push({ source: lines[at], decision })
      from = at + 1
    }
    if (from < lines.length) runs.push({ source: lines.slice(from).join('\n') })
    return runs
  })
  return (
    <For each={parts()}>
      {(part) => (
        <Show when={part.decision} fallback={<Markdown text={part.source} />}>
          {(decision) => (
            <DecisionCard
              decision={decision()}
              source={part.source}
              lines={props.lines}
              drafts={props.drafts}
              update={props.update}
            />
          )}
        </Show>
      )}
    </For>
  )
}
