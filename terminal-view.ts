import { createTextEditing, text, truncate, widthOf, type Frame, type Key } from 'tui'
import type { Desk } from './companion/desk.ts'
import { FicsGame } from './fics-game.ts'
import type { Game } from './game.ts'
import type { Replay } from './replay.ts'
import type { Table } from './table.ts'
import { MenuBar } from './menu.ts'
import { drawTerminalBoard } from './terminal-board.ts'
import { terminalDesk, terminalDeskKey } from './terminal-desk.ts'
import { TerminalMenu } from './terminal-menu.ts'
import { paintIntro, introTick } from './intro.ts'
import { Surface } from './ink.ts'

function bar(f: Frame, y: number, value: string) {
  const { columns } = f.rect
  text(f, 0, y, truncate(value, columns, '').padEnd(columns), { inverse: true })
}

// Sample the same pawn, king and flying crown at character-cell resolution.
// Keep the title and skip affordance as real text at every size.
function titleFrame(columns: number, rows: number, since: number) {
  const surface = new Surface(512, 342)
  surface.bits.fill(1)
  paintIntro(surface, since)
  const ramp = ' .:+=*#%@'
  const lines: string[] = []
  for (let y = 0; y < rows; y++) {
    let line = ''
    const top = Math.floor(100 + (y * 190) / rows)
    const bottom = Math.floor(100 + ((y + 1) * 190) / rows)
    for (let x = 0; x < columns; x++) {
      const left = Math.floor((x * 512) / columns)
      const right = Math.floor(((x + 1) * 512) / columns)
      let ink = 0
      for (let r = top; r < bottom; r++) for (let c = left; c < right; c++) ink += 1 - surface.bits[r * 512 + c]
      line += ramp[Math.round((ink * (ramp.length - 1)) / ((bottom - top) * (right - left)))]
    }
    lines.push(line)
  }
  return lines
}

type Input = { label: string; value: string; cursor: number; submit: (value: string) => void }

export class TerminalView {
  menu: MenuBar
  private choices: TerminalMenu
  private desk: Desk
  private forceText: boolean
  private keyboardMenu = false
  private dialog?: { x: number; y: number }
  private hit?: (x: number, y: number) => number | undefined
  private editor = createTextEditing()
  private input?: Input
  private title?: { key: string; lines: string[] }

  constructor(table: Table, game: Game, desk: Desk, forceText = false) {
    this.menu = new MenuBar(table)
    this.choices = new TerminalMenu(this.menu, game, desk)
    this.desk = desk
    this.forceText = forceText
  }

  prompt(label: string, submit: Input['submit']) {
    this.input = { label, submit, value: '', cursor: 0 }
  }

  useText(f: Frame) {
    if (!this.menu.sheet && this.menu.open < 0) this.keyboardMenu = false
    return this.forceText || !f.graphics || this.keyboardMenu || !!this.input
  }

  // Menu, input and desk are mutually exclusive. In graphics terminals Tab
  // temporarily presents a keyboard menu, retaining the same board session.
  key(key: Key, f: Frame) {
    const field = this.input
    if (field) {
      if (key.base === 'escape' || key.base === 'enter') {
        this.input = undefined
        if (key.base === 'enter') field.submit(field.value.trim())
      } else {
        const input = key.name === 'paste' ? { ...key, text: key.text.replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ') } : key
        const edit = this.editor.edit(field, input)
        if (edit && edit.value.length <= 1024) Object.assign(field, edit)
      }
      return ''
    }
    if (!this.menu.sheet && this.menu.open < 0) {
      if (this.desk.open && this.desk.state.focused) {
        terminalDeskKey(this.desk, key)
        return ''
      }
      if (key.base === '/') {
        this.desk.toggle(true)
        this.desk.state.focused = true
        return ''
      }
    }
    if (key.ctrl || key.alt) return
    if (key.base === 'tab' || key.base === 'w' || this.useText(f)) {
      if (key.base === 'tab') this.keyboardMenu = true
      return this.choices.key(key.base)
    }
  }

  pointer(x: number, y: number, press: boolean) {
    if (this.input) return ''
    if (this.dialog) return press ? (this.choices.click(y - this.dialog.y, x - this.dialog.x) ?? '') : ''
    if (press && y === 0 && this.hit?.(x, y) === undefined) return this.choices.key('tab') ?? ''
    return this.hit?.(x, y)
  }

  draw(f: Frame, cursor: boolean, opening?: number, replay?: Replay) {
    const { rows, columns } = f.rect
    const { desk, menu } = this
    const { prefs, notice } = menu.table
    this.dialog = this.hit = undefined
    if (rows < 1 || columns < 1) return
    if (opening !== undefined) {
      const w = Math.min(columns, 144),
        h = Math.max(1, Math.min(rows - 5, Math.round(w * 0.2)))
      const key = w + '/' + h + '/' + Math.max(-1, Math.floor(opening / introTick))
      if (this.title?.key !== key) this.title = { key, lines: titleFrame(w, h, opening) }
      const top = Math.max(0, (rows - h - 4) >> 1)
      const center = (value: string, y: number) => text(f, Math.max(0, (columns - value.length) >> 1), y, value)
      center('ChessDuel 64', top)
      center('A bit medieval.', top + 1)
      this.title.lines.forEach((line, i) => center(line, top + i + 2))
      center(
        opening < 0 ? 'Starts in ' + Math.ceil(-opening / 1000) + 's    Esc skip' : 'Any key skips',
        Math.min(rows - 1, top + h + 3)
      )
      return
    }
    this.title = undefined
    if (this.input) {
      const { label, value, cursor } = this.input
      bar(f, 0, label)
      const before = value.slice(0, cursor)
      const tail = before.slice(-columns)
      text(f, 0, 2, tail.slice(Math.max(0, widthOf(tail) - columns + 1)) + '|' + value.slice(cursor))
      text(f, 0, 4, 'Enter confirm   Esc cancel')
      text(f, 0, 5, 'Leave empty to read clipboard.')
      return
    }

    const w = Math.min(columns, 90)
    const panel = !replay && this.choices.lines(w, rows)
    if (panel) {
      const x = (columns - w) >> 1,
        y = Math.max(0, (rows - panel.length) >> 1)
      this.dialog = { x, y }
      panel.forEach((line, i) => text(f, x, y + i, line.padEnd(w), { inverse: !i || line.startsWith('> '), bold: !i }))
      return
    }
    const compact = rows < 18 && desk.open && columns < (prefs.both ? 94 : 72)
    const header = !compact && rows >= 14 ? 1 : 0
    const footer = !compact && rows >= 15 ? 1 : 0
    const height = rows - header - footer
    const open = desk.open && !replay && (desk.state.focused || height >= 16 || columns >= 94)
    const side = open && columns >= (prefs.both ? 94 : 72) ? Math.min(54, Math.floor(columns * 0.43)) : 0
    const below = open && !side ? Math.min(9, Math.max(4, height - 12)) : 0
    const hideBoard = below && height - below < 12
    if (header)
      bar(
        f,
        0,
        ' ChessDuel 64    ' +
          (replay ? replay.heading : 'Tab Menu   / Vizier' + (columns >= 64 ? '   G Live Blitz   A Account' : ''))
      )
    if (!hideBoard) {
      const current = desk.board
      const board = replay ? replay.textBoard(f.time) : current instanceof FicsGame ? current.rewound ?? current : current
      this.hit = drawTerminalBoard(f, { x: 0, y: header, columns: columns - side, rows: height - below }, board, {
        both: !replay && prefs.both,
        cursor: !replay && !desk.study && cursor,
        markers: prefs.markers,
        record: prefs.record && !open,
        arrows: replay ? [] : desk.arrows,
      })
    }
    if (open) {
      const x = side ? columns - side + 1 : 0
      const y = side || hideBoard ? header : rows - footer - below
      terminalDesk(desk, columns - x, rows - footer - y).forEach((line, i) =>
        text(f, x, y + i, line, { bold: i === 0, inverse: line.startsWith('> ') })
      )
    }
    if (footer) {
      const controls = desk.state.focused
        ? 'Tab choices   Esc board'
        : columns < 60
          ? 'Arrows  Enter  ? Help  Q Quit'
          : 'Arrows move   Enter select   W Watch   ? Help   Q Quit'
      const watching = desk.board instanceof FicsGame && desk.board.phase === 'watching' && !desk.state.focused
      const nav = watching ? 'Left/right step   Esc live   W stop' : controls
      bar(f, rows - 1, ' ' + (replay ? replay.controls : notice || nav))
    }
  }
}
