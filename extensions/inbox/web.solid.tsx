import { InboxIcon } from '@lucide/solid'
import { defineWebExtension, perViewerUiState, provide } from '@/sdk/solid'
import { UnderUltimate } from '../sidebar/ui.solid.tsx'
import { CardLink } from './card-link.solid.tsx'
import { EXPANDED, FILTER, SELECTED, STALE_ON_TOP, SURFACE } from './items.web.ts'
import { AppBadge, Inbox, InboxSidebar, WaitingBadge, WaitingLink } from './surface.solid.tsx'

perViewerUiState(SELECTED, FILTER, EXPANDED, STALE_ON_TOP)

export default defineWebExtension({
  slots: { overlay: [WaitingLink, AppBadge] },
  link: CardLink,
  surfaces: [
    {
      id: SURFACE,
      title: 'Inbox',
      icon: InboxIcon,
      description: 'Everything that waits on you, newest first, answered in place',
      order: 10,
      component: Inbox,
      badge: WaitingBadge,
    },
  ],
  commands: [
    {
      id: 'inbox.open',
      title: 'Open Inbox',
      run: (context) => context.showSurface(SURFACE),
    },
  ],
  provides: [provide(UnderUltimate, InboxSidebar)],
})
