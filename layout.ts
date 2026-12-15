import { H, W, framedWidth, type Extent } from './projection.ts'

export type Region = Extent & { x: number; y: number }
export type Layout = Extent & { board: Extent; scale: 1 | 2; desk?: Region; record?: Region }
export const minDeskHeight = 160
export const maxExtent = 2048
const even = (n: number) => 2 * Math.round(n / 2)

// Kitty places images in whole rows. Fit both dimensions to the same
// scale so Ghostty never has to resample the one-bit backing store.
export const rowHeight = 16
export function arrange(view: Extent, flat: boolean, open: boolean): Layout {
  const aspect = view.width / Math.max(1, view.height)
  const minimum = flat ? framedWidth : W
  const side = open && aspect >= (flat ? 1.08 : 1.3)
  const minWidth = minimum + (side ? 300 : 0)
  const minHeight = H + (open && !side ? minDeskHeight : 0)
  const height = Math.min(maxExtent, Math.max(minHeight, Math.ceil(minWidth / aspect / rowHeight) * rowHeight))
  let width = Math.min(maxExtent, Math.max(minWidth, even(height * aspect)))
  // WTerm rounds up fractional destination widths. Avoid an extra pixel
  // when it multiplies the source aspect back by the placement height.
  while (width < maxExtent && width / height * height > width) width += 2
  const scale = !flat && view.width < 600 && height >= 992 ? 2 : 1
  const board = { width, height: Math.min(flat ? H : 644, height - minHeight + H) }
  const frame: Layout = {width, height, board, scale}
  if (side) {
    // In close quarters give the sidebar the extra columns instead of
    // displaying two slivers of the castle illustrations.
    board.width = flat && width - 300 < framedWidth + 150 ? framedWidth : Math.min(W, width - 300)
    frame.desk = {x: board.width, y: 0, width: width-board.width, height}
  } else if (width >= W + 128) {
    board.width = W
    frame.record = {x: W, y: 0, width: width-W, height: board.height}
  }
  if (open && !side) {
    if (scale === 2) board.height = Math.min(board.height, height - 430)
    frame.desk = {x: 0, y: board.height, width, height: height - board.height}
  } else if (height > board.height) {
    frame.record = {x: 0, y: board.height, width: board.width, height: height - board.height}
  }
  return frame
}

export function contains(r: Region | undefined, x: number, y: number): r is Region {
  return !!r && x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height
}

// Pointer routing and the terminal editor share the same logical bounds.
export function editorBounds({width, height}: Extent): Region {
  return {x: 0, y: height-35, width: width-(height >= 215 ? 78 : 197), height: 35}
}

export function logical(area: Extent, scale: number) {
  return {width: area.width / scale, height: area.height / scale}
}
