import { createSignal, onCleanup, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { composerDraft, writerNow, writingAs } from '@/sdk/solid'

export function createDraftGuard(key: () => number | string | undefined) {
  const [pending, setPending] = createSignal<{
    settle: (choice: 'keep' | 'include' | 'without') => void
  }>()
  let cancel: (() => void) | undefined
  onCleanup(() => cancel?.())
  const guard = (go: (draft?: string) => Promise<unknown>) => {
    const at = key()
    const text = at === undefined ? undefined : composerDraft(at)?.text
    if (!text?.trim()) return go()
    cancel?.()
    return new Promise<unknown>((resolve, reject) => {
      cancel = () => reject(new Error('Nothing was sent: your draft is still there'))
      setPending({
        settle: (choice) => {
          setPending(undefined)
          const stop = cancel
          cancel = undefined
          if (choice === 'keep') return stop?.()
          if (choice === 'include' && (key() !== at || composerDraft(at!)?.text !== text)) {
            reject(new Error('Nothing was sent: your draft changed; review it and try again'))
            return
          }
          const who = writerNow()
          Promise.resolve(writingAs(who, () => go(choice === 'include' ? text : undefined))).then(
            resolve,
            reject,
          )
        },
      })
    })
  }
  return { pending, guard }
}

export function DraftGuardRow(props: { guard: ReturnType<typeof createDraftGuard>; name: string }) {
  return (
    <Show when={props.guard.pending()}>
      {(pending) => (
        <div class="flex flex-wrap items-center gap-2 px-3 py-2" data-draft-guard role="alert">
          <span class="font-mono text-[11px] text-muted-foreground">
            Unsent draft · include it in the summary?
          </span>
          <Button
            aria-label={`Keep editing ${props.name}`}
            onClick={() => pending().settle('keep')}
            size="sm"
            variant="ghost"
          >
            Keep editing
          </Button>
          <Button
            aria-label={`Include draft ${props.name}`}
            onClick={() => pending().settle('include')}
            size="sm"
            variant="outline"
          >
            Include draft
          </Button>
          <Button
            aria-label={`Leave draft out ${props.name}`}
            onClick={() => pending().settle('without')}
            size="sm"
            variant="ghost"
          >
            Leave it out
          </Button>
        </div>
      )}
    </Show>
  )
}
