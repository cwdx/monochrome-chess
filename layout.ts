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
  if (Math.abs((view.width * frame.height) / view.height - frame.width) <= 3)
    return { x: 0, y: 0, width: view.width, height: view.height }
  const scale = Math.min(view.width / frame.width, view.height / frame.height)
  const width = frame.width * scale,
    height = frame.height * scale
  return { width, height, x: (view.width - width) / 2, y: (view.height - height) / 2 }
}

// Kitty places images in whole rows. Fit both dimensions to the same
// scale so Ghostty never has to resample the one-bit backing store.
export const rowHeight = 16
export function arrange(view: Extent, flat: boolean, open: boolean): Layout {
  const aspect = view.width / Math.max(1, view.height)
  // Compact Macs have 342 physical scanlines. Keep the pixel pitch native
  // from the original 512-wide screen up through small landscape windows.
  if (!open && view.width >= 512 && view.width < W && view.height >= 342 && view.height < H) {
    const board = { width: 2 * Math.floor(view.width / 2), height: 2 * Math.floor(view.height / 2) }
    return { ...board, board, scale: 1 }
  }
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
  const scale = !flat && view.width < 600 && !side && height >= (open ? 560 + 2 * minDeskHeight : 612) ? 2 : 1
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

// Share available space between the court and the diagram before giving
// the remainder to the move record. A flat board needs 14px more height
// than width for its title and coordinates.
export function paired(view: Extent, open: boolean): Layout {
  const aspect = view.width / Math.max(1, view.height)
  const across = aspect >= 1.05
  const sidebar = open && aspect >= 2.1 ? 300 : 0
  const largeControls = across ? view.width < 1024 && aspect <= (open ? 1.4 : 2.05) : view.width < 600
  const scale = largeControls ? 2 : 1
  const below = open && !sidebar ? (scale === 2 ? 2 * minDeskHeight : 214) : 0
  const trim = H - framedWidth
  // When side by side, solve for the common height at which a square
  // diagram fits next to the fixed-width court and any open sidebar.
  const shared = across ? (W + sidebar - trim - aspect * below) / (aspect - 1) : 0
  // The doubled menu takes 40px. At 496px high the entire back rank
  // clears it. A side-by-side court must also fit an open dialog.
  const minCourt = largeControls ? (across ? 620 : 496) : H
  const commonHeight = Math.max(minCourt, Math.min(644, even(shared)))
  const minimum = across ? W + commonHeight - trim + sidebar : W
  const minHeight = (across ? commonHeight : minCourt + (largeControls ? 544 : H)) + below
  // On a nearly square foldable, two compact boards place a small flat
  // diagram beneath a much wider court. Allow the diagram to fill its
  // 76-pixel cells before adding another strip of empty castle scenery.
  const balanced = !across && view.width >= 600 ? H + 656 + below : 0
  const height = Math.min(maxExtent, Math.ceil(Math.max(minHeight, balanced, minimum / aspect) / rowHeight) * rowHeight)
  let width = Math.min(maxExtent, Math.max(minimum, even(height * aspect)))
  while (width < maxExtent && (width / height) * height > width) width += 2

  const available = height - below
  let courtHeight: number
  let second: Region
  if (across) {
    courtHeight = Math.min(644, available, width - W - sidebar + trim)
    const right = sidebar ? Math.min(courtHeight - trim, width - W - sidebar) : width - W
    second = { x: W, y: 0, width: right, height: courtHeight }
  } else {
    // Give most spare rows to the flat board until it fills the width.
    // The court also gains height so its back ranks stay easy to tap.
    const diagram = Math.min(width + trim, 656, available - minCourt, balanced ? 656 : even(H + 0.72 * (available - 2 * H)))
    courtHeight = Math.min(644, available - diagram)
    second = { x: 0, y: courtHeight, width, height: diagram }
  }
  const board = { width: across ? W : width, height: courtHeight }
  const frame: Layout = { width, height, scale, board, second }
  const bothWidth = second.x + second.width
  const bottom = second.y + second.height
  if (sidebar) frame.desk = { x: bothWidth, y: 0, width: width - bothWidth, height }
  if (open && !sidebar) frame.desk = { x: 0, y: bottom, width, height: height - bottom }
  else if (height > bottom) frame.record = { x: 0, y: bottom, width: bothWidth, height: height - bottom }
  return frame
}
