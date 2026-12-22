import { H, W, framedWidth, type Extent } from './projection.ts'

export type Region = Extent & { x: number; y: number }
export type Layout = Extent & { board: Extent; scale: 1 | 2; desk?: Region; record?: Region; second?: Region }
export const minDeskHeight = 160
export const maxExtent = 2048
const even = (n: number) => 2 * Math.round(n / 2)

// A 2048px terminal texture cannot fill every possible split-screen aspect.
// Preserve the whole image at those extremes. At ordinary sizes a spare
// pixel or two comes from rounding the terminal layout to whole rows.
export function fitImage(view: Extent, frame: Extent): Region {
  if (Math.abs(view.width * frame.height / view.height - frame.width) <= 3)
    return { x: 0, y: 0, width: view.width, height: view.height }
  const scale = Math.min(view.width/frame.width, view.height/frame.height)
  const width = frame.width * scale, height = frame.height * scale
  return {width, height, x: (view.width-width)/2, y: (view.height-height)/2}
}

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
  while (width < maxExtent && (width / height) * height > width) width += 2
  // Magnify the menus independently of the perspective board. Keep enough
  // room for the tallest sheet and the command field after a fold.
  const scale = !flat && view.width < 600 && !side && height >= (open ? 560 + 2*minDeskHeight : 612) ? 2 : 1
  const board = { width, height: Math.min(flat ? H : 644, height - minHeight + H) }
  const frame: Layout = { width, height, board, scale }
  if (side) {
    // In close quarters give the sidebar the extra columns instead of
    // displaying two slivers of the castle illustrations.
    board.width = flat && width - 300 < framedWidth + 150 ? framedWidth : Math.min(W, width - 300)
    frame.desk = { x: board.width, y: 0, width: width - board.width, height }
  } else if (width >= W + 128) {
    board.width = W
    frame.record = { x: W, y: 0, width: width - W, height: board.height }
  }
  if (open && !side) {
    if (scale === 2) board.height = Math.min(board.height, Math.max(560, height - 430))
    frame.desk = { x: 0, y: board.height, width, height: height - board.height }
  } else if (height > board.height) {
    frame.record = { x: 0, y: board.height, width: board.width, height: height - board.height }
  }
  return frame
}

export function contains(r: Region | undefined, x: number, y: number): r is Region {
  return !!r && x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height
}

// Pointer routing and the terminal editor share the same logical bounds.
export function editorBounds({ width, height }: Extent): Region {
  return { x: 0, y: height - 35, width: width - 78, height: 35 }
}

export function logical(area: Extent, scale: number) {
  return { width: area.width / scale, height: area.height / scale }
}

// The court and flat diagram share the same move. Stack them on portrait
// screens and keep all image rows integral, including in a terminal.
export function paired(view: Extent, open: boolean): Layout {
  const aspect = view.width / Math.max(1, view.height)
  const across = aspect >= 1.32
  const sideDesk = open && aspect >= 2.1
  const minimum = across ? W + framedWidth + (sideDesk ? 300 : 0) : W
  const minHeight = (across ? H : H * 2) + (open && !sideDesk ? 214 : 0)
  const height = Math.min(maxExtent, Math.ceil(Math.max(minHeight, minimum / aspect) / rowHeight) * rowHeight)
  let width = Math.min(maxExtent, Math.max(minimum, even(height * aspect)))
  while (width < maxExtent && (width / height) * height > width) width += 2
  const frame: Layout = { width, height, scale: 1, board: { width: across ? W : width, height: H } }
  const bothWidth = sideDesk ? W + framedWidth : width
  frame.second = { x: across ? W : 0, y: across ? 0 : H, width: across ? bothWidth - W : width, height: H }
  const bottom = across ? H : 2 * H
  if (sideDesk) frame.desk = { x: bothWidth, y: 0, width: width - bothWidth, height }
  if (open && !sideDesk) frame.desk = { x: 0, y: bottom, width, height: height - bottom }
  else if (height > bottom) frame.record = { x: 0, y: bottom, width: bothWidth, height: height - bottom }
  return frame
}
