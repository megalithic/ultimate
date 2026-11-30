// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { sanitizeSvg } from '../sanitize.web.ts'

it('keeps drawing markup and local references but removes executable and external content', () => {
  const svg = sanitizeSvg(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
    <style>text { fill: red } .unsafe { fill: url(https://example.com/a) }</style>
    <defs><marker id="marker"><path d="M0 0L1 1" /></marker></defs>
    <path d="M0 0L10 10" marker-end="url(#marker)" style="fill:url(https://example.com/x);stroke:url(#marker)" onclick="alert(1)" />
    <text>Safe label</text><use href="#marker"/><use href="https://example.com/a"/>
    <image href="https://example.com/image"/><a href="https://example.com"><text>Linked label</text></a>
    <script>alert(1)</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">unsafe</div></foreignObject>
  </svg>`)
  expect(svg.querySelector('image,a,script,foreignObject,[onload],[onclick]')).toBeNull()
  expect(svg.textContent).not.toContain('Linked label')
  expect(svg.outerHTML).not.toContain('https:')
  expect(svg.querySelector('style')?.textContent).toContain('fill: red')
  expect(svg.querySelector('path[d="M0 0L10 10"]')?.getAttribute('marker-end')).toBe('url(#marker)')
  expect(svg.querySelector('text')?.textContent).toBe('Safe label')
  expect(svg.querySelectorAll('use')).toHaveLength(1)
  expect(svg.querySelector('use')?.getAttribute('href')).toBe('#marker')
})
