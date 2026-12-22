import { makeSquare } from 'chessops/util'
import { moveNumber } from './companion/study.ts'
import { engraving } from './gif.ts'
import { label } from './font.ts'
import { K, P, MID, Surface } from './ink.ts'
import { finishLink, parseLink } from './library.ts'
import { stamp } from './staunton.ts'

// The sheet is a self-contained, printable HTML document. Only the validated
// score travels with it. Never copy DOM text, usernames, questions or notes.
export function gameSheet(url: string) {
  const target = new URL(url)
  const finish = parseLink(target.hash)
  if (finish?.kind !== 'finish' || !/^https?:$/.test(target.protocol)) throw new Error('Invalid finish')
  const { game } = finish
  const href = target.origin + '/' + finishLink(game)
  const last = game.history.at(-1)!
  const score = game.pos.turn === 'white' ? '0–1' : '1–0'
  const diagram = new Surface(416, 416)
  diagram.bits.fill(P)
  for (let square = 0; square < 64; square++) {
    const x = 16 + (square % 8) * 48,
      y = 16 + (7 - (square >> 3)) * 48
    diagram.rect(x, y, 48, 48, (square & 1) ^ ((square >> 3) & 1) ? P : MID)
    const piece = game.pos.board.get(square)
    if (piece) stamp(diagram, piece, x + 24, y + 24)
    if (last.move.from === square || last.move.to === square) {
      for (const i of [0, 1, 2]) {
        const r = 47 - i
        diagram.line(i === 1 ? P : K, x + i, y + i, x + r, y + i, x + r, y + r, x + i, y + r, x + i, y + i)
      }
    }
  }
  for (let i = 0; i < 8; i++) {
    const at = 40 + i * 48
    label(diagram, at - 4, 403, 'abcdefgh'[i])
    label(diagram, 3, at - 5, String(8 - i))
  }
  diagram.line(K, 15, 15, 400, 15, 400, 400, 15, 400, 15, 15)
  const gif = engraving(416, 416)
  gif.frame(diagram, 0)
  const encoded = btoa(Array.from(gif.finish(), (x) => String.fromCharCode(x)).join(''))
  const record = game.history.map((m, i) => (m.pos.turn === 'white' || i === 0 ? moveNumber(m) : m.san)).join(' ')
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ChessDuel 64 · ${moveNumber(last)}</title>
<style>
body{font:16px Georgia,serif;margin:auto;padding:16px;max-width:40em;color:#000;background:#fff;text-align:center}
header{border-block:4px double;padding:14px 0;margin:4px 0}h1{margin:0;font-size:32px}svg{width:32px;vertical-align:bottom}
img{image-rendering:pixelated;width:min(100%,416px)}h2{font:700 20px monospace;margin:0 0 14px}
p{font:15px/1.6 monospace;text-align:left;overflow-wrap:anywhere;border-block:1px solid;padding:12px 0}
a{color:inherit;font-weight:bold;display:inline-block;padding:10px}small{display:block}header,h2{break-inside:avoid}
</style>
<header><h1><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 3h2v2h2v2h4V5h2V3h2V1h2v2h2v2h2v2h4V5h2V3h2v6h-2v3H5V9H3zM7 14h18v2h-2v8h2v2h2v4H5v-4h2v-2h2v-8H7z"/><path fill="white" d="M13 26v-6h1v-2h4v2h1v6z"/></svg> ChessDuel 64</h1>
<i>A bit medieval.</i></header>
<img alt="Checkmate. Last move from ${makeSquare(last.move.from)} to ${makeSquare(last.move.to)}." src="data:image/gif;base64,${encoded}">
<h2>${moveNumber(last)} &nbsp; ${score}</h2>
<a href="${href}">Try the finish</a>
<small>Open the position one move before mate.</small>
<p>${record} &nbsp; ${score}</p></html>`
}
