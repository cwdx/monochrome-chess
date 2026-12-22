import { parseSan } from 'chessops/san'
import { moves, type Game } from '../game.ts'
import { copyBoard, mateInOne, Study } from './study.ts'

export function drill(source: Game, ply: number, line: string[], title: string) {
  if (ply < 0 || ply > source.history.length || !line.length) return
  const practice = new Study('Puzzle', copyBoard(source, ply), -1)
  const check = copyBoard(practice.game)
  for (const san of line) {
    const move = parseSan(check.pos, san)
    if (!move || !('from' in move) || !check.play(move)) return
  }
  practice.exercise = { title, line, ply: 0 }
  return practice
}

// The longest defence still loses. Prefer a reply with the fewest
// available mates so the last move is worth finding.
export function defence(game: Game) {
  let answer
  let fewest = Infinity
  for (const reply of moves(game.pos)) {
    const next = game.pos.clone()
    next.play(reply)
    if (!mateInOne(next)) return
    const count = moves(next).filter((move) => {
      const q = next.clone()
      q.play(move)
      return q.isCheckmate()
    }).length
    if (count < fewest) {
      fewest = count
      answer = reply
    }
  }
  return answer
}

export function firstMove(game: Game) {
  for (const move of moves(game.pos)) {
    const next = copyBoard(game)
    if (next.play(move) && defence(next)) return next.history.at(-1)!.san
  }
}

// The user has just committed one move on the private puzzle board.
export function markAttempt(s: Study) {
  const ex = s.exercise
  if (ex) {
    if (s.game.history.at(-1)?.san !== ex.line[ex.ply]) return false
    ex.ply++
    if (ex.ply < ex.line.length) {
      const move = parseSan(s.game.pos, ex.line[ex.ply])
      if (move && 'from' in move && s.game.play(move)) ex.ply++
    }
    return true
  }
  if (s.mateInTwo && s.game.history.length === 1) {
    const reply = defence(s.game)
    return !!reply && s.game.play(reply)
  }
  return s.solved
}
