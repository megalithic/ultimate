import { expect, it } from 'vitest'
import { zip } from '../zip.ts'
import { entries } from './zip-helper.ts'

it('stores UTF-8 names and contents in a zip', () => {
  const files = [
    { name: 'notes.md', data: new TextEncoder().encode('# Notes') },
    { name: 'images/café.png', data: new TextEncoder().encode('pixels') },
  ]
  expect(entries(zip(files))).toEqual({ 'notes.md': '# Notes', 'images/café.png': 'pixels' })
})
