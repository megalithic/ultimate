import { createEffect, createMemo } from 'solid-js'
import type { Accessor } from 'solid-js'
import { useUiState, writingAs } from '@/sdk/solid'
import { SELECTED, selectionAfterChange, shown } from './items.web.ts'
import type { Anchor, Selection } from './items.web.ts'

export function useSelection<T extends Anchor>(entries: Accessor<readonly T[]>) {
  const [selected, setSelected] = useUiState<Selection>(SELECTED, null)
  createEffect(
    () => selectionAfterChange(entries(), selected()),
    (next) => {
      if (next) writingAs('app', () => setSelected(next))
    },
  )
  const item = createMemo(() => shown(entries(), selected()))
  return { item, selected, setSelected }
}
