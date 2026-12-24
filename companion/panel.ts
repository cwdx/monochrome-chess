import { glyphs, editorLine } from './editor.ts'
import { Surface, P, K, MID } from '../ink.ts'
import { label, width, mono, monoWidth } from '../font.ts'
import { W } from '../projection.ts'
import { box, button, titleBar } from '../mac.ts'
import type { Game } from '../game.ts'
import { minDeskHeight, editorBounds } from '../layout.ts'
import type { Activity } from './stream.ts'

export type Action = [label: string, value: string]
export type Line = {
  title: string
  body: string
  actions: Action[]
  graph?: number[]
  index?: number
  intro?: string
  question?: string
  activity?: Activity
  checking?: string
  variation?: string[]
  tool?: string
  footer?: string
}
export type AudioSettings = { sounds: boolean; speech: boolean }
export type PanelState = AudioSettings & {
  draft: string
  mic: string
  listening: boolean
  partial: string
  busy: boolean
  page: number
  focus: number
  focused: boolean
  start: number
  end: number
  backward: boolean
  blinkAt: number
  commentary?: boolean
  context?: string
  native?: boolean
  canAsk?: boolean
  details?: boolean
  front?: boolean
  windowTools?: boolean
  record?: Game['history']
  ply?: number
  locked?: boolean
  hideRecord?: boolean
  pressed?: string
  active?: boolean
  preparing?: boolean
  progress?: number
}

function fit(value: string, space: number, measure = width) {
  if (measure(value) <= space) return value
  let shortened = ''
  for (const c of value) {
    if (measure(shortened + c + '…') > space) break
    shortened += c
  }
  return shortened + '…'
}

function wrap(text: string, room: number) {
  const rows: string[] = []
  let line = ''
  for (const word of glyphs(text).split(' ')) {
    if (line && monoWidth(line + ' ' + word) > room) {
      rows.push(line)
      line = ''
    }
    if (line) line += ' '
    for (const c of word) {
      if (monoWidth(line + c) > room) {
        rows.push(line)
        line = ''
      }
      line += c
    }
  }
  return [...rows, line]
}

export const stages: Record<string, string> = {
  connecting: 'Plotting…',
  accepted: 'Plotting…',
  thinking: 'Plotting…',
  study: 'Checking the position…',
  checked: 'Writing reply…',
  failed: 'Could not verify the line.',
}

export class Panel extends Surface {
  hits: { x: number; y: number; w: number; h: number; id: string }[] = []
  titleWidth = 0
  pages = 1
  constructor(width = W, height = minDeskHeight) {
    super(width, height)
  }

  hit(x: number, y: number) {
    return this.hits.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h)?.id
  }

  private editor(state: PanelState, right: number, now: number) {
    const y = this.height - 23,
      x = 24,
      room = right - x - 8
    const editing = state.focused && state.focus < 0
    const cursor = state.backward ? state.start : state.end
    const { visible, caret } = editorLine(state.draft, cursor, right)
    this.line(K, 9, y, 14, y + 5, 9, y + 10)
    const prompt = state.canAsk === false ? 'Move or command…' : 'Move or ask…'
    if (!state.draft)
      label(
        this,
        x + 6,
        y,
        fit(glyphs(state.partial || (state.active && !state.preparing && state.mic ? state.mic : prompt)), room - 6)
      )
    for (const c of visible) {
      const at = c.x
      const selected = editing && c.index >= state.start && c.index < state.end
      if (selected) this.rect(at - 1, y - 3, monoWidth(c.text), 17)
      mono(this, at, y, c.text, selected ? P : K)
    }
    if (editing && state.start === state.end && Math.floor((now - state.blinkAt) / 530) % 2 === 0)
      this.rect(caret - 2, y - 3, 2, 17)
  }

  paint(reply: Line, state: PanelState, now = Date.now(), history: Line[] = []) {
    this.hits.length = 0
    const { width: w, height: h } = this
    const room = w - 26
    this.bits.fill(K)
    const hit = (x: number, y: number, w: number, h: number, id: string) => this.hits.push({ x, y, w, h, id })
    const text = (x: number, y: number, value: string) => mono(this, x, y, value, P)
    const push = (x: number, y: number, span: number, caption: string, id: string, active = false, primary = false) => {
      hit(x, y, span, 32, id)
      const inset = primary ? 8 : 4
      const bw = span - 2 * inset
      button(this, x + inset, y + 6, bw, fit(caption, bw - 8), primary, active || state.pressed === id)
    }
    // Buttons are local actions. A reply's prose is always inert.
    const { actions, title, footer, graph, question: prompt, activity, tool } = reply
    const line = reply.variation?.length ? reply.variation : undefined
    const call = activity || tool
    const busy = state.busy || state.preparing
    const rows = wrap(reply.body, room)
    const field = editorBounds(this)
    const tall = h >= 215
    const shelf = field.y - 32
    this.rect(1, 22, w - 2, 2, P)
    this.rect(1, 24, 2, shelf - 24, P)
    this.rect(w - 3, 24, 2, shelf - 24, P)
    const leading = tall ? 17 : 15
    const detail = busy ? 21 : line || graph ? 32 : footer || call ? 21 : 0
    const bottom = shelf - detail
    const heading = state.mic && !state.preparing ? state.mic : reply.intro || (title !== 'The Vizier' ? title : '')
    const head = !!heading && !busy && (tall || !prompt)
    const capacity = Math.max(1, Math.floor((bottom - 27) / leading) - Number(head) - Number(!!prompt))
    this.pages = Math.max(1, Math.ceil(rows.length / capacity))
    const page = Math.min(state.page, this.pages - 1)
    const more = this.pages > 1
    const audio = state.native ? 0 : 110
    const bar = w - audio - (more ? 61 : 0)
    this.titleWidth = bar
    const context = 'The Vizier' + (state.context ? '  ·  ' + state.context : '')
    titleBar(
      this,
      0,
      0,
      bar,
      width(context) < bar - 54 ? context : bar < 118 ? 'Vizier' : 'The Vizier',
      true,
      state.front !== false
    )
    if (state.front !== false) hit(0, 0, 30, 22, 'close')
    if (state.pressed === 'close') this.rect(11, 7, 8, 8)
    const accessory = (x: number, span: number, name: string, id: string) => {
      box(this, x - 1, 0, span + 1, 22, false)
      const on = state.pressed === id
      if (on) this.rect(x, 1, span - 1, 20, K)
      label(this, x + Math.floor((span - width(name)) / 2), 6, name, on ? P : K)
      hit(x, 0, span, 22, id)
    }
    if (more) accessory(bar, 61, page + 1 + '/' + this.pages + ' >', 'more')
    if (audio) {
      accessory(w - audio, 55, state.sounds ? 'Mute' : 'Sound', 'sound')
      accessory(w - 55, 55, state.active ? 'Stop' : 'Voice', state.active ? 'stop-mic' : 'audio-settings')
    }

    const visibleRows = rows.slice(page * capacity, (page + 1) * capacity)
    let y = 28
    const space = capacity - visibleRows.length
    // Move pairs replace repeated turn announcements. The selected move
    // stays in frame even if an analysis has rewound a long game.
    const record = state.record
    if (record?.length && space >= 5) {
      const count = Math.min(12, Math.floor(((space - 2) * leading) / 21))
      const selected = Math.max(0, (state.ply ?? record.length) - 1)
      const offset = record[0].pos.turn === 'black' ? 1 : 0
      const first = Math.max(
        0,
        Math.min(
          Math.floor((selected + offset) / 2) - Math.floor(count / 2),
          Math.ceil((record.length + offset) / 2) - count
        )
      )
      const stride = Math.floor((room - 40) / 2)
      for (let i = first * 2; i < Math.min(record.length + offset, (first + count) * 2); i++) {
        const n = i - offset
        if (n >= 0) {
          const x = 52 + (i % 2) * stride
          if (!(i % 2) || (i === 1 && offset)) text(13, y, record[n].pos.fullmoves + '.')
          const active = n + 1 === state.ply
          if (active) this.rect(x, y - 3, stride - 5, 17, P)
          mono(this, x + 5, y, record[n].san, active ? K : P)
          if (!state.locked) hit(x, y - 4, stride, 21, 'review:' + (n + 1))
        }
        if (i % 2 || i === record.length + offset - 1) y += 21
      }
      this.rect(13, y, room, 1, MID)
      y += 12
    } else if (!reply.intro && space >= 3) {
      const previous: string[] = []
      for (let i = history.length - 1; i >= 0; i--) {
        const turn = history[i]
        const lines = wrap((turn.title === 'You' ? '> ' : '') + turn.body, room)
        if (previous.length + lines.length + 1 > space) break
        previous.unshift(...lines, '')
      }
      for (const value of previous) {
        if (value) text(13, y, value)
        y += leading
      }
    }
    if (prompt) {
      text(13, y, fit('> ' + glyphs(prompt), room, monoWidth))
      y += leading
    }
    if (head) {
      label(this, 13, y, fit(glyphs(String(heading)), room), P)
      y += leading
    }
    for (const row of visibleRows) {
      text(13, y, row)
      y += leading
    }
    if (reply.intro && !record?.length && !state.draft && bottom - y > 116) {
      y += 17
      label(this, 13, y, 'Try a command', P)
      y += 24
      for (const example of ['Teach me the Sicilian', 'Daily', 'Flip board']) {
        text(13, y, '> ' + example)
        hit(8, y - 5, monoWidth(example) + 36, 24, 'example:' + example)
        y += 24
      }
    }

    if (busy) {
      const progress = state.progress
      const stage = activity?.stage ?? 'thinking'
      const message = state.preparing
        ? state.mic + (progress === undefined ? '' : '   ' + progress + '%')
        : stage === 'study' && reply.checking
          ? 'Checking ' + reply.checking + '…'
          : (stages[stage] ?? 'Plotting…')
      const hand = (Math.floor(now / 125) * Math.PI) / 4
      this.oval(18, bottom + 8, 7, 7, P)
      this.line(K, 18, bottom + 3, 18, bottom + 8, 18 + 5 * Math.sin(hand), bottom + 8 - 5 * Math.cos(hand))
      text(33, bottom + 3, fit(message, room - 20, monoWidth))
    } else if (line) {
      const moves = line
      const start = w >= 400 || moves.length <= 3 ? 42 : 0
      if (start) label(this, 10, bottom + 11, 'Line', P)
      moves.forEach((san, i) => {
        const x = start + Math.floor(((w - start) * i) / moves.length)
        const end = start + Math.floor(((w - start) * (i + 1)) / moves.length)
        const id = 'ply:' + (i + 1)
        const on = reply.index === i + 1 || state.pressed === id
        if (on) this.rect(x + 1, bottom + 4, end - x - 2, 23, P)
        const caption = fit(String(san), end - x - 5)
        const left = x + Math.floor((end - x - width(caption)) / 2)
        label(this, left, bottom + 10, caption, on ? K : P)
        if (!on) this.rect(left, bottom + 23, width(caption), 1, P)
        hit(x, bottom, end - x, 32, id)
      })
      if (bottom - y >= 21)
        text(
          13,
          y + 4,
          fit(state.context === 'Preview' ? 'Release to return.' : 'Hold to preview. Tap to keep.', room, monoWidth)
        )
    } else if (graph?.length) {
      const scores = graph
      const dx = room / scores.length
      this.rect(13, bottom + 15, room, 1, P)
      scores.forEach((score, i) => {
        const height = Math.min(13, Math.ceil(Math.abs(score) / 36))
        this.rect(
          13 + Math.floor(dx * i),
          bottom + (score >= 0 ? 15 - height : 16),
          Math.max(1, Math.floor(dx)),
          height,
          MID
        )
      })
      this.rect(13 + Math.floor(((reply.index ?? 0) + 0.5) * dx), bottom + 1, 2, 28, P)
      hit(13, bottom, room, 32, 'graph')
    } else if (footer && room >= 267) {
      text(13, bottom + 3, fit(glyphs(footer), room, monoWidth))
    }
    if (call && !busy && (!line || bottom - y >= 45)) {
      const { stage, legal } = activity ?? {}
      const caption = state.details
        ? tool || 'study_position  ' + stage + (typeof legal === 'number' ? '  ·  ' + legal + ' legal moves' : '')
        : stage === 'failed'
          ? 'Position unverified  >'
          : 'Details  >'
      const sy = line ? bottom - 20 : bottom
      text(13, sy + 3, fit(String(caption), room, monoWidth))
      hit(8, sy - 1, room, 21, 'details')
    }

    this.rect(1, shelf - 2, w - 2, h - shelf + 1, P)
    if (!actions.length && state.busy) label(this, 11, shelf + 10, 'Esc to stop')
    const sizes = actions.map(([caption]) => width(caption) + 17)
    const total = sizes.reduce((sum, size) => sum + size, 0)
    let offset = 0
    actions.forEach(([caption, command], i) => {
      const x = Math.floor(offset)
      offset += total <= w ? sizes[i] + (w - total) / actions.length : w / actions.length
      const end = i === actions.length - 1 ? w : Math.floor(offset)
      push(x, shelf, end - x, caption, command, i === state.focus)
    })
    const end = field.width
    hit(0, field.y, end, field.height, 'focus')
    box(this, 5, field.y + 3, end - 6, 26, false)
    this.editor(state, end, now)
    push(
      end,
      field.y,
      w - end - (state.windowTools ? 15 : 0),
      state.busy && !state.draft ? 'Stop' : 'Send',
      'send',
      false,
      state.focus < 0
    )
  }
}
