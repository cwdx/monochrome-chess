import { moveNumber } from './companion/study.ts'
import { label, width } from './font.ts'
import { engraving } from './gif.ts'
import { P } from './ink.ts'
import { parseLink } from './library.ts'
import { W, H } from './projection.ts'
import { finish } from './replay.ts'
import { Scene } from './scene.ts'

export function film(hash: string) {
  const source = parseLink(hash)
  if (source?.kind !== 'finish') throw new Error('Invalid finish')
  const player = finish(source.game)
  const scene = new Scene()
  const gif = engraving(W, H)
  const frames = Math.ceil(player.duration / 100)
  for (let i = 0; i <= frames; i++) {
    const { game, clip, elapsed } = player.sample(i * 100)
    scene.paint(game, false, clip, elapsed)
    scene.rect(0, 0, W, 22)
    scene.rect(0, 0, W, 20, P)
    label(scene, 10, 4, 'ChessDuel 64   ·   A bit medieval.')
    const right = moveNumber(game.history.at(-1)) + (i === frames ? '   Checkmate' : '')
    label(scene, W - width(right) - 10, 4, right)
    gif.frame(scene, i === frames ? 150 : 10)
  }
  return gif.finish()
}
