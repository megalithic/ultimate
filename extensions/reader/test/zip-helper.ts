export function entries(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const result: Record<string, string> = {}
  let at = 0
  while (view.getUint32(at, true) === 0x04034b50) {
    const size = view.getUint32(at + 18, true)
    const length = view.getUint16(at + 26, true)
    const extra = view.getUint16(at + 28, true)
    const start = at + 30 + length + extra
    result[new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + length))] =
      new TextDecoder().decode(bytes.subarray(start, start + size))
    at = start + size
  }
  return result
}
