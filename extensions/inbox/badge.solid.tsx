import type { JSX } from '@solidjs/web'
import { cn } from '@/sdk/solid'

const hues: Record<string, { ring: string; dot: string; fill: string }> = {
  question: {
    ring: 'border-sky-500/45 text-sky-700 dark:text-sky-300',
    dot: 'bg-sky-500',
    fill: 'bg-sky-500/15',
  },
  test: {
    ring: 'border-violet-500/45 text-violet-700 dark:text-violet-300',
    dot: 'bg-violet-500',
    fill: 'bg-violet-500/15',
  },
  action: {
    ring: 'border-orange-500/45 text-orange-700 dark:text-orange-300',
    dot: 'bg-orange-500',
    fill: 'bg-orange-500/15',
  },
  artifact: {
    ring: 'border-emerald-500/45 text-emerald-700 dark:text-emerald-300',
    dot: 'bg-emerald-500',
    fill: 'bg-emerald-500/15',
  },
  link: {
    ring: 'border-teal-500/45 text-teal-700 dark:text-teal-300',
    dot: 'bg-teal-500',
    fill: 'bg-teal-500/15',
  },
  dream: {
    ring: 'border-indigo-500/45 text-indigo-700 dark:text-indigo-300',
    dot: 'bg-indigo-500',
    fill: 'bg-indigo-500/15',
  },
}
const neutral = {
  ring: 'border-border text-muted-foreground',
  dot: 'bg-muted-foreground/70',
  fill: 'bg-accent',
}

export const hueOf = (kind: string) => hues[kind] ?? neutral

export const badgeClass =
  'inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 font-mono text-[10px] leading-4 whitespace-nowrap'

export function KindBadge(props: { kind: string; class?: string; children?: JSX.Element }) {
  return (
    <span class={cn(badgeClass, hueOf(props.kind).ring, props.class)} data-inbox-kind={props.kind}>
      <span aria-hidden="true" class={cn('size-1.5 rounded-full', hueOf(props.kind).dot)} />
      {props.kind}
      {props.children}
    </span>
  )
}
