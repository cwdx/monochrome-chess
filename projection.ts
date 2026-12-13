import type { Square } from 'chessops/types'

export const W = 640,
  H = 432
const top = 112,
  bottom = 417,
  far = 428,
  near = 596
export const file = (s: Square) => s % 8
export const row = (s: Square) => 7 - (s >> 3)
export const orient = (s: Square, flip: boolean) => (flip ? 63 - s : s)

// The same vanishing point governs the board, the paving and moving feet.
// In board space (0,0) is the top left corner and (8,8) the bottom right.
export function project(u: number, v: number) {
  const t = v / 8
  const z = (t * far) / (near + t * (far - near))
  const width = far + z * (near - far)
  return { x: W / 2 + (u / 8 - 0.5) * width, y: top + z * (bottom - top), size: width / 8 }
}

export function center(s: Square) {
  return project(file(s) + 0.5, row(s) + 0.5)
}

export function hit(x: number, y: number): Square | undefined {
  const z = (y - top) / (bottom - top)
  if (z < 0 || z >= 1) return
  const width = far + z * (near - far)
  const u = Math.floor(4 + ((x - W / 2) * 8) / width)
  if (u >= 0 && u < 8) return (7 - Math.floor((8 * near * z) / width)) * 8 + u
}

export const cell = 48
export const framedWidth = cell * 8 + 34
const left = (W - cell * 8) / 2
const upper = 35

export function flatCenter(s: Square) {
  return { x: left + cell * (file(s) + 0.5), y: upper + cell * (row(s) + 0.5) }
}

export function flatHit(x: number, y: number): Square | undefined {
  const u = Math.floor((x - left) / cell)
  const v = Math.floor((y - upper) / cell)
  if (u >= 0 && u < 8 && v >= 0 && v < 8) return (7 - v) * 8 + u
}
