type Status = {
  reply: boolean
  state: string
  to: number | 'user' | 'remote'
  closed?: { replacedBy: number } | { concluded: true }
}

export const isOpen = (message: Status) =>
  message.reply && (message.state === 'sent' || message.state === 'delivered')

export const isOwed = (message: Status) => message.reply && message.state === 'delivered'

export const openQuestion = (message: Status) => message.to === 'user' && isOwed(message)

export const replacedBy = (message: Status) =>
  message.state === 'dismissed' && message.closed && 'replacedBy' in message.closed
    ? message.closed.replacedBy
    : undefined

export const answerable = (message: Status) =>
  openQuestion(message) || (message.to === 'user' && replacedBy(message) !== undefined)

export const closedWord = (message: Status) =>
  message.state !== 'dismissed' || message.closed === undefined
    ? undefined
    : 'concluded' in message.closed
      ? 'closed'
      : 'replaced'
