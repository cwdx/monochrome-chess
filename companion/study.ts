import { makeSan, parseSan } from 'chessops/san'
import { Game, computer, evaluate } from '../game.ts'

const book = [
  ['e4', "King's Pawn"], ['d4', "Queen's Pawn"], ['c4', 'English'], ['Nf3', 'Reti'],
  ['e4 c5', 'Sicilian Defence'], ['e4 e6', 'French Defence'], ['e4 c6', 'Caro-Kann'],
  ['e4 d5', 'Scandinavian'], ['d4 d5 c4', "Queen's Gambit"], ['d4 Nf6 c4 g6', "King's Indian setup"],
  ['e4 e5', 'Open Game'], ['e4 e5 Nf3 Nc6 Bb5', 'Ruy Lopez'], ['e4 e5 Nf3 Nc6 Bc4', 'Italian Game'],
  ['e4 e5 Nf3 Nc6 d4', 'Scotch Game'], ['e4 e5 f4', "King's Gambit"],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4', 'Open Sicilian'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'Sicilian, Najdorf'],
  ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'Sicilian, Dragon'],
]

export function opening(g: Game) {
  const record = g.history.map(e => e.san).join(' ') + ' '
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

const puzzles = ['f3 e5 g4', 'e4 e5 Bc4 Nc6 Qh5 Nf6', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7']

function playLine(g: Game, line: string) {
  for (const san of line.split(' ')) {
    const move = parseSan(g.pos, san)
    if (!move || !('from' in move) || !g.play(move)) throw new Error('Bad lesson move ' + san)
  }
}

export function balance(g: Game) {
  const outcome = g.pos.outcome()
  return outcome ? outcome.winner === 'white' ? 1000 : outcome.winner ? -1000 : 0 :
    (g.pos.turn === 'white' ? 1 : -1) * evaluate(g.pos)
}

// Review, puzzles and demonstrations never mutate the game or its recovery log.
export class Study {
  game = new Game()
  index = 0
  scores: number[] = []
  kind: 'Review' | 'Variation' | 'Sicilian' | 'Puzzle'
  private source: Game
  constructor(kind: Study['kind'], current: Game, n = 0, variation?: string[]) {
    this.kind = kind
    const g = this.source = new Game()
    g.mode = '2P'
    if (kind === 'Sicilian') playLine(g, 'e4 c5 Nf3 d6 d4 cxd4 Nxd4')
    if (kind === 'Puzzle') playLine(g, puzzles[n % puzzles.length])
    if (kind === 'Variation') {
      g.pos = current.pos.clone()
      if (variation) playLine(g, variation.join(' '))
      else for (let i = 0; i < 4; i++) {
        const m = computer(g.pos, 2)
        if (!m || !g.play(m)) break
      }
    }
    if (kind === 'Review') this.source = current
    this.go(kind === 'Review' || kind === 'Puzzle' ? this.length : 1)
    if (kind === 'Review') {
      this.scores = current.history.map(({ pos }) => (pos.turn === 'white' ? 1 : -1) * evaluate(pos))
      this.scores.push(balance(current))
    }
  }

  get line() { return this.source.history.map(m => m.san) }
  get length() { return this.source.history.length }
  go(index: number) {
    this.index = Math.max(0, Math.min(this.length, index))
    this.game.mode = '2P'
    this.game.pos = (this.source.history[this.index]?.pos ?? this.source.pos).clone()
    this.game.history = this.source.history.slice(0, this.index)
    this.game.clearInput()
  }
  get caption() {
    if (this.kind === 'Puzzle') return this.solved ? 'Checkmate. Well played!' : this.game.pos.turn + ' to play. Find mate in one.'
    const entry = this.game.history.at(-1)
    if (!entry) return 'Starting position'
    const prefix = entry.san + '   '
    if (this.kind === 'Sicilian') return prefix + lessons[this.index - 1]
    const score = balance(this.game)
    const mark = (score >= 0 ? '+' : '') + (score / 100).toFixed(2)
    if (this.kind === 'Variation') return prefix + 'Line balance ' + mark
    const best = computer(entry.pos, 2)
    const alt = best && makeSan(entry.pos, best)
    return prefix + 'Balance ' + mark + (alt && alt !== entry.san ? '   Try ' + alt + ' instead.' : '')
  }
  get solved() { return this.game.pos.isCheckmate() }
}
