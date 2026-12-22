import type { Square } from 'chessops/types'

export const W = 640,
  H = 432
export type Extent = {width: number; height: number}
export const classic = {width: W, height: H}
export const courtScale = (area: Extent) => Math.min(1, area.width / W, area.height / H)
const horizon = (area: Extent) => Math.round(124 * courtScale(area)) +
  Math.max(0, Math.min(25, Math.round((area.height-H)/6)))
const far = 450,
  near = 604
export const file = (s: Square) => s % 8
export const row = (s: Square) => 7 - (s >> 3)
export const orient = (s: Square, flip: boolean) => (flip ? 63 - s : s)

// The same vanishing point governs the board, the paving and moving feet.
// In board space (0,0) is the top left corner and (8,8) the bottom right.
export function project(u: number, v: number, area: Extent = classic) {
  const top = horizon(area), bottom = area.height - 6
  const t = v / 8
  const z = (t * far) / (near + t * (far - near))
  const width = (far + z * (near - far)) * courtScale(area)
  return { x: area.width / 2 + (u / 8 - 0.5) * width, y: top + z * (bottom - top), size: width / 8 }
}

export function center(s: Square, area: Extent = classic) {
  return project(file(s) + 0.5, row(s) + 0.5, area)
}

export function hit(x: number, y: number, area: Extent = classic): Square | undefined {
  const top = horizon(area), bottom = area.height - 6
  const z = (y - top) / (bottom - top)
  if (z < 0 || z >= 1) return
  const width = (far + z * (near - far)) * courtScale(area)
  const u = Math.floor(4 + ((x - area.width / 2) * 8) / width)
  if (u >= 0 && u < 8) return (7 - Math.floor((8 * near * courtScale(area) * z) / width)) * 8 + u
}

export const cell = 48
export const framedWidth = cell * 8 + 34

// Keep the grid on even pixels and reserve the title and coordinates.
// Painting and input must agree after the paired boards change orientation.
export function flatCell(width: number, height: number) {
  return Math.min(76, 2 * Math.floor(Math.min(width - 34, height - 48) / 16))
}

export function flatCenter(s: Square, width = W, height = H) {
  const step = flatCell(width, height)
  return { x: width / 2 + step * (file(s) - 3.5), y: height / 2 + 11 + step * (row(s) - 3.5) }
}

export function flatHit(x: number, y: number, width = W, height = H): Square | undefined {
  const step = flatCell(width, height)
  const u = Math.floor(4 + (x - width / 2) / step)
  const v = Math.floor(4 + (y - height / 2 - 11) / step)
  if (u >= 0 && u < 8 && v >= 0 && v < 8) return (7 - v) * 8 + u
}
