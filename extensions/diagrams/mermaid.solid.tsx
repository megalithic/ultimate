import { render } from 'lovely-mermaid'
import { createEffect, createMemo, createSignal, onSettled, Show } from 'solid-js'
import type { CodeBlockRenderer } from '@/sdk/solid'
import { sanitizeSvg } from './sanitize.ts'

function headingLabel(frame: Element) {
  for (let node: Element | null = frame; node; node = node.parentElement) {
    for (
      let previous = node.previousElementSibling;
      previous;
      previous = previous.previousElementSibling
    ) {
      const headings = previous.querySelectorAll('h1,h2,h3,h4,h5,h6')
      const heading = previous.matches('h1,h2,h3,h4,h5,h6')
        ? previous
        : headings[headings.length - 1]
      if (heading?.textContent?.trim()) return heading.textContent.trim()
    }
  }
  return 'Diagram'
}

const THEME = {
  '--pele-bg': 'var(--background)',
  '--pele-fg': 'var(--foreground)',
  '--pele-muted': 'var(--muted-foreground)',
  '--pele-line': 'var(--muted-foreground)',
  '--pele-surface': 'var(--card)',
  '--pele-surface-alt': 'var(--muted)',
  '--pele-border': 'var(--border)',
  '--pele-accent': 'var(--brand)',
  '--pele-font': 'var(--font-sans)',
  '--pele-font-mono': 'var(--font-mono)',
  '--pele-radius': 'var(--radius-md)',
}

async function chart(code: string, width: number) {
  const { renderAsync } = await import('pele/lazy')
  const layout = async (maxWidth: number) => {
    let fontSize = 16
    let result = await renderAsync(code, { maxWidth, fontSize, images: false, links: false })
    for (let attempt = 0; attempt < 2; attempt++) {
      const scale = Math.min(1, width / result.width)
      if (fontSize * scale >= 12) break
      fontSize = Math.ceil(12 / scale)
      result = await renderAsync(code, { maxWidth, fontSize, images: false, links: false })
    }
    return result
  }
  const [wide, narrow] = await Promise.all([layout(960), layout(280)])
  const result = width < 480 && narrow.width < wide.width ? narrow : wide
  const svg = sanitizeSvg(result.svg)
  svg.setAttribute('width', String(result.width))
  svg.setAttribute('height', String(result.height))
  svg.style.width = `${result.width}px`
  svg.style.minWidth = `${result.width}px`
  svg.style.maxWidth = 'none'
  return svg
}

export const Mermaid: CodeBlockRenderer = (props) => {
  let frame!: HTMLDivElement
  let drawing!: HTMLDivElement
  const [containerWidth, setWidth] = createSignal(960)
  const [ready, setReady] = createSignal(false)
  const art = createMemo(() => render(props.code))
  onSettled(() => {
    const measure = () => {
      const size = frame.getBoundingClientRect().width
      if (size > 0) setWidth(Math.round(size))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    return () => observer.disconnect()
  })
  createEffect(
    () => ({ code: props.code, incomplete: props.incomplete, width: containerWidth() }),
    ({ code, incomplete, width }) => {
      let active = true
      setReady(false)
      drawing.replaceChildren()
      if (!incomplete) {
        void chart(code, width).then(
          (svg) => {
            if (!active) return
            svg.setAttribute('role', 'img')
            svg.setAttribute('aria-label', headingLabel(frame))
            drawing.replaceChildren(svg)
            setReady(true)
          },
          () => {
            if (active) setReady(false)
          },
        )
      }
      return () => {
        active = false
      }
    },
  )
  return (
    <div ref={frame} class="w-full min-w-0 overflow-x-auto" style={THEME}>
      <div ref={drawing} hidden={!ready()} />
      <Show when={!ready()}>
        <Show when={!props.incomplete && art()} fallback={props.core}>
          {(diagram) => (
            <pre class="w-full overflow-x-auto rounded-md border bg-terminal p-3 font-mono text-xs leading-tight">
              {diagram().plain.join('\n')}
            </pre>
          )}
        </Show>
      </Show>
    </div>
  )
}
