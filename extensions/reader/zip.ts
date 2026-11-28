const encoder = new TextEncoder()
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n >>> 0
})

export function zip(files: readonly { name: string; data: Uint8Array }[], date = new Date()) {
  const entries = files.map((file) => ({ ...file, name: encoder.encode(file.name) }))
  const size = entries.reduce((sum, file) => sum + 76 + file.name.length * 2 + file.data.length, 22)
  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  let at = 0
  const word = (value: number) => {
    view.setUint16(at, value, true)
    at += 2
  }
  const long = (value: number) => {
    view.setUint32(at, value, true)
    at += 4
  }
  const put = (data: Uint8Array) => {
    bytes.set(data, at)
    at += data.length
  }
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day =
    ((Math.max(1980, date.getFullYear()) - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate()
  const records = entries.map((file) => {
    let crc = 0xffffffff
    for (const byte of file.data) crc = (crc >>> 8) ^ table[(crc ^ byte) & 255]
    return { ...file, crc: (crc ^ 0xffffffff) >>> 0, offset: 0 }
  })
  const common = (file: (typeof records)[number]) => {
    word(20)
    word(0x800)
    word(0)
    word(time)
    word(day)
    long(file.crc)
    long(file.data.length)
    long(file.data.length)
    word(file.name.length)
    word(0)
  }
  for (const file of records) {
    file.offset = at
    long(0x04034b50)
    common(file)
    put(file.name)
    put(file.data)
  }
  const central = at
  for (const file of records) {
    long(0x02014b50)
    word(20)
    common(file)
    word(0)
    word(0)
    word(0)
    long(0)
    long(file.offset)
    put(file.name)
  }
  const length = at - central
  long(0x06054b50)
  word(0)
  word(0)
  word(records.length)
  word(records.length)
  long(length)
  long(central)
  word(0)
  return bytes
}
