// Brush patterns resolve on the spot. Sprite cels can also hold unscreened
// tones above TWILL until projection. 255 denotes untouched acetate.
export const K = 0,
  P = 1,
  LIGHT = 2,
  MID = 3,
  DARK = 4,
  HATCH = 5,
  TWILL = 6,
  CLEAR = 255

export class Surface {
  bits: Uint8Array
  width: number
  height: number

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.bits = new Uint8Array(width * height).fill(CLEAR)
  }

  rgba(out: Uint8Array | Uint8ClampedArray, stride = this.width, x = 0, y = 0) {
    for (let row = 0, i = 0; row < this.height; row++) {
      let j = ((y + row) * stride + x) * 4
      for (let col = 0; col < this.width; col++, i++, j += 4) {
        out[j] = out[j + 1] = out[j + 2] = this.bits[i] * 255
        out[j + 3] = 255
      }
    }
  }

  // Window menus can cross the edge of an undocked desk.
  overlayInto(out: Uint8Array, stride: number) {
    const pixels = new Uint32Array(out.buffer, out.byteOffset, out.byteLength / 4)
    for (let row = 0, i = 0; row < this.height; row++)
      for (let col = 0; col < this.width; col++, i++) {
        const bit = this.bits[i]
        if (bit !== CLEAR) pixels[row * stride + col] = bit ? 0xffffffff : 0xff000000
      }
  }

  // On a small screen the controls use twice the pixel pitch of the
  // perspective board. Keep their edges hard and their cutouts transparent.
  doubleInto(out: Uint8Array, stride: number, x = 0, y = 0) {
    const pixels = new Uint32Array(out.buffer, out.byteOffset, out.byteLength / 4)
    for (let row = 0, i = 0; row < this.height; row++) {
      let j = (row*2 + y)*stride + x
      for (let col = 0; col < this.width; col++, i++, j+=2) {
        const bit = this.bits[i]
        if (bit === CLEAR) continue
        pixels[j] = pixels[j+1] = pixels[j+stride] = pixels[j+stride+1] = bit ? 0xffffffff : 0xff000000
      }
    }
  }

  dot(x: number, y: number, color = K) {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    if (color > 1 && color <= TWILL) {
      const pattern = (x + (y & 2 ? 2 : 0)) & 3
      if (color === MID) color = (x + y) & 1
      if (color === LIGHT) color = y & 1 || pattern ? P : K
      if (color === DARK) color = y & 1 || pattern ? K : P
      if (color === HATCH) color = (x + y) % 4 === 0 ? P : K
      if (color === TWILL) {
        // 8 × 8, 11/16 black. Two diagonal cuts and a broken one between them.
        const line = (x + y) & 7
        color = line === 0 || line === 4 || (line === 2 && (x & 1)) ? P : K
      }
    }
    this.bits[y * this.width + x] = color
  }

  rect(x: number, y: number, w: number, h: number, c = K) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, c)
  }

  line(c: number, ...points: number[]) {
    for (let i = 2; i < points.length; i += 2) {
      const x = points[i - 2],
        y = points[i - 1]
      const dx = points[i] - x,
        dy = points[i + 1] - y
      const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))) || 1
      for (let j = 0; j <= n; j++) this.dot(x + (dx * j) / n, y + (dy * j) / n, c)
    }
  }

  oval(x: number, y: number, rx: number, ry: number, c: number, edge?: number) {
    for (let j = -ry; j <= ry; j++) {
      const dx = Math.round(rx * Math.sqrt(1 - (j / ry) ** 2))
      for (let i = -dx; i <= dx; i++) {
        const rim =
          edge !== undefined && (i / (rx + 0.2)) ** 2 + (j / (ry + 0.2)) ** 2 >= (1 - 0.85 / Math.min(rx, ry)) ** 2
        this.dot(x + i, y + j, rim ? edge : c)
      }
    }
  }

  poly(c: number, ...points: number[]) {
    const ys = points.filter((_, i) => i & 1)
    for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const cuts: number[] = []
      for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
        const a = points[i + 1],
          b = points[j + 1]
        if (a > y !== b > y) cuts.push(Math.round(points[i] + ((y - a) * (points[j] - points[i])) / (b - a)))
      }
      cuts.sort((a, b) => a - b)
      for (let i = 0; i < cuts.length; i += 2) for (let x = cuts[i]; x <= cuts[i + 1]; x++) this.dot(x, y, c)
    }
    this.line(c, ...points, points[0], points[1])
  }

  shape(c: number, ...points: number[]) {
    this.poly(c, ...points)
    this.line(K, ...points, points[0], points[1])
  }
}
