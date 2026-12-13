import type { SquareName } from 'chessops/types'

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
