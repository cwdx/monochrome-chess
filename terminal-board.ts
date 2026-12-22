import { makeSquare, makeUci, opposite, roleToChar } from 'chessops/util'
import type { Color } from 'chessops/types'
import { center, paint, text, type Frame, type Rect } from 'tui'
import { sequence } from './animation.ts'
import { moveNumber } from './companion/study.ts'
import { FicsGame } from './fics-game.ts'
import type { Game } from './game.ts'
import { orient } from './projection.ts'

type Options = {
  both?: boolean
  cursor?: boolean
  arrows?: { from: number; to: number }[]
  markers?: boolean
  record?: boolean
}

function marks(game: Game, options: Options) {
  const { pos, selected, premove } = game
  const last = game.history.at(-1)
  const actor = options.markers !== false && last && !premove ? sequence(last, false).actor : undefined
  const check = pos.isCheck() ? pos.board.kingOf(pos.turn) : undefined
  const targets = selected === undefined ? [] : game.destinations(selected)
  return (square: number) => {
    const piece = pos.board.get(square)
    const target = targets.includes(square)
    const symbol = piece ? roleToChar(piece.role) : target ? '*' : '.'
    const glyph = piece?.color === 'white' ? symbol.toUpperCase() : symbol
    const cursor = options.cursor && square === game.cursor
    let sides = '  '
    if (square === selected) sides = '[]'
    else if (cursor) sides = '><'
    else if (square === check) sides = '!!'
    else if (target && selected !== undefined && game.isCapture(selected, square)) sides = 'xx'
    else if (square === premove?.from || square === premove?.to) sides = '{}'
    else if (options.arrows?.some((a) => a.from === square)) sides = ' >'
    else if (options.arrows?.some((a) => a.to === square)) sides = '> '
    else if (square === actor?.from || square === actor?.to) sides = '()'
    return { value: sides[0] + glyph + sides[1], bold: !!piece || target, underline: cursor || square === check }
  }
}

function status(game: Game, width: number, cursor?: boolean) {
  const online = game instanceof FicsGame ? game : undefined
  const result = game.result()
  if (result) return result.title + ' - ' + result.detail
  if (online && !['playing', 'watching'].includes(online.phase))
    return online.message.replaceAll('…', '...').replaceAll('·', '-')
  const side = game.pos.turn === 'white' ? 'White' : 'Black'
  let turn = side + ' to move'
  if (game.mode === 'CPU' && game.cpuSide === game.pos.turn) turn = 'Plotting...'
  if (online?.phase === 'watching') turn = 'Watching #' + online.id
  if (online?.phase === 'playing') turn = online.side === game.pos.turn ? 'Your move' : 'Opponent to move'
  if (online?.awaitingMove) turn = 'Confirming move...'
  if (online?.drawOffered) turn = 'Draw offered'
  if (game.pos.isCheck()) turn = side + ' in check'
  if (online?.paused) turn = 'Paused · ' + turn
  else if (online?.phase === 'watching' && online.partial) turn += ' (partial)'
  const labels = [turn]
  const last = game.history.at(-1)
  if (game.premove) labels.unshift('Queued ' + makeUci(game.premove))
  if (game.selected !== undefined) labels.push('From ' + makeSquare(game.selected))
  if (cursor) labels.push(makeSquare(game.cursor))
  if (last) labels.push(moveNumber(last))
  if (online)
    labels.push(online.matchControl, online.matchRated === undefined ? '' : online.matchRated ? 'Rated' : 'Unrated')
  return labels.reduce((line, part) => (part && line.length + part.length + 3 <= width ? line + '   ' + part : line))
}

function record(f: Frame, game: Game, area: Rect) {
  const { x, y, rows, columns } = area
  text(f, x, y, ' Move record'.padEnd(columns), { inverse: true })
  text(f, x + 5, y + 1, 'White    Black', { bold: true })
  const history = game.history.slice(-2 * (rows - 3))
  let row = y + 2
  for (let i = 0; i < history.length; i++) {
    const { pos, san } = history[i]
    if (pos.turn === 'white' || !i) {
      text(f, x, row, (pos.fullmoves + '.').padStart(4))
    }
    text(f, x + (pos.turn === 'white' ? 5 : 14), row, san)
    if (pos.turn === 'black') row++
  }
  if (row + 7 < y + rows) {
    const key = [
      '> <  Cursor',
      '[ ]  Selected',
      ' *   Legal move',
      'x x  Capture',
      '( )  Last move',
      '{ }  Queued move',
    ]
    key.forEach((line, i) => text(f, x, y + rows - key.length + i, line))
  }
}

// Use the same row edges for ink and hit testing. When two full boards
// cannot fit even stacked, use one mark per square beside each piece.
export function drawTerminalBoard(f: Frame, rect: Rect, game: Game, options: Options = {}) {
  const { columns, rows } = rect
  if (columns < 28 || rows < 12) {
    text(f, rect.x, rect.y, 'Enlarge board to 28 x 12.', undefined, rect)
    return () => undefined
  }
  const across = options.both && (columns >= 57 || (columns >= 37 && rows < 22)) ? 2 : 1
  const down = options.both && across === 1 && rows >= 22 ? 2 : 1
  const pair = across * down === 2
  const pane = Math.floor((columns - across + 1) / across)
  const available = Math.floor((rows - 3 - (down - 1)) / down)
  const height = Math.min(4, Math.floor((available - 1) / 8), Math.floor((pane - 4) / 16) + 1)
  const topFiles = available > height * 8 + 1 ? 1 : 0
  const boardRows = height * 8 + topFiles + 1
  const boardWidth = Math.min(pane, (height * 2 + 2) * 8 + 4)
  const compact = boardWidth < 28
  const width = boardWidth * across + across - 1
  const sidebar = !pair && options.record !== false && columns >= width + 25 ? 25 : 0
  const box = center(rect, width + sidebar, boardRows * down + down - 1 + 3)
  const { x, y } = box
  const bottom = y + box.rows - 1
  const online =
    game instanceof FicsGame && (game.interrupted || ['playing', 'watching', 'ended'].includes(game.phase))
      ? game
      : undefined
  const clocks = game.clocks()
  function player(side: Color, row: number) {
    const active = game.pos.turn === side && (!(game instanceof FicsGame) || !!clocks)
    const name = online?.[side] ?? (game.mode === 'CPU' ? (game.cpuSide === side ? 'The Vizier' : 'You') : '')
    const rating = side === 'white' ? online?.whiteRating : online?.blackRating
    const time = clocks ? '  ' + clocks[side] : ''
    const tail = (rating ? ' ' + rating : '') + time
    const color = side === 'white' ? 'WHITE' : 'black'
    const tag = (active ? '>' : ' ') + (name.length + tail.length + 9 <= width ? ' ' + color + '  ' : color[0] + ' ')
    const room = width - tag.length - tail.length
    const label = name.length > room ? name.slice(0, room - 1) + '~' : name
    text(f, x, row, tag + label.padEnd(room) + tail, { bold: active })
  }
  const near = game.flip ? 'black' : 'white'
  player(opposite(near), y)
  player(near, bottom - 1)
  const label = status(game, width, options.cursor).slice(0, width)
  text(f, x + ((width - label.length) >> 1), bottom, label)
  if (sidebar) record(f, game, { x: x + width + 3, y, columns: sidebar - 3, rows: box.rows })

  const mark = marks(game, options)
  const cells: { x: number; y: number; columns: number; square: number }[] = []
  for (let view = 0; view < across * down; view++) {
    const flat = pair ? view === 1 : game.flat
    const left = x + (view % across) * (boardWidth + 1)
    const top = y + 1 + topFiles + Math.floor(view / across) * (boardRows + 1)
    for (let r = 0; r < 8; r++) {
      const span = flat ? 8 * Math.floor((boardWidth - 2) / 8) : boardWidth - 2
      const taper = flat ? 0 : Math.round((Math.min(span - (compact ? 16 : 24), span / 4) * (7 - r)) / 7)
      const edge = (file: number) => left + Math.round((boardWidth - span + taper) / 2 + (file * (span - taper)) / 8)
      const row = top + r * height
      const mid = row + ((height - 1) >> 1)
      const rank = String(game.flip ? r + 1 : 8 - r)
      text(f, left, mid, rank)
      if (!compact) text(f, left + boardWidth - 1, mid, rank)
      for (let i = 0; i < 8; i++) {
        const square = orient((7 - r) * 8 + i, game.flip)
        const cell = { x: edge(i), y: row, columns: edge(i + 1) - edge(i), rows: height, square }
        cells.push(cell)
        const { value, bold, underline } = mark(square)
        const middle = cell.x + (cell.columns >> 1)
        const inverse = (i + r) % 2 === 0
        if (inverse) paint(f, cell, { inverse })
        text(f, middle - 1, mid, cell.columns === 2 ? value.slice(0, 2) : value, { inverse, bold, underline })
        const file = makeSquare(square)[0]
        if (r === 0 && topFiles) text(f, middle, top - 1, file)
        if (r === 7) text(f, middle, row + height, file)
      }
    }
  }
  return (px: number, py: number) =>
    cells.find((c) => px >= c.x && px < c.x + c.columns && py >= c.y && py < c.y + height)?.square
}
