import { start } from './app.ts'
import { connectFics, FicsGame } from './fics.ts'

const flat = process.argv.includes('--2d')
if (process.argv.includes('--fics')) {
  const game = new FicsGame()
  const app = start(flat, undefined, game)
  let previous = game.history.at(-1)
  const close = connectFics(game, () => {
    app.sync(previous)
    previous = game.history.at(-1)
  })
  try { await app.done() } finally { close() }
} else {
  await start(flat).done()
}
