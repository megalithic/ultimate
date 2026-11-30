import type { ConversationId } from '@earendil-works/pi-durable'
import { ChevronDownIcon } from '@lucide/solid'
import { buttonVariants } from '@/components/ui/button.solid.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu.solid.tsx'
import { api, errorMessage, notify } from '@/sdk/solid'
import { BundleAction } from './refs.ts'
import { download, exportFooter, exportHtml, pageCss } from './export.web.ts'
import type { ReadFile } from './refs.ts'
import './export.css'

export function ExportMenu(props: { file: ReadFile; conversation?: ConversationId }) {
  const run = async (format: string) => {
    try {
      const file = props.file
      const name = file.path.split('/').at(-1)!
      if (format === 'pdf') {
        window.print()
      } else if (format === 'html') {
        const column = document.querySelector('[data-reader-column]')
        if (!column) throw new Error('No reading column to export')
        const html = await exportHtml(column, exportFooter(file.path), pageCss(document))
        download(`${name}.html`, new Blob([html], { type: 'text/html' }))
      } else {
        const result = await api.action(BundleAction, {
          path: file.absolute,
          conversation: props.conversation,
        })
        download(
          result.name,
          new Blob([Uint8Array.from(atob(result.data), (char) => char.charCodeAt(0))], {
            type: 'application/zip',
          }),
        )
        if (result.skipped.length)
          notify({ message: `Skipped images: ${result.skipped.join(', ')}`, level: 'warning' })
      }
    } catch (error) {
      notify({ message: `Export failed: ${errorMessage(error)}`, level: 'error' })
    }
  }
  return (
    <DropdownMenu onAction={run}>
      <DropdownMenuTrigger
        aria-label="Export reader file"
        class={buttonVariants({ size: 'xs', variant: 'ghost' })}
      >
        Export <ChevronDownIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuItem value="html" aria-label="Export reader as HTML">
          HTML
        </DropdownMenuItem>
        <DropdownMenuItem value="pdf" aria-label="Export reader as PDF">
          PDF
        </DropdownMenuItem>
        <DropdownMenuItem value="bundle" aria-label="Export reader Markdown bundle">
          Markdown bundle
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
