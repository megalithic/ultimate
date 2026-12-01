import { createSignal, Show } from 'solid-js'
import { Button } from '@/components/ui/button.solid.tsx'
import { Form } from '@/components/ui/form.solid.tsx'
import { Textarea } from '@/components/ui/input.solid.tsx'
import { api, errorMessage, ROOT, useDocOf, useUiState, writerNow, writingAs } from '@/sdk/solid'
import type { InboxItem } from '../inbox/ui.solid.tsx'
import { ItemAction, SideChatSessionDoc } from './refs.ts'
import { PARKED } from './question.solid.tsx'
import { setSideChatOpen } from './dock.solid.tsx'

export function AskAboutItem(props: InboxItem) {
  const sessions = useDocOf(() => ROOT, SideChatSessionDoc)
  const open = () => sessions()?.items?.[props.key]?.id
  const [text, setText] = createSignal('')
  const [failure, setFailure] = createSignal<string>()
  const [, setParked] = useUiState<number | null>(PARKED, null)
  const ask = async () => {
    if (props.conversation === undefined || !text().trim()) return
    const who = writerNow()
    try {
      await api.action(
        ItemAction,
        {
          item: {
            key: props.key,
            title: props.title,
            conversation: props.conversation,
            text: props.text,
          },
          text: text(),
        },
        { who },
      )
      writingAs(who, () => {
        setText('')
        setParked(null)
        setSideChatOpen(false)
      })
    } catch (error) {
      setFailure(errorMessage(error))
    }
  }
  return (
    <div class="mbs-5 flex flex-col gap-2" data-ask-about-item={props.key}>
      <Show
        when={open()}
        fallback={
          <Form>
            <Textarea
              aria-label={`Ask about Inbox item ${props.key}`}
              placeholder={`Ask #${props.conversation} about this…`}
              value={text()}
              onValueChange={setText}
              submitShortcut="enter"
              rows={1}
            />
            <Button
              aria-label={`Ask in a side chat about ${props.key}`}
              disabled={!text().trim()}
              onClick={ask}
              type="submit"
              size="sm"
              variant="ghost"
            >
              Ask in a side chat
            </Button>
          </Form>
        }
      >
        {(id) => (
          <Button
            aria-label={`Back to item side chat #${id()}`}
            onClick={() => {
              setParked(null)
              setSideChatOpen(false)
            }}
            size="sm"
            variant="ghost"
          >
            Back to the side chat
          </Button>
        )}
      </Show>
      <Show when={failure()}>{(error) => <p role="alert">{error()}</p>}</Show>
    </div>
  )
}
