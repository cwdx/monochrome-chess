// GIF89a with two inks, one global palette and no loop extension. The
// player's choice to watch a finish once must not start an endless replay.
import type { Surface } from './ink.ts'

export function engraving(width: number, height: number) {
  const bytes = Array.from(new TextEncoder().encode('GIF89a'))
  const word = (n: number) => bytes.push(n & 255, n >> 8)
  word(width)
  word(height)
  bytes.push(128, 0, 0) // Global table with two colours, black background
  bytes.push(0, 0, 0, 255, 255, 255)
  const next = new Uint16Array(8192)
  const previous = new Uint8Array(width * height).fill(255)

  function frame(surface: Surface, delay: number) {
    // Only the rectangle enclosing changed pixels needs another copy.
    let left = width,
      right = 0,
      top = height,
      bottom = 0
    for (let y = 0, i = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++) {
        if (previous[i] === surface.bits[i]) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
    }
    if (top === height) top = left = 0
    previous.set(surface.bits)
    bytes.push(33, 249, 4, 4)
    word(delay)
    bytes.push(0, 0, 44)
    word(left)
    word(top)
    word(right - left + 1)
    word(bottom - top + 1)
    bytes.push(0, 2)
    // LZW prefixes are at most 12 bits. A black or white suffix adds
    // exactly one bit, so the complete dictionary fits in a small table.
    let block = bytes.length
    bytes.push(0)
    let pack = 0,
      bits = 0,
      size = 3,
      code = 6
    const put = (value: number) => {
      pack |= value << bits
      bits += size
      while (bits >= 8) {
        if (bytes[block] === 255) {
          block = bytes.length
          bytes.push(0)
        }
        bytes[block]++
        bytes.push(pack & 255)
        pack >>= 8
        bits -= 8
      }
      if (code === 1 << size && size < 12) size++
    }
    const clear = () => {
      put(4)
      size = 3
      code = 6
      next.fill(0)
    }
    clear()
    let prefix = -1
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const pixel = previous[y * width + x] ? 1 : 0
        const key = (prefix << 1) | pixel
        if (prefix < 0) prefix = pixel
        else if (next[key]) prefix = next[key]
        else {
          put(prefix)
          if (code < 4096) next[key] = code++
          else clear()
          prefix = pixel
        }
      }
    }
    put(prefix)
    put(5)
    if (bits) {
      size = 8 - bits
      put(0)
    }
    bytes.push(0)
  }
  function finish() {
    bytes.push(59)
    return Uint8Array.from(bytes)
  }
  return { frame, finish }
}
