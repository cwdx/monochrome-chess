import { Chess } from 'chessops/chess'
import { parseFen } from 'chessops/fen'
import { parseSquare, roleToChar } from 'chessops/util'
import type { SquareName } from 'chessops/types'
import { attackers, cue, defenders } from './encounters.ts'
import { Game } from './game.ts'

// Each study plays a capture on d5. The final position places the
// duel among other pieces to check overlap and perspective.
export const samples: [string, SquareName][] = [
  ['k7/8/8/3p4/4P3/8/8/6K1', 'e4'],
  ['k7/8/8/3p4/5N2/8/8/6K1', 'f4'],
  ['k7/8/8/3p4/8/1B6/8/6K1', 'b3'],
  ['k7/8/8/3p4/8/8/3R4/6K1', 'd2'],
  ['k7/8/8/3p4/8/5Q2/8/6K1', 'f3'],
  ['k7/8/8/3p4/4K3/8/8/8', 'e4'],
  ['r1bqk2r/p1p2ppp/2p2n2/3p4/1b2P3/2NN4/PPP2PPP/R1BQK2R', 'e4'],
]

export const pairCount = attackers.length * defenders.length
export function encounter(index: number) {
  const row = Math.floor(index / defenders.length)
  const role = attackers[row]
  const victim = defenders[index % defenders.length]
  const [board, from] = samples[row]
  // A reserve pawn keeps KxB and KxN legal in the standalone studies.
  const fen = board.replace('3p4', '3' + roleToChar(victim) + '4').replace('k7/8/', 'k7/7p/') + ' w - - 0 1'
  const game = new Game()
  game.mode = '2P'
  game.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  if (!game.play({ from: parseSquare(from), to: parseSquare('d5') })) throw new Error('Illegal capture study')
  const label = role[0].toUpperCase() + role.slice(1) + ' takes ' + victim
  return { game, label, title: cue(role, victim)![0] }
}
