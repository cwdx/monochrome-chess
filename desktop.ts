import { box, zoomBox } from './mac.ts'
import { K, P, MID, Surface } from './ink.ts'
import { contains, minDeskHeight, type Layout, type Region } from './layout.ts'

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

// A split is the natural, fully docked position. Only an explicit drag or
// zoom can cover a board. Changing view, folding and rotation always redock.
export class DeskWindow {
  private dock: Region
  private paper?: Surface
  private titleWidth = 0
  private hold?: { x: number; y: number; start: Region; action: 'drag' | 'size' | 'zoom' }

  constructor(dock: Region) {
    this.dock = dock
  }

  uncover(frame: Layout, rgba: Uint8Array) {
    if (frame.desk === this.dock) return
    const r = this.dock
    if (!this.paper) {
      this.paper = new Surface(r.width, r.height)
      this.paper.rect(0, 0, r.width, r.height, MID)
    }
    this.paper.rgba(rgba, frame.width, r.x, r.y)
  }

  paint(s: Surface, titleWidth: number) {
    this.titleWidth = titleWidth
    zoomBox(s, titleWidth - 21, this.hold?.action === 'zoom')
    box(s, s.width - 15, s.height - 15, 15, 15, false)
    for (const n of [4, 7, 10]) s.line(K, s.width - 3, s.height - 2 - n, s.width - 2 - n, s.height - 3)
  }

  pointer(frame: Layout, x: number, y: number, action: string) {
    const r = frame.desk
    if (!r) return false
    const onTitle = (rect: Region) =>
      contains(rect, x, y) && y < rect.y + 22 && x >= rect.x + 30 && x < rect.x + this.titleWidth
    if (action === 'press') {
      if (!contains(r, x, y)) return false
      const sizing = x >= r.x + r.width - 15 && y >= r.y + r.height - 15
      if (!sizing && !onTitle(r)) return false
      const zoom = x >= r.x + this.titleWidth - 25
      this.hold = { x, y, start: r, action: sizing ? 'size' : zoom ? 'zoom' : 'drag' }
      return true
    }
    const h = this.hold
    if (!h) return false
    const s = h.start
    const dx = x - h.x,
      dy = y - h.y
    if (action === 'release') this.hold = undefined
    if (x < 0 || y < 0) {
      if (action === 'release') frame.desk = s
      return true
    }
    if (h.action === 'zoom') {
      if (!this.hold && onTitle(s) && x >= s.x + this.titleWidth - 25) {
        frame.desk = s === this.dock ? { x: 16, y: 30, width: frame.width - 32, height: frame.height - 46 } : this.dock
      }
    } else if (h.action === 'drag') {
      if (Math.abs(dx) + Math.abs(dy) < 3) frame.desk = s
      else
        frame.desk = {
          ...s,
          x: clamp(s.x + dx, 0, frame.width - s.width),
          // The menu remains available even when a full-height sidebar
          // is dragged out of its dock.
          y: clamp(s.y + dy, 20, frame.height - s.height),
          height: Math.min(s.height, frame.height - 20),
        }
    } else {
      frame.desk = {
        ...s,
        width: clamp(s.width + dx, 280, frame.width - s.x),
        height: clamp(s.height + dy, minDeskHeight, frame.height - s.y),
      }
    }
    return true
  }
}
