import type { ConversationId } from '@earendil-works/pi-durable'
import { createSignal, For, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { ROOT, useAction, errorMessage } from '@/sdk/solid'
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
    </nav>
  )
}

export function FolderEntries(props: {
  data: ReaderFolder
  current: string
  conversation?: ConversationId
  onOpen: (path: string) => void
}) {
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
            class="h-auto w-full justify-start whitespace-normal text-start font-normal aria-[current=page]:text-foreground"
            size="xs"
            variant="ghost"
            onClick={() => props.onOpen(file.path)}
          >
            {file.name}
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
