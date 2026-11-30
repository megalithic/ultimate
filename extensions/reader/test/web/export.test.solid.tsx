import { expect, it } from 'vitest'
import { createAgent } from '@ui-sdk/solid/agent'
import { settle } from '@ui-sdk/core/testing'
import { expectDistinctAgentNames } from '../../../../test/web/agent-names.ts'
import { renderSolid } from '../../../../test/web/solid-dom-setup.ts'
import { ExportMenu } from '../../export.solid.tsx'
import { exportHtml } from '../../export.web.ts'

it('names each export menu item distinctly', async () => {
  const view = renderSolid(() => (
    <ExportMenu
      file={{
        path: 'notes.md',
        absolute: '/project/notes.md',
        root: '/project',
        text: '# Notes',
        mtime: 0,
      }}
    />
  ))
  view.querySelector<HTMLButtonElement>('[aria-label="Export reader file"]')!.click()
  await settle()
  await expectDistinctAgentNames(createAgent())
  expect(
    [...view.querySelectorAll('[role="menuitem"]')].map((item) => item.getAttribute('aria-label')),
  ).toEqual(['Export reader as HTML', 'Export reader as PDF', 'Export reader Markdown bundle'])
})

it('exports a self-contained reading column without executable markup or app controls', async () => {
  const column = document.createElement('article')
  column.innerHTML =
    '<h1 onclick="alert(1)">Notes</h1><script>alert(1)</script><p data-reader-provenance>source notes</p><img src="data:image/png;base64,aGVsbG8=" onerror="alert(1)"><a href="javascript:alert(1)">unsafe</a><div data-reader-ui>draft</div><svg><path d="M0 0" /></svg>'
  const html = await exportHtml(column, 'Exported from notes.md at noon', 'h1 { color: black; }')
  expect(html).not.toMatch(/<script|onclick|onerror|javascript:|draft/)
  expect(html).toContain('data:image/png;base64,')
  expect(html).toContain('Content-Security-Policy')
  expect(html).toContain("default-src 'none'")
  expect(html).toContain('Exported from notes.md at noon')
  expect(html).toContain('<svg>')
})
