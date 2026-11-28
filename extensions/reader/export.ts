export const exportFooter = (path: string, date = new Date()) =>
  `Exported from ${path} at ${date.toLocaleString()}`

export async function exportHtml(column: Element, footer: string, css = '') {
  const doc = column.ownerDocument.implementation.createHTMLDocument('Reader export')
  const meta = doc.createElement('meta')
  meta.httpEquiv = 'Content-Security-Policy'
  meta.content = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:"
  doc.head.prepend(meta)
  const charset = doc.createElement('meta')
  charset.setAttribute('charset', 'utf-8')
  doc.head.prepend(charset)
  const style = doc.createElement('style')
  style.textContent = css
  doc.head.append(style)
  doc.documentElement.className = column.ownerDocument.documentElement.className
  const clone = column.cloneNode(true) as HTMLElement
  const computed = column.ownerDocument.defaultView?.getComputedStyle(column)
  if (computed) {
    for (const name of computed) {
      if (
        name.startsWith('--') ||
        ['color', 'background-color', 'font-family', 'font-size', 'line-height'].includes(name)
      )
        clone.style.setProperty(name, computed.getPropertyValue(name))
    }
  }
  clone.querySelectorAll('[data-reader-export-text]').forEach((control) => {
    const text = doc.createElement('div')
    text.className = control.className
    text.append(...control.childNodes)
    control.replaceWith(text)
  })
  clone
    .querySelectorAll(
      '[data-reader-ui], [data-reader-comment], [data-reader-print], script, iframe, object, embed, link, meta, base, form, input, textarea, select',
    )
    .forEach((node) => node.remove())
  clone.querySelectorAll('button').forEach((button) => {
    const text = doc.createElement('span')
    text.append(...button.childNodes)
    button.replaceWith(text)
  })
  const provenance = clone.querySelector('[data-reader-provenance]')
  if (provenance) clone.prepend(provenance)
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    for (const attribute of Array.from(element.attributes)) {
      if (
        /^on/i.test(attribute.name) ||
        attribute.name === 'srcdoc' ||
        (/^(?:href|xlink:href)$/i.test(attribute.name) &&
          URL.parse(attribute.value, 'https://export.invalid')?.protocol === 'javascript:')
      )
        element.removeAttribute(attribute.name)
    }
  }
  await Promise.all(
    [...clone.querySelectorAll('img')].map(async (image) => {
      const response = await fetch(image.src)
      if (!response.ok) throw new Error('Could not export image')
      const blob = await response.blob()
      image.src = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.addEventListener('load', () => resolve(reader.result as string), { once: true })
        reader.addEventListener('error', () => reject(reader.error), { once: true })
        reader.readAsDataURL(blob)
      })
      image.removeAttribute('srcset')
    }),
  )
  doc.body.append(clone)
  const end = doc.createElement('footer')
  end.textContent = footer
  doc.body.append(end)
  return '<!doctype html>\n' + doc.documentElement.outerHTML
}

export function pageCss(doc: Document) {
  return [...doc.styleSheets]
    .filter((sheet) => !sheet.href || new URL(sheet.href).origin === doc.location.origin)
    .flatMap((sheet) => [...sheet.cssRules])
    .filter((rule) => !(rule instanceof CSSFontFaceRule))
    .map((rule) => rule.cssText)
    .join('\n')
}

export function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}
