import { makeFen } from 'chessops/fen'
import { makeSanAndPlay } from 'chessops/san'
import { parseUci } from 'chessops/util'
import type { Chess } from 'chessops/chess'
import type { NormalMove } from 'chessops/types'
import type { Game } from './game.ts'

// A client owns one isolated UCI process. Never transfer names, chat, PGNs
// or network handles to it. A killed search cannot answer a later request.
export interface Transport {
  send(command: string): void
  close(): void
}
export type Launch = (line: (value: string) => void, fail: () => void) => Transport
export type Analysis = {
  move: NormalMove
  line: string[]
  depth: number
  score: number // pawns in hundredths, from the side to move
  mate?: number
}
type Search = { nodes?: number; skill?: number; signal?: AbortSignal }

export function continuation(position: Chess, uci: string[]) {
  const board = position.clone()
  let first: NormalMove | undefined
  const line: string[] = []
  for (const token of uci.slice(0, 6)) {
    const move = parseUci(token)
    if (!move || !('from' in move) || !board.isLegal(move)) return
    first ??= move
    line.push(makeSanAndPlay(board, move))
  }
  if (first) return { move: first, line }
}

export class Engine {
  private launch: Launch
  private transport?: Transport
  private queue = Promise.resolve()
  private generation = 0
  private receive?: (s: string) => void
  private cancel?: () => void
  private idle?: ReturnType<typeof setTimeout>

  constructor(launch: Launch) {
    this.launch = launch
  }

  close() {
    ++this.generation
    this.cancel?.()
    clearTimeout(this.idle)
    this.transport?.close()
    this.transport = undefined
  }

  search(position: Chess, config: Search = {}) {
    const board = position.clone()
    const generation = this.generation
    const next = this.queue.then(() => {
      if (generation !== this.generation || config.signal?.aborted || board.isEnd()) return
      return this.run(board, config)
    })
    this.queue = next.then(
      () => {},
      () => this.close()
    )
    return next.catch(() => undefined)
  }

  private run(board: Chess, { nodes = 12000, skill = 20, signal }: Search) {
    return new Promise<Analysis | undefined>((resolve) => {
      clearTimeout(this.idle)
      const stop = () => this.close()
      const timeout = setTimeout(stop, 12000)
      const finish = (result?: Analysis) => {
        clearTimeout(timeout)
        signal?.removeEventListener('abort', stop)
        this.receive = this.cancel = undefined
        this.idle = setTimeout(stop, 60000)
        this.idle.unref?.()
        resolve(result)
      }
      this.cancel = () => finish()
      signal?.addEventListener('abort', stop, { once: true })
      let pv: Analysis | undefined
      const begin = () => {
        this.transport!.send('setoption name Skill Level value ' + skill)
        this.transport!.send('position fen ' + makeFen(board.toSetup()))
        this.transport!.send('go nodes ' + nodes)
      }
      this.receive = (line) => {
        if (line === 'uciok') return begin()
        if (line.startsWith('bestmove ')) {
          const best = line.split(' ')[1]
          const choice = continuation(board, [best])
          // Limited strength can play a different move than its principal line.
          if (!choice) return finish()
          // A node cutoff can revise bestmove with an unfinished bound.
          // Score only a complete PV. Weakened opponents still get their
          // deliberately suboptimal choice, without inheriting its score.
          if (pv && (skill === 20 || pv.line[0] === choice.line[0])) return finish(pv)
          return finish({ ...choice, depth: 0, score: 0 })
        }
        const match = /^info depth (\d+) .*?multipv 1 score (cp|mate) (-?\d+) .*? pv (.*)$/.exec(line)
        if (!match || /bound /.test(line)) return
        const moves = continuation(board, match[4].split(' '))
        if (!moves) return
        const mate = match[2] === 'mate' ? +match[3] : undefined
        pv = { ...moves, depth: +match[1], score: mate ? Math.sign(mate) * (30000 - Math.abs(mate)) : +match[3], mate }
      }
      if (this.transport) return begin()
      const token = this.generation
      this.transport = this.launch(
        (s) => {
          if (token === this.generation) this.receive?.(s.trim())
        },
        () => {
          if (token === this.generation) stop()
        }
      )
      this.transport.send('uci')
    })
  }
}

export function playerSkill(depth: number, results: string[], side: 'white' | 'black') {
  // Adjust only within the chosen band. No claim of a human Elo equivalent.
  const won = side === 'white' ? '1-0' : '0-1'
  const trend = results.slice(0, 4).reduce((n, score) => n + (score === won ? 1 : score === '1/2-1/2' ? 0 : -1), 0)
  return Math.min(20, Math.max(0, (depth === 2 ? 4 : 16) + trend))
}

// Evaluate both sides of every decision. Compare in the mover's frame of
// reference. Search the selected position again at a larger node budget.
export async function turningPoint(engine: Engine, game: Game, signal: AbortSignal, side?: 'white' | 'black') {
  const history = game.history.slice()
  const final = game.pos.clone()
  const scores: number[] = []
  let selected = -1,
    loss = -Infinity
  for (let i = 0; i <= history.length; i++) {
    if (signal.aborted) return
    const pos = history[i]?.pos ?? final
    const result = pos.outcome()
    if (result) scores.push(result.winner ? -30000 : 0)
    else {
      const value = await engine.search(pos, { nodes: 1400, signal })
      if (!value?.depth) return
      scores.push(value.score)
    }
    const prior = history[i - 1]
    if (!prior || (side && prior.pos.turn !== side)) continue
    const swing = scores[i - 1] + scores[i]
    if (swing > loss) {
      loss = swing
      selected = i - 1
    }
  }
  if (selected < 0) return
  const best = await engine.search(history[selected].pos, { nodes: 30000, signal })
  if (!best?.depth || signal.aborted) return
  return {
    index: selected,
    best,
    loss,
    scores: scores.map((score, i) => ((history[i]?.pos ?? final).turn === 'white' ? score : -score)),
  }
}
