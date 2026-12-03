import { defineExtension, ROOT_CONVERSATION_ID } from '@earendil-works/pi-durable'
import { BACKGROUND_CONTEXT as context, withAbortSignal } from '@earendil-works/chord/context'
import type { ExtensionHost } from '../../server/extensions.ts'
import { Messages, MessagesApi } from '../messages/api.ts'
import { implementAction } from '../../lib/actions.ts'
import { answerable } from '../../lib/message-state.shared.ts'
import { checkReply, replyText, structuredAnswers } from '../../lib/question-answers.ts'
import { AnswerAction, DismissAction } from './refs.ts'
import type { Reply } from '../../lib/question-answers.ts'

export { answerText } from '../../lib/question-answers.ts'

const NOT_OPEN = 'These questions are no longer open'

export const userActions = ['answer', 'dismiss']
export const actions = {
  answer: implementAction(AnswerAction, async (args, { host, signal, device, writer }) => {
    const data = args as Reply & { messageId: number; onlyOpen?: boolean }
    if (!data || !Number.isSafeInteger(data.messageId)) throw new Error('Invalid answers')
    if (data.onlyOpen !== undefined && typeof data.onlyOpen !== 'boolean')
      throw new Error('Invalid answers')
    checkReply(data)
    const reply = await host.harness().commit(async (tx) => {
      const log = await tx.doc(Messages, ROOT_CONVERSATION_ID)
      const message = log.messages.find((m) => m.id === data.messageId)
      if (!message || !answerable(message)) throw new Error(NOT_OPEN)
      const questions = message.questions ?? []
      const stillOpen = (answer: { question: string }) =>
        !(questions.findIndex((q) => q.text === answer.question) in (message.answered ?? {}))
      const answers = data.onlyOpen ? data.answers?.filter(stillOpen) : data.answers
      if (data.answers?.length && !answers?.length && !data.note?.trim())
        throw new Error('These questions are already answered')
      const sent = { ...data, ...(answers ? { answers } : {}) }
      const given = structuredAnswers(sent, questions)
      return { text: replyText(sent, questions), scope: given ? { given } : {} }
    }, context)
    return {
      id: await host
        .need(MessagesApi)
        .answer(
          data.messageId,
          reply.text,
          withAbortSignal(signal, context),
          writer && device,
          undefined,
          reply.scope,
        ),
    }
  }),
  dismiss: implementAction(DismissAction, async (args, { host, signal, device, writer }) => {
    const data = args as { messageId: number }
    if (!data || !Number.isSafeInteger(data.messageId)) throw new Error('Invalid message')
    return {
      id: await host
        .need(MessagesApi)
        .dismiss(data.messageId, withAbortSignal(signal, context), writer && device),
    }
  }),
}

export default function questionsExtension(host: ExtensionHost) {
  host.need(MessagesApi)
  return defineExtension({ name: 'questions' })
}
