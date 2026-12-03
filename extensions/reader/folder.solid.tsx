import type { ConversationId } from '@earendil-works/pi-durable'
import { createMemo, createSignal, For, onSettled, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { ROOT, useAction, errorMessage, formatAgo, useNow } from '@/sdk/solid'
import { sectionsOf } from './blocks.shared.ts'
import { openReader } from './link.solid.tsx'
import { FolderAction } from './refs.ts'
import type { ReaderFolder, ReadFile } from './refs.ts'

export function FolderSidebar(props: {
  file: ReadFile
  conversation?: ConversationId
  onOpen?: () => void
}) {
  const folder = useAction(
    FolderAction,
    {
      get path() {
        return props.file.absolute
      },
      get conversation() {
        return props.conversation
      },
    },
    { conversation: ROOT },
  )
  const open = (path: string) => {
    openReader({ path: `${props.file.root}/${path}` })
    props.onOpen?.()
  }
  return (
    <nav aria-label="Reader folder" class="space-y-3 p-4 text-[12px] text-muted-foreground">
      <Show when={folder.error()}>{(error) => <p>{errorMessage(error())}</p>}</Show>
      <Show when={folder.data()}>
        {(data) => (
          <FolderEntries
            data={data()}
            current={props.file.path}
            conversation={props.conversation}
            onOpen={open}
          />
        )}
      </Show>
      <SectionNav file={props.file} onOpen={props.onOpen} />
    </nav>
  )
}

function SectionNav(props: { file: ReadFile; onOpen?: () => void }) {
  const sections = createMemo(() => sectionsOf(props.file.text))
  const [active, setActive] = createSignal<number>()
  onSettled(() => {
    const scroller = document.querySelector('[data-reader-scroll]')
    const read = () => {
      const top = scroller?.getBoundingClientRect().top ?? 0
      let current = sections()[0]?.line
      for (const section of sections()) {
        const heading = scroller?.querySelector(`[data-start="${section.line}"]`)
        if (heading && heading.getBoundingClientRect().top <= top + 80) current = section.line
      }
      setActive(current)
    }
    scroller?.addEventListener('scroll', read, { passive: true })
    read()
    return () => scroller?.removeEventListener('scroll', read)
  })
  return (
    <Show when={sections().length}>
      <div class="sticky inset-bs-0 space-y-1 border-bs border-border/60 bg-background pbs-3">
        <p>On this page</p>
        <For each={sections()}>
          {(section) => (
            <Button
              aria-label={`Read section ${section.text} at line ${section.line}`}
              aria-current={active() === section.line ? 'location' : undefined}
              class="h-auto w-full justify-start whitespace-normal text-start font-normal aria-[current=location]:text-foreground"
              size="xs"
              variant="ghost"
              onClick={() => {
                openReader({ path: props.file.absolute, line: section.line })
                props.onOpen?.()
              }}
            >
              {section.text}
            </Button>
          )}
        </For>
      </div>
    </Show>
  )
}

export function FolderEntries(props: {
  data: ReaderFolder
  current: string
  conversation?: ConversationId
  onOpen: (path: string) => void
}) {
  const now = useNow(60_000)
  return (
    <div class="space-y-1">
      <p class="truncate font-mono">{props.data.folder || '/'}</p>
      <For each={props.data.folders}>
        {(folder) => (
          <Subfolder
            root={props.data.root}
            path={folder.path}
            name={folder.name}
            current={props.current}
            conversation={props.conversation}
            onOpen={props.onOpen}
          />
        )}
      </For>
      <For each={props.data.files}>
        {(file) => (
          <Button
            aria-label={`Read file ${file.path}`}
            aria-current={file.path === props.current ? 'page' : undefined}
            class="h-auto w-full min-w-0 flex-col items-stretch gap-0 py-1 text-start font-normal aria-[current=page]:text-foreground"
            size="xs"
            title={file.description ?? file.title ?? file.name}
            variant="ghost"
            onClick={() => props.onOpen(file.path)}
          >
            <span class="truncate">{file.title ?? file.name}</span>
            <span class="flex min-w-0 gap-1.5 font-mono text-[10.5px] text-muted-foreground/70">
              <Show when={file.title}>
                <span class="truncate">{file.name}</span>
              </Show>
              <span class="shrink-0">{formatAgo(file.mtime, now(), { ago: true })}</span>
            </span>
          </Button>
        )}
      </For>
      <Show when={props.data.truncated}>
        <p>Folder listing limited to 500 entries.</p>
      </Show>
    </div>
  )
}

function Subfolder(props: {
  root: string
  path: string
  name: string
  current: string
  conversation?: ConversationId
  onOpen: (path: string) => void
}) {
  const [open, setOpen] = createSignal(false)
  return (
    <>
      <Button
        aria-label={`Toggle folder ${props.path}`}
        aria-expanded={open() ? 'true' : 'false'}
        class="w-full justify-start font-normal"
        size="xs"
        variant="ghost"
        onClick={() => {
          setOpen(!open())
        }}
      >
        {open() ? '▾' : '▸'} {props.name}
      </Button>
      <Show when={open()}>
        <div class="ps-3">
          <Expanded {...props} />
        </div>
      </Show>
    </>
  )
}

function Expanded(props: {
  root: string
  path: string
  current: string
  conversation?: ConversationId
  onOpen: (path: string) => void
}) {
  const folder = useAction(
    FolderAction,
    {
      get dir() {
        return `${props.root}/${props.path}`
      },
      get conversation() {
        return props.conversation
      },
    },
    { conversation: ROOT },
  )
  return (
    <>
      <Show when={folder.error()}>{(error) => <p>{errorMessage(error())}</p>}</Show>
      <Show when={folder.data()}>{(data) => <FolderEntries {...props} data={data()} />}</Show>
    </>
  )
}
