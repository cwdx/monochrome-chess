import { positions } from './positions.ts'
import { restoreBoard } from '../recovery.ts'
import { makeSan, parseSan } from 'chessops/san'
import { makeSquare } from 'chessops/util'
import { kingAttacks } from 'chessops/attacks'
import { Game, computer, evaluate, moves } from '../game.ts'
import { shareMetadata } from '../library.ts'

const book = [
  ['e4', "King's Pawn"],
  ['d4', "Queen's Pawn"],
  ['c4', 'English'],
  ['Nf3', 'Reti'],
  ['e4 c5', 'Sicilian Defence'],
  ['e4 e6', 'French Defence'],
  ['e4 c6', 'Caro-Kann'],
  ['e4 d5', 'Scandinavian'],
  ['d4 d5 c4', "Queen's Gambit"],
  ['d4 Nf6 c4 g6', "King's Indian setup"],
  ['e4 e5', 'Open Game'],
  ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez'],
  ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'],
  ['e4 e5 f4', "King's Gambit"],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4', 'Open Sicilian'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian, Najdorf'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Sicilian, Dragon'],
]

export function opening(g: Game) {
  const record = g.history.map((e) => e.san).join(' ') + ' '
  return book.filter(([line]) => record.startsWith(line + ' ')).sort(([a], [b]) => b.length - a.length)[0]
}

const lessons = [
  'White takes space and opens the light bishop.',
  'Black replies on the flank, contesting d4.',
  'Develop the knight to support d4.',
  'Black controls e5 and opens the c8 bishop.',
  'White challenges the centre.',
  'The c-pawn trades for a central pawn.',
  'The knight takes the centre. Black has a half-open c-file.',
]

export const lessonsByOpening = [
  { title: 'Open Sicilian', moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4', notes: lessons },
  {
    title: 'Italian Game',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4',
    notes: [
      'Open the centre and the bishop.',
      'Meet White in the centre.',
      'Attack e5.',
      'Defend e5 with a knight.',
      'The bishop eyes f7.',
      'Black points at f2.',
      'Prepare d4 with a pawn behind it.',
      'Attack e4 before White settles in.',
      'Open the centre with tempo on the bishop.',
    ],
  },
  {
    title: "Queen's Gambit",
    moves: 'd4 d5 c4 e6 Nc3 Nf6 Bg5',
    notes: [
      'Take space with a protected pawn.',
      'Stop e4 for now.',
      'Offer a wing pawn to distract the centre pawn.',
      'Hold d5. The light bishop must wait.',
      'Add pressure to d5.',
      'Bring another defender to d5.',
      'Pin the knight to the queen.',
    ],
  },
  {
    title: 'Caro-Kann',
    moves: 'e4 c6 d4 d5 e5 Bf5 Nf3 e6',
    notes: [
      'Claim the centre.',
      'Prepare d5.',
      'Two pawns take space.',
      'Challenge e4.',
      'Push past and control d6 and f6.',
      'Develop the bishop before closing its door.',
      'Reinforce d4 and e5.',
      'Secure d5. The bishop is already outside.',
    ],
  },
  {
    title: 'French Defence',
    moves: 'e4 e6 d4 d5 e5 c5 c3 Nc6',
    notes: [
      'Claim the centre.',
      'Prepare d5.',
      'Take the space on offer.',
      'Challenge e4.',
      'Close the centre and gain space.',
      'Strike at the base on d4.',
      'Support d4 with another pawn.',
      'Increase the pressure on d4.',
    ],
  },
]

export const puzzles = [
  'f3 e5 g4',
  'e4 e5 Bc4 Nc6 Qh5 Nf6',
  'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7',
  'e4 f6 d4 g5',
  'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4',
  'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6',
  'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2',
  'e4 e5 Nf3 Nc6 Bc4 d6 Nc3 Bg4 Nxe5 Bxd1 Bxf7+ Ke7',
  ...positions,
]

function playLine(g: Game, line: string[]) {
  for (const san of line) {
    const move = parseSan(g.pos, san)
    if (!move || !('from' in move) || !g.play(move)) throw new Error('Illegal continuation')
  }
}

export function copyBoard(source: Game, index = source.history.length, shareHistory = false) {
  const copy = new Game()
  copy.mode = '2P'
  copy.flat = source.flat
  copy.flip = source.flip
  copy.pos = (source.history[index]?.pos ?? source.pos).clone()
  copy.history = source.history.slice(0, index)
  // Undo promotes a history snapshot to the mutable board. Only the
  // read-only study cursor may share these snapshots with its own record.
  if (!shareHistory)
    copy.history = copy.history.map(({ pos, move, san }) => ({ pos: pos.clone(), move: { ...move }, san }))
  shareMetadata(source, copy)
  return copy
}

export function moveNumber(entry?: Game['history'][number]) {
  return entry ? entry.pos.fullmoves + (entry.pos.turn === 'white' ? '.' : '...') + entry.san : 'Start'
}

export function checkArrows(pos: Game['pos']) {
  const { king, checkers } = pos.ctx()
  return king === undefined ? [] : [...checkers].map((from) => ({ from, to: king }))
}

// Check the terminal state before trusting positional heuristics. This scan
// is local to the selected ply, not the complete game on every redraw.
export function mateInOne(pos: Game['pos']) {
  if (pos.isEnd()) return
  for (const move of moves(pos)) {
    const next = pos.clone()
    next.play(move)
    if (!next.isCheckmate()) continue
    const san = makeSan(pos, move)
    const arrows = checkArrows(next)
    const { from, to } = arrows[0]
    const support = next.kingAttackers(from, pos.turn, next.board.occupied).first()
    // A protected checking piece next to the king is a useful exception.
    // Show the two lines converging on the mating square before the move.
    if (move.to === from && support !== undefined && kingAttacks(to).has(from)) {
      const defender = next.board.get(support)!.role
      return {
        san,
        arrows: [
          { from: move.from, to: from },
          { from: support, to: from },
        ],
        reason: san + ' works. The ' + defender + ' on ' + makeSquare(support) + ' guards ' + makeSquare(from) + '.',
      }
    }
    return {
      san,
      arrows,
      reason: san + ' checks ' + makeSquare(to) + ' from ' + makeSquare(from) + '. No legal reply.',
    }
  }
}

export function balance(g: Game, mate = !g.status() && !!mateInOne(g.pos)) {
  const outcome = g.pos.outcome()
  if (outcome) return outcome.winner === 'white' ? 1000 : outcome.winner ? -1000 : 0
  if (g.status()) return 0
  return (g.pos.turn === 'white' ? 1 : -1) * (mate ? 1000 : evaluate(g.pos))
}

// A branch carries its original move numbers and full prefix. The
// clickable strip starts at the fork, while a replay uses the whole record.
export class Study {
  game = new Game()
  index = 0
  scores: number[] = []
  kind: 'Review' | 'Variation' | 'Lesson' | 'Puzzle'
  player?: 'white' | 'black'
  record: Game
  start = 0
  lesson = lessonsByOpening[0]
  mateInTwo = false
  // A private rehearsal uses a checked continuation from the player's own game.
  exercise?: { title: string; line: string[]; ply: number }
  mate?: ReturnType<typeof mateInOne>

  constructor(kind: Study['kind'], current: Game, n = 0, variation?: string[]) {
    this.kind = kind
    const g = (this.record = kind === 'Variation' || kind === 'Review' ? copyBoard(current) : new Game())
    g.mode = '2P'
    if (kind === 'Lesson') {
      this.lesson = lessonsByOpening[n % lessonsByOpening.length]
      playLine(g, this.lesson.moves.split(' '))
    }
    if (kind === 'Puzzle') {
      if (n < 0) this.record = copyBoard(current)
      else {
        const setup = puzzles[n % puzzles.length]
        this.mateInTwo = setup.startsWith('2:')
        if (setup.includes('/')) {
          if (!restoreBoard(g, { fen: setup.replace(/^2:/, ''), moves: [] })) throw new Error('Invalid puzzle')
        } else playLine(g, setup.split(' '))
      }
    }
    if (kind === 'Variation') {
      this.start = g.history.length
      if (variation) playLine(g, variation)
      else
        for (let i = 0; i < 4; i++) {
          const m = computer(g.pos, 2)
          if (!m || !g.play(m)) break
        }
    }
    if (kind === 'Review') {
      this.scores = g.history.map(
        ({ pos, san }) => (pos.turn === 'white' ? 1 : -1) * (san.endsWith('#') ? 1000 : evaluate(pos))
      )
      this.scores.push(balance(g))
    }
    this.go(kind === 'Review' || kind === 'Puzzle' ? this.length : this.start + 1)
  }

  get line() {
    return this.record.history.slice(this.start).map((m) => m.san)
  }
  get length() {
    return this.record.history.length
  }
  go(index: number) {
    this.index = Math.max(this.start, Math.min(this.length, Math.trunc(index) || 0))
    this.game = copyBoard(this.record, this.index, true)
    this.mate = this.kind !== 'Puzzle' && !this.game.status() ? mateInOne(this.game.pos) : undefined
    if (this.mate && this.scores.length) this.scores[this.index] = balance(this.game, true)
  }

  get caption() {
    const side = this.game.pos.turn === 'white' ? 'White' : 'Black'
    if (this.exercise) return this.solved ? 'Line complete.' : side + ' to play. ' + this.exercise.title
    if (this.mateInTwo && !this.solved && !this.game.history.length) return side + ' to play. Find mate in two.'
    if (this.kind === 'Puzzle')
      return this.solved ? 'Checkmate. Long live the king. Briefly.' : side + ' to play. Find mate in one.'
    const result = this.game.result()
    if (result) return result.title + '. ' + result.detail + '.'
    if (this.kind === 'Lesson' && this.index > 0) return this.lesson.notes[this.index - 1]
    if (this.mate) return side + ' has mate in one. ' + this.mate.san
    if (!this.index) return side + ' to move.'
    const score = balance(this.game, false)
    const mark = (score >= 0 ? '+' : '') + (score / 100).toFixed(2)
    return side + ' to move. Static balance ' + mark + '.'
  }
  get solved() {
    if (this.exercise) return this.exercise.ply === this.exercise.line.length
    return this.game.pos.isCheckmate()
  }
}
