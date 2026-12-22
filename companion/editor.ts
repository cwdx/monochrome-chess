import { monoWidth } from '../font.ts'

export const glyphs = (s: string) => s.normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/\.\.\./g, '…')
  .replace(/[‐‑−]/g, '-').replace(/→/g, ' to ').replace(/[•⋅]/g, '·').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')

// The browser places the selection synchronously on pointer down. The
// worker uses the same glyph positions to paint it, even during a resize.
export function editorLine(draft: string, cursor: number, right: number) {
  const x = 24, room = right - x - 8
  // DOM selection offsets are UTF-16. Preserve offsets across surrogate
  // pairs, whitespace and bitmap substitutions, including long drafts.
  let index = 0, advance = 0
  const chars = Array.from(draft, c => {
    const text = glyphs(c)
    const item = { text, index, advance }
    index += c.length
    advance += text ? monoWidth(text) : 0
    return item
  })
  chars.push({text:'', index, advance})
  const pos = chars.find(c => c.index >= cursor) ?? chars.at(-1)!
  const offset = chars.find(c => c.advance >= pos.advance - room)!.advance
  const visible: { text: string; x: number; index: number }[] = []
  for (const c of chars) {
    const at = x + c.advance - offset
    if (at < x) continue
    if (at + monoWidth(c.text) > right - 5) break
    visible.push({text:c.text, x:at, index:c.index})
  }
  return {
    visible,
    caret: x + pos.advance - offset,
    caretAt(point: number) {
      for (let i=1; i<visible.length; i++)
        if (point < (visible[i-1].x + visible[i].x)/2) return visible[i-1].index
      return visible.at(-1)?.index ?? 0
    },
  }
}
