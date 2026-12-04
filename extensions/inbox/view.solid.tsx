import { createContext, createMemo, useContext } from 'solid-js'
import type { Accessor } from 'solid-js'
import { useUiState } from '@/sdk/solid'
import {
  ALL,
  EXPANDED,
  FILTER,
  PINNED,
  SELECTED,
  STALE_AFTER_MS,
  STALE_ON_TOP,
  isPinned,
  kindCounts,
  layout,
  toRow,
} from './items.web.ts'
import type { Anchor, BlockId, Pin, Placed, Selection } from './items.web.ts'

export function useInboxView(placed: Accessor<readonly Placed[]>, now: Accessor<number>) {
  const [filter, setFilter] = useUiState<string>(FILTER, ALL)
  const [pins, setPins] = useUiState<Pin[]>(PINNED, [])
  const [staleOnTop, setStaleOnTop] = useUiState<boolean>(STALE_ON_TOP, true)
  const [expanded, setExpanded] = useUiState<string[]>(EXPANDED, [])
  const [selected] = useUiState<Selection>(SELECTED, null)
  const laid = createMemo(() =>
    layout(placed(), {
      filter: filter(),
      pins: pins(),
      staleOnTop: staleOnTop(),
      expanded: expanded(),
      selected: selected()?.key,
      now: now(),
    }),
  )
  const blocks = createMemo(() =>
    laid().blocks.map((block) => ({ ...block, rows: block.rows.map(toRow) })),
  )
  const kinds = createMemo(() => {
    const counts = kindCounts(placed())
    const active = filter()
    return active === ALL || counts.some(({ kind }) => kind === active)
      ? counts
      : [...counts, { kind: active, count: 0 }]
  })
  const stale = createMemo(() => placed().filter((entry) => now() - entry.at > STALE_AFTER_MS))
  const pinned = (entry: Anchor) => isPinned(pins(), entry)
  const togglePin = (entry: Anchor) =>
    setPins((current) => {
      const present = current.filter((pin) => isPinned(placed(), pin))
      return isPinned(present, entry)
        ? present.filter((pin) => pin.key !== entry.key)
        : [...present, { key: entry.key, at: entry.at }]
    })
  const toggleExpanded = (block: BlockId) =>
    setExpanded((current) =>
      current.includes(block) ? current.filter((id) => id !== block) : [...current, block],
    )
  return {
    visible: () => laid().visible,
    blocks,
    kinds,
    total: () => placed().length,
    oldest: () => Math.min(...placed().map((entry) => entry.at)),
    stale,
    filter: [filter, setFilter] as const,
    staleOnTop: [staleOnTop, setStaleOnTop] as const,
    pinned,
    togglePin,
    expanded,
    toggleExpanded,
  }
}

export type InboxView = ReturnType<typeof useInboxView>

export const ViewContext = createContext<InboxView | null>(null)
export const useView = () => useContext(ViewContext)
