import { glyphs, editorLine } from './editor.ts'
import { evaluateStaticSpec, type Spec } from '@json-render/core'
import { Surface, P, K, MID } from '../ink.ts'
import { label, width } from '../font.ts'
import { W } from '../projection.ts'
import { box, button, checkbox, titleBar } from '../mac.ts'
import { stamp } from '../staunton.ts'
import { minDeskHeight, editorBounds } from '../layout.ts'
import type { Activity } from './stream.ts'

export type Action = [label: string, value: string]
export type Line = {
  title: string; body: string; actions: Action[]; graph?: number[]; index?: number
  intro?: string; question?: string; activity?: Activity; variation?: string[]; tool?: string; footer?: string
}
export type AudioSettings = { sounds: boolean; speech: boolean }
export type PanelState = AudioSettings & {
  draft: string; mic: string; listening: boolean; partial: string; busy: boolean; page: number; focus: number
  focused: boolean; start: number; end: number; backward: boolean; blinkAt: number
  pressed?: string; active?: boolean; preparing?: boolean; progress?: number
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
  add('text','Transcript',{ title: line.title, body: line.body, intro: line.intro })
  if (line.activity || line.tool) add('tool','ToolCall',{ ...line.activity, tool: line.tool })
  if (line.footer) add('footer','Footer',{text:line.footer})
  if (line.graph) add('graph','Evaluation',{ scores: line.graph, index: line.index })
  if (line.variation?.length) add('line','Variation',{ moves: line.variation, index: line.index })
  line.actions.forEach(([caption, command], i) => add('action' + i, 'Button', { caption, command }))
  return { root: 'root', elements }
}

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
  connecting: 'Connecting', accepted: 'Waiting for Chess Desk', thinking: 'Thinking',
  study: 'study_position   Checking moves', checked: 'study_position   Complete', failed: 'study_position   Failed',
}

export class Panel extends Surface {
  hits: { x: number; y: number; w: number; h: number; id: string }[] = []
  pages = 1
  constructor(width = W, height = minDeskHeight) { super(width, height) }

  hit(x: number, y: number) {
    return this.hits.find(b => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.id
  }

  private editor(state: PanelState, right: number, now: number) {
    const y = this.height - 23, x = 24, room = right - x - 8
    const editing = state.focused && state.focus < 0
    const cursor = state.backward ? state.start : state.end
    const {visible, caret} = editorLine(state.draft, cursor, right)
    this.line(P, 9,y,14,y+5,9,y+10)
    if (!state.draft) label(this, x+6, y, fit(glyphs(state.partial || (state.active && !state.preparing && state.mic ? state.mic : 'Move or ask…')),room-6), P)
    for (const c of visible) {
      const at = c.x
      const selected = editing && c.index >= state.start && c.index < state.end
      if (selected) this.rect(at-1, y-3, width(c.text)+1, 17, P)
      label(this, at, y, c.text, selected ? K : P)
    }
    if (editing && state.start === state.end && Math.floor((now - state.blinkAt) / 530) % 2 === 0)
      this.rect(caret - 2, y-3, 2, 17, P)
  }

  paint(spec: Spec, state: PanelState, now = Date.now(), history: Line[] = []) {
    this.hits.length = 0
    const { width: w, height: h } = this
    const room = w-26
    this.bits.fill(K)
    const hit = (x: number, y: number, w: number, h: number, id: string) => this.hits.push({ x, y, w, h, id })
    const text = (x: number, y: number, value: string) => label(this, x, y, value, P)
    const push = (x: number, y: number, span: number, caption: string, id: string, active = false, primary = false) => {
      hit(x, y, span, 32, id)
      const inset = primary ? 8 : 4
      const bw = span - 2*inset
      button(this, x+inset, y+5, bw, fit(caption, bw-8), primary, active || state.pressed === id)
    }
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
    const field = editorBounds(this)
    const tall = h >= 215
    const shelf = field.y - (tall ? 64 : 32)
    const detail = graph || line ? 32 : busy || call || footer ? 21 : 0
    const leading = tall ? 17 : 15
    const available = shelf - 29 - detail - (prompt ? leading : 0)
    const capacity = Math.max(1, Math.floor(available / leading) - (tall ? 1 : 0))
    this.pages = Math.max(1, Math.ceil(rows.length / capacity))
    const page = Math.min(state.page, this.pages-1)
    const more = this.pages > 1
    const title = String(reply.title)
    const heading = state.mic && !state.preparing ? state.mic : title
    const bar = w - (tall ? 0 : 150) - (more ? 85 : 0)
    const accessory = !tall && heading !== 'Chess companion' && heading !== 'Chess Desk' && !busy
    const name = accessory ? 'Chess Desk  ·  ' + glyphs(heading) : 'Chess Desk'
    titleBar(this, 0, 0, bar, fit(name,bar-60), true)
    hit(0,0,30,22,'close')
    if (state.pressed === 'close') this.rect(11,7,8,8)
    if (more) {
      const caption = 'More ' + (page+1) + '/' + this.pages
      box(this,bar-1,0,86,22,false)
      label(this,bar+7,6,caption)
      hit(bar,0,85,22,'more')
    }

    // Keep complete recent turns above the current reply as space permits.
    const visibleRows = rows.slice(page*capacity, (page+1)*capacity)
    const space = capacity-visibleRows.length
    let y = 30
    const badge = (value: string) => {
      const caption = fit(glyphs(value), room-10)
      this.rect(11, y-2, width(caption)+8, 15, P)
      label(this, 15, y, caption)
    }
    const welcome = tall && reply.intro && !busy && space > 7 && !state.mic
    if (welcome) {
      this.rect(13, y+4, 42, 42, P)
      stamp(this, {color:'black', role:'knight'}, 34, y+25)
      for (let i=y+4; i<y+46; i++)
        for (let j=13; j<55; j++) this.bits[i*w+j] ^= 1
      text(65, y+10, 'Rook & Crown')
      text(65, y+29, fit(String(reply.intro),w-78))
      y += 49
    } else if (tall && space >= 3) {
      const previous: string[] = []
      for (let i=history.length-1; i>=0; i--) {
        const turn = history[i]
        const lines = wrap(turn.title + '    ' + turn.body, room)
        if (previous.length + lines.length + 1 > space) break
        previous.unshift(...lines,'')
      }
      for (const value of previous) {
        if (value) text(13,y,value)
        y += leading
      }
    }
    if (prompt) {
      text(13,y,fit('You   ' + glyphs(String(prompt.props.text)),room))
      y += leading
    }
    if (tall && (welcome || title !== 'Chess companion' || state.mic)) {
      if (!welcome) badge(heading)
      y += leading
    }
    for (let i=0; i<visibleRows.length; i++) {
      const row = visibleRows[i]
      text(13,y,row)
      y += leading
    }
    if (welcome && !state.draft && shelf - detail - y > 108) {
      y += 17
      text(13,y,'Try a command')
      y += 22
      for (const example of ['Teach me the Sicilian', 'Puzzle', 'Flip board']) {
        this.line(P, 15,y,20,y+5,15,y+10)
        text(29,y,example)
        hit(8,y-5,width(example)+36,23,'example:' + example)
        y += 23
      }
    }

    const bottom = shelf-detail
    if (busy) {
      const progress = state.progress
      const stage = String(call?.props.stage)
      const message = state.preparing ? state.mic + (progress === undefined ? '' : '   ' + progress + '%') :
        (stages[stage] ?? 'Thinking') + (stage === 'checked' ? '   ·   Writing reply' : '')
      for (let i = 0; i < 8; i++) {
        const a = Math.PI * (i + phase) / 4
        this.rect(17+Math.round(6*Math.cos(a)),bottom+8+Math.round(6*Math.sin(a)),3,3,i < 4 ? P : MID)
      }
      const caption = fit(message,w-114)
      text(33,bottom+4,caption)
      const x = 44+width(caption), size = w-13-x
      this.rect(x,bottom+6,size,7,MID)
      if (progress !== undefined) this.rect(x,bottom+6,Math.floor(size*progress/100),7,P)
      else this.rect(x + Math.round((size-17)*(1+Math.sin(phase/4))/2),bottom+6,17,7,P)
    } else if (line && Array.isArray(line.props.moves)) {
      const moves = line.props.moves
      this.rect(1,bottom,w-2,32,P)
      label(this,10,bottom+11,'Line')
      const start = 44
      moves.forEach((san,i) => {
        const x = start + Math.floor((w-start-4)*i/moves.length)
        const end = start + Math.floor((w-start-4)*(i+1)/moves.length)
        push(x,bottom,end-x,String(san),'ply:'+(i+1),Number(line.props.index) === i+1)
      })
    } else if (graph && Array.isArray(graph.props.scores)) {
      const scores = graph.props.scores
      const dx = room/scores.length
      this.rect(13,bottom+15,room,1,P)
      scores.forEach((score,i) => {
        const height = Math.min(13, Math.ceil(Math.abs(score)/36))
        this.rect(13+Math.floor(dx*i),bottom+(score >= 0 ? 15-height : 16),Math.max(1,Math.floor(dx)),height,MID)
      })
      this.rect(13+Math.floor((Number(graph.props.index)+0.5)*dx),bottom+1,2,28,P)
      hit(13,bottom,room,32,'graph')
    } else if (footer) {
      text(13,bottom+3,fit(glyphs(String(footer.props.text)),room))
    } else if (call) {
      const {stage, legal, tool} = call.props
      const caption = tool || (stages[String(stage)] + (typeof legal === 'number' ? '   ·   ' + legal + ' legal moves' : ''))
      text(13,bottom+3,fit((stage === 'failed' ? '!  ' : '✓  ') + caption, room))
    }

    this.rect(1,shelf,w-2,h-shelf-1,P)
    if (!actions.length && state.busy) {
      const legal = call?.props.legal
      label(this,11,shelf+10,typeof legal === 'number' ? '✓  Position checked   ·   ' + legal + ' legal moves' : 'Esc to stop')
    }
    const sizes = actions.map(node => width(String(node.props.caption)) + 22)
    const total = sizes.reduce((sum,size) => sum+size,0)
    let offset = 0
    actions.forEach((node,i) => {
      const x = Math.floor(offset)
      offset += total <= w ? sizes[i] + (w-total)/actions.length : w/actions.length
      const end = i === actions.length-1 ? w : Math.floor(offset)
      push(x,shelf,end-x,String(node.props.caption),String(node.props.command),i === state.focus)
    })

    const audioY = tall ? shelf+32 : 0
    const audioX = tall ? 1 : w-150
    const audioH = tall ? 32 : 22
    if (!tall) box(this,audioX-1,0,151,22,false)
    for (const [i, id] of ['speech','sound'].entries()) {
      const x = audioX + 74*i
      hit(x,audioY,i && !tall ? w-x : 74,audioH,id)
      checkbox(this,x+7,audioY+audioH/2-6,i ? 'Sound' : 'Speak',i ? state.sounds : state.speech)
    }
    const end = field.width
    const micY = tall ? audioY : field.y
    const micX = tall ? w-143 : end+68
    push(micX,micY,59,state.active && !state.listening ? 'Stop' : 'Mic','mic',state.active && !state.listening)
    push(micX+59,micY,w-micX-59,state.listening ? 'Stop' : 'Listen','listen',state.listening)
    hit(0,field.y,end,field.height,'focus')
    this.rect(5,field.y+3,end-6,26)
    this.editor(state,end,now)
    push(end,field.y,tall ? w-end : 68,state.busy && !state.draft ? 'Stop' : 'Send','send',false,state.focus < 0)
  }
}
