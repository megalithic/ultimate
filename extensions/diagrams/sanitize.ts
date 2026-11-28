const elements = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'tspan',
  'defs',
  'marker',
  'clipPath',
  'linearGradient',
  'radialGradient',
  'stop',
  'title',
  'desc',
  'style',
  'use',
])
const attributes = new Set([
  'class',
  'id',
  'style',
  'transform',
  'viewBox',
  'xmlns',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'dx',
  'dy',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-miterlimit',
  'opacity',
  'color',
  'visibility',
  'display',
  'overflow',
  'marker-start',
  'marker-mid',
  'marker-end',
  'markerWidth',
  'markerHeight',
  'markerUnits',
  'refX',
  'refY',
  'orient',
  'clip-path',
  'clip-rule',
  'clipPathUnits',
  'gradientUnits',
  'gradientTransform',
  'offset',
  'stop-color',
  'stop-opacity',
  'text-anchor',
  'dominant-baseline',
  'alignment-baseline',
  'textLength',
  'lengthAdjust',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'letter-spacing',
  'word-spacing',
  'text-decoration',
  'preserveAspectRatio',
  'vector-effect',
  'role',
])

function safeCss(value: string) {
  if (/[\\@]|\/\*/.test(value)) return ''
  return value.replace(/url\s*\(([^)]*)\)/gi, (reference, target: string) =>
    /^['"]?#[\w:.-]+['"]?$/.test(target.trim()) ? reference : 'none',
  )
}

export function sanitizeSvg(source: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = doc.documentElement
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw new Error('Invalid diagram SVG')
  for (const element of [root, ...root.querySelectorAll('*')]) {
    if (!elements.has(element.localName) || element.namespaceURI !== 'http://www.w3.org/2000/svg') {
      element.remove()
      continue
    }
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name
      if (name === 'href' || name === 'xlink:href') {
        if (element.localName !== 'use' || !/^#[\w:.-]+$/.test(attribute.value))
          element.removeAttribute(name)
      } else if (!attributes.has(name) && !/^aria-[a-z-]+$/.test(name)) {
        element.removeAttribute(name)
      } else {
        element.setAttribute(name, safeCss(attribute.value))
      }
    }
    if (element.localName === 'style') element.textContent = safeCss(element.textContent ?? '')
    if (
      element.localName === 'use' &&
      !element.hasAttribute('href') &&
      !element.hasAttribute('xlink:href')
    )
      element.remove()
  }
  return root as unknown as SVGSVGElement
}
