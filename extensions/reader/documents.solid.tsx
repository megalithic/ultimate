import type { ConversationId } from '@earendil-works/pi-durable'
import { MessageSquareIcon } from '@lucide/solid'
import { createMemo, createSignal, For, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import {
  api,
  errorMessage,
  events,
  formatAgo,
  keepLast,
  ROOT,
  showSurface,
  switchConversation,
  useAction,
  useAllProvided,
  useDocOf,
  useNow,
} from '@/sdk/solid'
import { openReader } from './link.solid.tsx'
import { documentPaths, listDocuments, omitted, ReaderDocuments } from './points.web.ts'
import type { ListedDocument } from './points.web.ts'
import { GrantAction, SummariesAction, ThreadsDoc } from './refs.ts'

export function Documents() {
  const offered = useAllProvided(ReaderDocuments, () => null)
  const threads = useDocOf(() => ROOT, ThreadsDoc)
  const wanted = createMemo(() => documentPaths(offered().flat(), threads()?.threads ?? {}))
  const summaries = useAction(
    SummariesAction,
    {
      get paths() {
        return wanted().paths
      },
    },
    { conversation: ROOT, onError: keepLast },
  )
  const listed = createMemo(() =>
    listDocuments(offered().flat(), threads()?.threads ?? {}, summaries.data()?.files),
  )
  return (
    <Show when={listed().length}>
      <section
        aria-label="Reader documents"
        class="mbe-6 w-full max-w-[44rem] font-sans text-start"
      >
        <p class="mbe-2 font-mono text-[11px] text-muted-foreground/80">Documents</p>
        <ul class="divide-y divide-border/60 rounded-lg border border-border/60">
          <For each={listed()} keyed={(document) => document.key}>
            {(document) => <DocumentRow document={document()} />}
          </For>
        </ul>
        <Show when={omitted(wanted().rest, listed())}>
          {(more) => (
            <p class="mbs-2 font-mono text-[11px] text-muted-foreground/70">
              {more()} older documents not shown
            </p>
          )}
        </Show>
      </section>
    </Show>
  )
}

function DocumentRow(props: { document: ListedDocument }) {
  const now = useNow(60_000)
  const [failed, setFailed] = createSignal('')
  const open = async () => {
    setFailed('')
    try {
      const readable = props.document.absolute
      openReader({
        path: readable ?? (await api.action(GrantAction, { path: props.document.path })).absolute,
      })
    } catch (error) {
      setFailed(errorMessage(error))
    }
  }
  const reveal = (conversation: ConversationId) => {
    showSurface('agent')
    switchConversation(conversation)
    if (props.document.call)
      events.emit('messages:open', { conversation, call: props.document.call })
  }
  return (
    <li class="flex min-w-0 items-start gap-2 px-3 py-2">
      <Button
        aria-label={`Read document ${props.document.path}`}
        class="h-auto min-w-0 flex-1 flex-col items-stretch gap-0.5 p-0 text-start font-normal hover:bg-transparent"
        onClick={() => void open()}
        size={null}
        title={props.document.description ?? props.document.title}
        variant={null}
      >
        <span class="truncate text-[13px] text-foreground">{props.document.title}</span>
        <Show when={props.document.description}>
          <span class="truncate text-[12px] text-muted-foreground">
            {props.document.description}
          </span>
        </Show>
        <span class="truncate font-mono text-[10.5px] text-muted-foreground/70">
          {props.document.path}
          <Show when={props.document.mtime ?? props.document.at}>
            {(at) =>
              ` · ${props.document.mtime ? 'edited' : 'offered'} ${formatAgo(at(), now(), { ago: true })}`
            }
          </Show>
        </span>
        <Show when={failed()}>
          <span class="text-[11.5px] text-error">{failed()}</span>
        </Show>
      </Button>
      <Show when={props.document.conversation}>
        {(conversation) => (
          <Button
            aria-label={`Show where ${props.document.path} came from in #${conversation()}`}
            class="shrink-0 font-mono"
            onClick={() => reveal(conversation())}
            size="xs"
            title={props.document.call ? 'Show the message that made it' : 'Show its conversation'}
            variant="ghost"
          >
            <MessageSquareIcon />#{conversation()}
          </Button>
        )}
      </Show>
      <Show when={props.document.thread}>
        {(thread) => (
          <Button
            aria-label={`Show the reading thread #${thread()} of ${props.document.path}`}
            class="shrink-0 font-mono"
            onClick={() => {
              showSurface('agent')
              switchConversation(thread())
            }}
            size="xs"
            title="Show its reading thread"
            variant="ghost"
          >
            thread #{thread()}
          </Button>
        )}
      </Show>
    </li>
  )
}
