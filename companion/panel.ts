import { evaluateStaticSpec, type Spec } from '@json-render/core'
import { Surface, P, K, MID } from '../ink.ts'
import { label, width } from '../font.ts'
import { W } from '../projection.ts'
import type { Activity } from './stream.ts'

export const panelHeight = 160
export const inputTop = 125
export const inputRight = (visible: number) => (W + visible) / 2 - 164
export type Action = [label: string, value: string]
export type Line = {
  title: string; body: string; actions: Action[]; graph?: number[]; index?: number
  question?: string; activity?: Activity; variation?: string[]; tool?: string; footer?: string
}
export type AudioSettings = { sounds: boolean; speech: boolean }
export type PanelState = AudioSettings & {
  draft: string; mic: string; listening: boolean; partial: string; busy: boolean; page: number; focus: number
  focused: boolean; start: number; end: number; backward: boolean; blinkAt: number
  active?: boolean; preparing?: boolean; progress?: number
}

// Resolve a bounded catalog into the same one-bit Kitty surface as the board.
// Buttons carry local action IDs only. Model text never becomes a command.
export function specification(line: Line): Spec {
  const children: string[] = []
  const elements: Spec['elements'] = { root: { type: 'Stack', props: {}, children } }
  const add = (key: string, type: string, props: Record<string, unknown>) => {
    children.push(key)
    elements[key] = { type, props }
  }
  if (line.question) add('prompt','Question',{ text: line.question })
  add('text','Transcript',{ title: line.title, body: line.body })
  if (line.activity || line.tool) add('tool','ToolCall',{ ...line.activity, tool: line.tool })
  if (line.footer) add('footer','Footer',{text:line.footer})
  if (line.graph) add('graph','Evaluation',{ scores: line.graph, index: line.index })
  if (line.variation?.length) add('line','Variation',{ moves: line.variation, index: line.index })
  line.actions.forEach(([caption, command], i) => add('action' + i, 'Button', { caption, command }))
  return { root: 'root', elements }
}

const glyphs = (s: string) => s.normalize('NFKD').replace(/\p{Mark}/gu, '').replace(/\.\.\./g, '…')
  .replace(/[‐‑−]/g, '-').replace(/→/g, ' to ').replace(/[•⋅]/g, '·').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ')
function fit(value: string, space: number) {
  if (width(value) <= space) return value
  let shortened = ''
  for (const c of value) {
    if (width(shortened + c + '…') > space) break
    shortened += c
  }
  return shortened + '…'
}

function wrap(text: string, room: number) {
  const rows: string[] = []
  let line = ''
  for (const word of glyphs(text).split(' ')) {
    if (line && width(line + ' ' + word) > room) { rows.push(line); line = '' }
    if (line) line += ' '
    for (const c of word) {
      if (width(line + c) > room) { rows.push(line); line = '' }
      line += c
    }
  }
  return [...rows, line]
}

const stages: Record<string, string> = {
  connecting: 'Connecting to Eve', accepted: 'Waiting for Eve', thinking: 'Thinking',
  study: 'Study position   Checking moves', checked: 'Study position   Complete', failed: 'Study position   Failed',
}

export class Panel extends Surface {
  hits: { x: number; y: number; w: number; h: number; id: string }[] = []
  pages = 1
  private stops: { x: number; index: number }[] = []
  constructor() { super(W, panelHeight) }

  hit(x: number, y: number) {
    return this.hits.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.id
  }

  caretAt(x: number) {
    const stops = this.stops
    for (let i = 1; i < stops.length; i++) if (x < (stops[i-1].x + stops[i].x) / 2) return stops[i-1].index
    return stops.at(-1)?.index ?? 0
  }

  private editor(state: PanelState, left: number, right: number, now: number) {
    const y = inputTop + 12, x = left + 24, room = right - x - 8
    const editing = state.focused && state.focus < 0
    const cursor = state.backward ? state.start : state.end
    // DOM selection offsets are UTF-16. Preserve offsets across surrogate
    // pairs, whitespace and bitmap substitutions, including long drafts.
    let index = 0, advance = 0
    const chars = Array.from(state.draft, c => {
      const text = glyphs(c)
      const item = { text, index, advance }
      index += c.length
      advance += text ? width(text) + 1 : 0
      return item
    })
    chars.push({text:'', index, advance})
    const pos = chars.find(c => c.index >= cursor) ?? chars.at(-1)!
    const offset = chars.find(c => c.advance >= pos.advance - room)!.advance
    this.stops = []
    this.line(P, left+9,y,left+14,y+5,left+9,y+10)
    if (!state.draft) label(this, x+6, y, fit(glyphs(state.partial || (state.active && !state.preparing && state.mic ? state.mic : 'Move or ask Eve…')),room-6), P)
    for (const c of chars) {
      const at = x + c.advance - offset
      if (at < x) continue
      if (at + width(c.text) > right - 5) break
      this.stops.push({ x: at, index: c.index })
      const selected = editing && c.index >= state.start && c.index < state.end
      if (selected) this.rect(at-1, y-3, width(c.text)+1, 17, P)
      label(this, at, y, c.text, selected ? K : P)
    }
    if (editing && state.start === state.end && Math.floor((now - state.blinkAt) / 530) % 2 === 0)
      this.rect(x + pos.advance - offset - 2, y-3, 2, 17, P)
  }

  paint(spec: Spec, state: PanelState, visible: number, now = Date.now()) {
    this.hits.length = 0
    const left = (W - visible) / 2, right = W - left
    const room = visible - 24
    this.bits.fill(K)
    const hit = (x: number, y: number, w: number, h: number, id: string) => this.hits.push({ x, y, w, h, id })
    const text = (x: number, y: number, value: string) => label(this, x, y, value, P)
    const button = (x: number, y: number, w: number, h: number, caption: string, id: string, active = false) => {
      hit(x, y, w, h, id)
      this.rect(x, y, 1, h, P)
      if (active) this.rect(x+1, y+1, w-1, h-1, P)
      const value = fit(caption, w-6)
      label(this, x + ((w - width(value)) >> 1), y + ((h - 10) >> 1), value, active ? K : P)
    }
    for (const y of [0,24,96,inputTop,159]) this.rect(left, y, visible, 1, P)
    for (const x of [left,right-1]) this.rect(x, 0, 1, panelHeight, P)
    const tree = evaluateStaticSpec(spec, { hasComponent: name => ['Stack','Question','Transcript','Button','ToolCall','Footer','Evaluation','Variation'].includes(name) })
    if (tree.status !== 'ok' || tree.root?.status !== 'render') return
    const nodes = (tree.root.children ?? []).filter(c => c.status === 'render')
    const actions = nodes.filter(c => c.type === 'Button')
    const line = nodes.find(c => c.type === 'Variation')
    const call = nodes.find(c => c.type === 'ToolCall')
    const footer = nodes.find(c => c.type === 'Footer')
    const graph = nodes.find(c => c.type === 'Evaluation')
    const prompt = nodes.find(c => c.type === 'Question')
    const reply = nodes.find(c => c.type === 'Transcript')!.props
    const busy = state.busy || state.preparing
    const phase = Math.floor(now / 125)
    const rows = wrap(String(reply.body), room)
    const capacity = graph ? 2 : 4 - Number(!!prompt) - Number(!!line || busy || !!call || !!footer)
    this.pages = Math.max(1, Math.ceil(rows.length / capacity))
    const page = Math.min(state.page, this.pages-1)
    const more = this.pages > 1
    const edge = right - 147 - (more ? 75 : 0)
    const title = String(reply.title)
    const status = state.mic && !state.preparing ? state.mic : title === 'Eve' ? '' : title
    const heading = fit('Eve' + (status ? '  ·  ' + glyphs(status) : ''), edge-left-37)
    // Horizontal rules and a small four-point star in the title strip.
    for (let i = -6; i <= 6; i++) {
      const half = [6,3,2,1,0,0,0][Math.abs(i)]
      this.rect(left+14-half, 12+i, 2*half+1, 1, P)
    }
    text(left+27,7,heading)
    const start = left+35+width(heading)
    for (let y = 7; y <= 17; y += 2) this.rect(start,y,edge-start-6,1,P)
    if (more) button(edge,0,75,24,'More '+(page+1)+'/'+this.pages,'more')
    button(right-147,0,70,24, state.speech ? '✓ Voice' : 'Voice', 'speech')
    button(right-77,0,77,24, state.sounds ? '✓ Sound' : 'Sound', 'sound')

    let y = 33
    if (prompt) {
      text(left+11,y,fit('You   ' + glyphs(String(prompt.props.text)),room))
      y += 15
    }
    rows.slice(page*capacity,(page+1)*capacity).forEach((row,i) => text(left+11,y+15*i,row))
    if (busy) {
      const progress = state.progress
      const stage = String(call?.props.stage)
      const message = state.preparing ? state.mic + (progress === undefined ? '' : '   ' + progress + '%') :
        (stages[stage] ?? 'Thinking') + (stage === 'checked' ? '   ·   Writing reply' : '')
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * (i + phase) / 4
        this.rect(left+16+Math.round(6*Math.cos(a)),80+Math.round(6*Math.sin(a)),3,3,i < 4 ? P : MID)
      }
      const caption = fit(message,visible-115)
      text(left+32,76,caption)
      const x = left+43+width(caption), w = right-12-x
      this.rect(x,78,w,7,MID)
      if (progress !== undefined) this.rect(x,78,Math.floor(w*progress/100),7,P)
      else this.rect(x + Math.round((w-17)*(1+Math.sin(phase/4))/2),78,17,7,P)
    } else if (line && Array.isArray(line.props.moves)) {
      const moves = line.props.moves
      this.rect(left,70,visible,1,P)
      const x0 = left+55
      text(left+11,78,'Line')
      moves.forEach((san,i) => {
        const x = x0 + Math.floor((right-x0)*i/moves.length)
        const end = x0 + Math.floor((right-x0)*(i+1)/moves.length)
        button(x,70,end-x,26,String(san),'ply:'+(i+1),Number(line.props.index) === i+1)
      })
    } else if (graph && Array.isArray(graph.props.scores)) {
      const scores = graph.props.scores
      const dx = room/scores.length
      this.rect(left+12,76,room,1,P)
      scores.forEach((score,i) => {
        const h = Math.min(13, Math.ceil(Math.abs(score)/36))
        this.rect(left+12+Math.floor(dx*i),score >= 0 ? 76-h : 77,Math.max(1,Math.floor(dx)),h,MID)
      })
      this.rect(left+12+Math.floor((Number(graph.props.index)+0.5)*dx),63,2,28,P)
      hit(left+12,62,room,32,'graph')
    } else if (footer) {
      text(left+11,76,fit(glyphs(String(footer.props.text)),room))
    } else if (call) {
      const {stage, legal, tool} = call.props
      const caption = tool || (stages[String(stage)] + (typeof legal === 'number' ? '   ·   ' + legal + ' legal moves' : ''))
      text(left+11,76,fit((stage === 'failed' ? '!  ' : '✓  ') + caption, room))
    }
    if (!actions.length && state.busy) {
      const legal = call?.props.legal
      const progress = typeof legal === 'number' ? '✓  Study position   ·   ' + legal + ' legal moves' : 'Esc to stop'
      text(left+11,106,progress)
    }
    actions.forEach((node,i) => {
      const x = left + Math.floor(visible*i/actions.length)
      const end = left + Math.floor(visible*(i+1)/actions.length)
      button(x,96,end-x,inputTop-96,String(node.props.caption),String(node.props.command),i === state.focus)
    })
    const end = inputRight(visible)
    hit(left,inputTop,end-left,35,'focus')
    this.editor(state,left,end,now)
    button(end,inputTop,55,34,state.busy && !state.draft ? 'Stop' : 'Send','send',!!state.draft || state.busy)
    button(end+55,inputTop,46,34,state.active && !state.listening ? 'Stop' : 'Mic','mic',state.active && !state.listening)
    button(end+101,inputTop,63,34,state.listening ? 'Stop' : 'Listen','listen',state.listening)
  }
}
