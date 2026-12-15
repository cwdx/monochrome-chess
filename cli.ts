import { start } from './app.ts'
import { Game } from './game.ts'
import { connectFics, FicsGame } from './fics.ts'
import { defaults } from './preferences.ts'

const local = new Game()
local.flat = process.argv.includes('--2d')
let game: Game = process.argv.includes('--fics') ? new FicsGame() : local
let control = defaults.control
while (true) {
  const online = game instanceof FicsGame ? game : undefined
  let next: Game | undefined
  const app = start(local.flat, undefined, game, undefined, (mode) => {
    local.flat = game.flat
    local.battle = game.battle
    next = mode === 'fics' ? new FicsGame() : local
    app.stop()
  })
  if (online) {
    online.control = control
    online.battle = local.battle
  }
  let previous = game.history.at(-1)
  const close = online && connectFics(online, () => {
    app.sync(previous)
    previous = game.history.at(-1)
  })
  try { await app.done() } finally { close?.() }
  if (online) control = online.control
  if (!next) break
  game = next
}
