import { makeSquare } from 'chessops/util'
import type { Entry } from './library.ts'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'

export function appointment(g: Game) {
  // An optional aside in About. Never interrupt a result with it.
  return g.mode === 'CPU' && g.depth > 1 && g.history.length <= 8 && g.pos.isCheckmate() && g.pos.turn !== g.cpuSide
}

// The saved games are the collection. Deleting a game removes its title
// unless another game qualifies. The secret appointment lasts one sitting.
export function courtTitles(games: Entry[], groom: boolean) {
  const titles = [
    games.some(g => g.star) ? 'Royal Archivist' : 'Star a game',
    games.some(g => g.score === '1/2-1/2') ? 'Keeper of the Peace' : 'Draw a game',
    games.some(g => g.board.moves.length >= 100) ? 'Minister of Overtime' : 'Reach move 50',
    games.some(g => g.board.moves.some(m => m.endsWith('n'))) ? 'Master of the Stables' : 'Promote to a knight',
    games.some(g => (g.white === 'The Vizier' && g.score === '0-1') ||
      (g.black === 'The Vizier' && g.score === '1-0')) ? 'Inspector of Plots' : 'Defeat The Vizier',
  ]
  if (groom) titles.push('Groom of the Stool')
  return titles
}

export function remark(g: Game) {
  const last = g.history.at(-1)
  if (!last || g.mode === 'FICS' || g.result()) return
  const { pos, move, san } = last
  if (move.promotion === 'queen') return 'A PEASANT IS NOW A QUEEN!'
  if (move.promotion) return 'A PROMOTION!  The pay is unchanged.'
  if (pos.board.get(move.to)?.role === 'queen') return 'THE QUEEN!  Clear her diary.'
  if (san.startsWith('O-O')) return 'Hiding. Very wise. We shall call it castling.'
  if (san.endsWith('+') && g.history.length % 3 === 0 && (g.mode !== 'CPU' || pos.turn === g.cpuSide))
    return 'Check, sire. A change of address?'
}

export function verdict(g: Game) {
  if (g.pos.isStalemate()) return 'NOBODY WINS!  How very diplomatic.'
  if (g.mode === 'CPU' && g.pos.isCheckmate())
    return g.pos.turn === g.cpuSide
      ? 'LONG LIVE THE KING!  I had another speech.'
      : 'THE KING IS DEAD!  Is this throne taken?'
  if (g.result()?.detail === 'Checkmate') return 'Long live the king. Briefly.'
  return ''
}

export function describe(g: Game) {
  const last = g.history.at(-1)?.san
  const turn = g.pos.turn === 'white' ? 'White' : 'Black'
  const lines = []
  if (last) lines.push('Last move ' + last + '.')
  const result = g.result()
  if (result) return result.title + '. ' + result.detail
  const message = g.status()
  if (g instanceof FicsGame) {
    lines.push(g.premove ? 'Premove queued. Escape to cancel.' : (message ?? 'Your move.'))
    if (g.phase === 'watching' || g.phase === 'playing') {
      lines.push(
        [
          'White',
          g.white,
          g.whiteRating,
          'Black',
          g.black,
          g.blackRating,
          g.matchControl,
          g.matchType,
          g.matchRated === undefined ? '' : g.matchRated ? 'Rated' : 'Unrated',
        ]
          .filter(Boolean)
          .join(' ') + '.'
      )
    } else if (g.registered) {
      for (const row of g.myRatings) lines.push(row.category + ' ' + row.rating + '.')
    }
  } else lines.push(turn + (g.pos.isCheck() ? ' in check.' : ' to move.'))
  if (g.promotion) lines.push('Promote. Q queen, R rook, B bishop, N knight. Escape cancels.')
  else {
    const sq = g.selected ?? g.cursor
    const piece = g.pos.board.get(sq)
    lines.push(makeSquare(g.cursor) + '.', piece ? piece.color + ' ' + piece.role : 'Empty')
    if (g.selected !== undefined)
      lines.push(
        'on ' + makeSquare(sq) + ' selected. Destinations ' + (g.destinations(sq).map(makeSquare).join(', ') || 'none')
      )
  }
  return lines.join(' ')
}
