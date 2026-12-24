import { label, width } from './font.ts'
import { Surface, K, P } from './ink.ts'

export function box(s: Surface, x: number, y: number, w: number, h: number, shadow = true) {
  if (shadow) s.rect(x + 2, y + 2, w, h)
  s.rect(x, y, w, h)
  s.rect(x + 1, y + 1, w - 2, h - 2, P)
}

// Step each corner by a pixel so the outline stays connected at 1x.
function bezel(s: Surface, x: number, y: number, w: number, h: number, thickness = 1, fill = P) {
  const cut = [5, 3, 2, 1, 1]
  for (let row = 0; row < h; row++) {
    const d = Math.min(row, h-row-1)
    const outer = cut[d] ?? 0
    const inner = thickness + (cut[d-thickness] ?? 0)
    s.rect(x+outer, y+row, w-outer*2, 1)
    if (d >= thickness) s.rect(x+inner, y+row, w-inner*2, 1, fill)
  }
}

export function button(s: Surface, x: number, y: number, w: number, title: string, primary = false, pressed = false) {
  if (primary) bezel(s, x-4, y-4, w+8, 28, 3)
  bezel(s, x, y, w, 20, 1, pressed ? K : P)
  label(s, x + ((w - width(title)) >> 1), y + 5, title, pressed ? P : K)
}

export function checkbox(s: Surface, x: number, y: number, title: string, checked: boolean) {
  box(s, x, y, 12, 12, false)
  if (checked) {
    s.line(K, x, y, x+11, y+11)
    s.line(K, x, y+11, x+11, y)
  }
  label(s, x+17, y+1, title)
}

export function titleBar(s: Surface, x: number, y: number, w: number, title: string, close = false, active = true) {
  box(s, x, y, w, 22, false)
  if (active) for (let i = 0; i < 6; i++) s.rect(x+4, y+5+2*i, w-8, 1)
  const start = x + ((w-width(title)) >> 1)
  s.rect(start-6, y+3, width(title)+12, 16, P)
  label(s, start, y+6, title)
  if (close && active) {
    s.rect(x+6, y+3, 18, 16, P)
    box(s, x+9, y+5, 12, 12, false)
    s.line(K, x+12, y+8, x+17, y+13)
    s.line(K, x+17, y+8, x+12, y+13)
  }
}

export function sheetFrame(s: Surface, x: number, y: number, w: number, h: number, title: string) {
  box(s, x, y, w, h)
  box(s, x + 3, y + 3, w - 6, h - 6, false)
  titleBar(s, x + 3, y + 3, w - 6, title, true)
}

// Visible ink stays small. Extend a hit only into empty surrounding space
// and let the nearest control win if two expanded targets would overlap.
export function hitControl<T extends { x: number; y: number; w: number; h: number }>(
  controls: T[], x: number, y: number, minimum: number
) {
  if (x < 0 || y < 0) return
  let result: T | undefined, distance = Infinity
  for (const b of controls) {
    const dx = Math.abs(x + 0.5 - (b.x + b.w / 2)), dy = Math.abs(y + 0.5 - (b.y + b.h / 2))
    if (dx < b.w / 2 && dy < b.h / 2) return b
    if (dx >= Math.max(minimum, b.w) / 2 || dy >= Math.max(minimum, b.h) / 2) continue
    const d = Math.max(0, dx - b.w / 2) ** 2 + Math.max(0, dy - b.h / 2) ** 2
    if (d < distance) {
      distance = d
      result = b
    }
  }
  return result
}

export function zoomBox(s: Surface, x: number, pressed = false) {
  s.rect(x - 3, 2, 18, 18, P)
  box(s, x, 5, 12, 12, false)
  box(s, x, 5, 7, 7, false)
  if (pressed) s.rect(x + 2, 7, 3, 3, K)
}
