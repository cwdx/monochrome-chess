import { evaluateStaticSpec, type Spec } from '@json-render/core'
import { Surface, P, K, MID } from '../ink.ts'
import { label, width } from '../font.ts'
import { W } from '../projection.ts'

export const panelHeight = 160
export type Action = [label: string, value: string]
export type Line = { title: string; body: string; actions: Action[]; graph?: number[]; index?: number }
export type AudioSettings = { sounds: boolean; speech: boolean }
export type PanelState = AudioSettings & { draft: string; mic: string; listening: boolean; partial: string; busy: boolean; page: number; focus: number }

// The board is a Kitty image in a tui frame. Use json-render's framework-free
// evaluator, then paint the resolved nodes with the very same bitmap alphabet.
export function specification(line: Line): Spec {
  const children = ['text']
  const elements: Spec['elements'] = {
    root: { type: 'Stack', props: {}, children },
    text: { type: 'Transcript', props: { title: line.title, body: line.body } },
  }
  if (line.graph) {
    children.push('graph')
    elements.graph = { type: 'Evaluation', props: { scores: line.graph, index: line.index } }
  }
  line.actions.forEach(([caption, command], i) => {
    const key = 'action' + i
    children.push(key)
    elements[key] = { type: 'Button', props: { caption, command } }
  })
  return { root: 'root', elements }
}

const glyphs = (s: string) => s.normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/\.\.\./g, '…')
  .replace(/[‐‑−]/g, '-').replace(/→/g, ' to ').replace(/[•⋅]/g, '·').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')
function fit(value: string, space: number, tail = false) {
  if (width(value) <= space) return value
  let shortened = ''
  for (const c of tail ? [...value].reverse() : value) {
    if (width(shortened + c + '…') > space) break
    shortened = tail ? c + shortened : shortened + c
  }
  return tail ? '…' + shortened : shortened + '…'
}

export class Panel extends Surface {
  hits: { x: number; y: number; w: number; id: string }[] = []
  pages = 1
  constructor() { super(W, panelHeight) }

  hit(x: number, y: number) {
    return this.hits.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + 24)?.id
  }

  paint(spec: Spec, state: PanelState, visible: number) {
    this.hits.length = 0
    const margin = (W - visible) / 2
    const left = margin + 10, right = W - left
    this.bits.fill(P)
    this.rect(0, 0, W, 3)
    this.rect(0, 5, W, 1)
    const hit = (x: number, y: number, w: number, id: string) => this.hits.push({ x, y, w, id })
    const button = (x: number, y: number, w: number, caption: string, id: string, active = false) => {
      hit(x, y, w, id)
      this.rect(x, y + 1, w, 22)
      this.rect(x + 1, y + 2, w - 2, 20, active ? K : P)
      const text = fit(caption, w - 6)
      label(this, x + ((w - width(text)) >> 1), y + 7, text, active ? P : K)
    }
    this.rect(left, 16, right - left, 6, MID)
    this.rect(left, 10, 35, 17, P)
    label(this, left, 13, 'Eve')
    button(right - 155, 8, 72, state.speech ? 'Voice on' : 'Voice off', 'speech', state.speech)
    button(right - 78, 8, 78, state.sounds ? 'Sound on' : 'Sound off', 'sound', state.sounds)
    const tree = evaluateStaticSpec(spec, { hasComponent: name => ['Stack','Transcript','Button','Evaluation'].includes(name) })
    if (tree.status !== 'ok' || tree.root?.status !== 'render') return
    let x = left, count = 0
    const nodes = tree.root.children ?? []
    const n = nodes.filter(c => c.status === 'render' && c.type === 'Button').length
    const bw = Math.floor((right - left + 5) / Math.max(1, n)) - 5
    for (const node of nodes) {
      if (node.status !== 'render') continue
      const p = node.props
      if (node.type === 'Transcript') {
        const title = fit(state.mic || glyphs(String(p.title)), right - left - 263)
        if (title !== 'Eve') {
          this.rect(left + 27, 10, width(title) + 14, 17, P)
          label(this, left + 33, 13, title)
        }
        const rows: string[] = []
        let line = ''
        for (const word of glyphs(String(p.body)).split(' ')) {
          if (width(line + word) > right - left && line) { rows.push(line); line = '' }
          line += fit(word, right - left) + ' '
        }
        rows.push(line)
        this.pages = Math.ceil(rows.length / 3)
        rows.slice(state.page * 3, state.page * 3 + 3).forEach((row, i) => label(this, left, 38 + i * 15, row))
        if (this.pages > 1) {
          button(right - 216, 8, 55, 'More', 'more')
        }
      } else if (node.type === 'Evaluation' && Array.isArray(p.scores)) {
        const scores = p.scores
        const dx = (right - left) / scores.length
        this.rect(left, 77, right - left, 1)
        scores.forEach((score, i) => {
          const h = Math.min(11, Math.ceil(Math.abs(score) / 36))
          this.rect(left + Math.floor(dx * i), score >= 0 ? 77 - h : 78, Math.max(1, Math.floor(dx)), h, MID)
        })
        this.rect(left + Math.floor((Number(p.index) + 0.5) * dx), 66, 2, 23)
      } else if (node.type === 'Button') {
        button(x, 94, bw, String(p.caption), String(p.command), count++ === state.focus)
        x += bw + 5
      }
    }
    const y = 126
    this.rect(left, y, right - left, 26)
    this.rect(left + 1, y + 1, right - left - 2, 24, P)
    const room = right - left - 175
    hit(left, y, room + 14, 'focus')
    const value = state.draft || state.partial || (state.busy ? 'Thinking…' : 'Move or ask Eve…')
    const input = fit(glyphs(value), room, true)
    label(this, left + 7, y + 8, input)
    if (state.draft) this.rect(left + 9 + width(input), y + 6, 1, 14)
    button(right - 156, y + 1, 46, state.busy ? 'Stop' : 'Send', 'send', true)
    button(right - 106, y + 1, 43, 'Mic', 'mic', !!state.mic && !state.listening)
    button(right - 59, y + 1, 57, state.listening ? 'Stop' : 'Listen', 'listen', state.listening)
  }
}
