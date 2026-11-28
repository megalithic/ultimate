import { expect, it, vi } from 'vitest'
import { flush } from 'solid-js'
import * as pele from 'pele/lazy'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { Mermaid } from '../../mermaid.solid.tsx'

vi.mock('pele/lazy', { spy: true })

it('draws a flowchart as a named SVG', async () => {
  const view = renderSolid(() => (
    <article>
      <h2>Release steps</h2>
      <Mermaid
        code={'flowchart TD\nA[Build] --> B[Ship]'}
        language="mermaid"
        incomplete={false}
        core={<pre>source</pre>}
      />
    </article>
  ))
  await vi.waitFor(() =>
    expect(view.querySelector('svg[role="img"]')?.getAttribute('aria-label')).toBe('Release steps'),
  )
  expect(view.querySelector('svg')?.textContent).toContain('Build')
})

it('keeps lovely-mermaid text when Pele cannot draw a diagram', async () => {
  const rendering = vi.spyOn(pele, 'renderAsync')
  const view = renderSolid(() => (
    <Mermaid
      code={'flowchart TD\nA -->'}
      language="mermaid"
      incomplete={false}
      core={<pre>source</pre>}
    />
  ))
  await vi.waitFor(() => expect(rendering).toHaveBeenCalled())
  await Promise.allSettled(rendering.mock.results.map((result) => result.value))
  flush()
  expect(view.querySelector('svg')).toBeNull()
  expect(view.querySelector('pre')?.textContent).toContain('│ A │')
  rendering.mockRestore()
})
