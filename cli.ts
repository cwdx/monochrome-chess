import { Engine } from './engine.ts'
import { nativeEngine } from './native-engine.ts'
import { start } from './app.ts'
import { gameSheet } from './game-sheet.ts'
import { film } from './film.ts'
import { Desk } from './companion/desk.ts'
import type { Game } from './game.ts'
import { TerminalView } from './terminal-view.ts'
import { connectFicsSocket } from './fics-websocket.ts'
import { FicsGame, type BlitzControl } from './fics-game.ts'
import { exportPGN, finishLink, loadGame } from './library.ts'
import { clipboard, copyLink, NativeAudio, NativeStorage, readGame, usage } from './native.ts'
import { nativeCredentials } from './native-credentials.ts'
import { NativeSession } from './native-session.ts'
import { promptFicsLogin } from './native-login.ts'
import { canChangeAccount, Table } from './table.ts'

async function run(args: string[]) {
  if (args.includes('--help') || args.includes('-h')) return console.log(usage)
  if (args[0] === '--film' || args[0] === '--sheet') {
    const movie = args[0] === '--film'
    if (args.length !== 2 || args[1].startsWith('--') || process.stdout.isTTY)
      throw new Error(
        'Redirect the result to a new file. Use ' + args[0] + ' game.pgn > finish.' + (movie ? 'gif' : 'html')
      )
    const game = loadGame(readGame(args[1]))
    const hash = game && finishLink(game)
    if (!hash) throw new Error('Choose a game ending in checkmate.')
    process.stdout.write(movie ? film(hash) : gameSheet('https://monochrome-chess.vercel.app/' + hash))
    return
  }
  const storage = new NativeStorage()
  const session = new NativeSession(storage, nativeCredentials)
  if (args.length === 1 && args[0] === '--forget') {
    await session.forget()
    return console.log('Saved FICS sign-in removed.')
  }
  const { prefs, settings, entries, source, destination, login, text, watch, eve, remember, guest } = storage.load(args)
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Open ChessDuel 64 in an interactive terminal.')
  let signOut = false
  let allowResume = !guest
  const choice = { remember }
  let requestLogin = login
  const initial = source ? readGame(source) : undefined
  const audio = new NativeAudio()
  const table = new Table()
  if (watch) table.onConnect = 'watch'
  table.configure(prefs)
  table.entries = entries
  table.rivals.load(storage.rivals)
  table.rivals.save = (data) => {
    try {
      storage.write('rivals.json', JSON.stringify(data))
    } catch {
      table.notice = 'Could not save your FICS list.'
    }
  }
  if (prefs.intro && prefs.motion && !initial && prefs.mode === 'otb') table.opening = 'wait'

  const { local } = table
  let game: Game = prefs.mode === 'fics' ? new FicsGame() : local
  let imported = initial,
    exported = false
  const files: string[] = []
  try {
    while (true) {
      const online = game instanceof FicsGame ? game : undefined
      let error = ''
      let credentials
      if (online && allowResume) {
        try {
          credentials = await session.resume()
        } catch {
          error = 'Cannot read saved sign-in. Sign in or continue as guest.'
        }
      }
      const member = requestLogin || !!credentials || !!error
      if (requestLogin && !credentials) {
        credentials = await promptFicsLogin(process.stdin, process.stdout, choice)
        if (credentials && choice.remember) session.remember(credentials)
        choice.remember = false
      }
      if (online) {
        if (member) {
          if (!credentials || (requestLogin && !table.onConnect)) table.onConnect = 'account'
          if (!credentials) {
            online.disconnect()
            online.needsLogin = true
            online.authError = online.message = error || 'Sign-in cancelled.'
          }
        }
        requestLogin = false
        online.flat = prefs.flat
        online.battle = prefs.battle
        online.control = prefs.control
        if (table.onConnect === 'watch') online.listGames()
      }
      let app: ReturnType<typeof start> | undefined
      let next: Game | undefined
      function switchMode(mode: 'otb' | 'fics', control?: BlitzControl) {
        if (next) return
        if (mode === 'fics' && online) {
          if (control) online.seek(control)
          app?.invoke('g')
          return
        }
        if (mode === 'otb' && !online) return
        next = mode === 'otb' ? local : new FicsGame()
        if (next instanceof FicsGame && control) {
          prefs.control = control
          next.seek(control)
        }
        app?.stop()
      }
      const desk = new Desk(
        {
          native: true,
          engine: new Engine(nativeEngine),
          table,
          eve,
          game: () => game,
          mode: switchMode,
          draw: () => app?.invalidate(),
          command: (key) => app?.invoke(key),
          sync: (before) => {
            app?.sync(before, true)
            changed()
          },
          post: (msg) => {
            const state = desk.state
            if (msg.type === 'announce' && msg.speak && typeof msg.text === 'string') speak(msg.text)
            if (msg.type === 'audio') {
              audio.mute(state)
              if (state.sounds && !settings.sounds) audio.sound('mic')
            }
            if (msg.type === 'close-input') state.focused = false
            if (msg.type === 'focus' || msg.type === 'compose') state.focused = true
            if (msg.type === 'compose' && typeof msg.text === 'string') {
              state.draft = msg.text
              state.start = state.end = msg.text.length
            }
          },
        },
        settings
      )
      const terminal = (table.native = new TerminalView(table, game, desk, text))
      desk.state.commentary = prefs.commentary
      if (prefs.desk) desk.toggle(true)
      function speak(text: string) {
        if (desk.state.speech && !audio.say(text)) table.notice = 'No local voice found.'
      }
      function sound(name: string) {
        if (desk.state.sounds && (name !== 'tick' || prefs.ticks)) audio.sound(name)
      }
      function changed() {
        desk.changed()
        table.preferences(online, desk.open)
        settings.sounds = desk.state.sounds
        settings.speech = desk.state.speech
        try {
          storage.save(prefs, settings)
        } catch {
          table.notice = 'Could not save settings.'
        }
      }
      function review(item: ReturnType<typeof readGame>) {
        const board = table.import(item)
        if (!board) throw new Error('Invalid game')
        desk.reviewAt(item.ply, board)
      }
      table.post = (action) => {
        try {
          switch (action.type) {
            case 'account': {
              if (action.action === 'register') {
                const url = 'https://www.freechess.org/Register/index.html'
                table.notice = copyLink(url) ? 'Registration link copied.' : url
                break
              }
              if (!online || next || !canChangeAccount(online)) break
              requestLogin = action.action === 'login'
              signOut = action.action === 'logout'
              allowResume = false
              next = new FicsGame()
              app?.stop()
              break
            }
            case 'intro':
              if (action.event === 'play') audio.intro(desk.state.sounds, prefs.music)
              // The last chord decays for a second after the title closes.
              else if (action.event === 'skip') audio.stopIntro()
              break
            case 'sound':
              sound(action.name)
              break
            case 'say':
              if (prefs.commentary) speak(action.text)
              break
            case 'save-library':
              storage.write('games.json', JSON.stringify(action.entries))
              break
            case 'import':
              terminal.prompt('Open PGN file', (path) => {
                try {
                  review(readGame(path || undefined))
                } catch {
                  table.notice = path ? 'Could not open that PGN.' : 'Enter a file path or copy a legal PGN.'
                }
              })
              break
            case 'note':
              terminal.prompt('Note on this move (100 characters)', (input) => {
                try {
                  const note = input || clipboard().trim()
                  if (!note) throw new Error()
                  table.annotation(desk.study?.record ?? game, desk.board.history.length, note)
                  table.notice = 'Note saved.'
                } catch {
                  table.notice = 'Could not save the note.'
                }
              })
              break
            case 'pgn':
              files.push(storage.export(action.text, destination))
              exported = true
              table.notice = destination ? 'PGN saved.' : 'PGN saved in ChessDuel 64 data.'
              break
            case 'share': {
              const url = 'https://monochrome-chess.vercel.app/' + action.hash
              if (copyLink(url)) table.notice = 'Link copied.'
              else {
                files.push(storage.write('share.txt', url + '\n'))
                table.notice = 'Link saved in share.txt.'
              }
              if (action.hash.startsWith('#finish=')) {
                files.push(storage.write('sheet-' + Date.now() + '.html', gameSheet(url)))
                table.notice += ' Sheet saved.'
              }
              if (online && action.hash.startsWith('#challenge=')) online.message = table.notice
              break
            }
          }
        } catch {
          table.notice = 'Could not save the file.'
        }
      }
      app = start({ desk, table, onChanges: changed })
      if (imported) {
        review(imported)
        imported = undefined
      }
      changed()
      let retry: ReturnType<typeof setTimeout> | undefined
      let attempts = 0
      let close: (() => void) | undefined
      if (online) {
        const redraw = (previous: Game['history'][number] | undefined) => {
          clearTimeout(retry)
          if (member)
            session.update(online, (message) => {
              table.notice = message
              app?.invalidate()
            })
          if (online.phase === 'playing') attempts = 0
          if (!member && online.phase === 'offline' && attempts < 3)
            retry = setTimeout(online.reconnect, 1000 * 2 ** attempts++)
          app?.sync(previous)
          changed()
        }
        if (member) {
          // A dropped member session must never retry or fall back to a guest.
          online.reconnect = () => app?.invoke('account')
          if (credentials) close = connectFicsSocket(online, redraw, credentials)
          credentials = undefined
        } else {
          online.reconnect = () => {
            if (online.phase !== 'offline') return
            close?.()
            close = connectFicsSocket(online, redraw)
          }
          close = connectFicsSocket(online, redraw)
        }
      }
      try {
        await app.done()
      } finally {
        desk.stop()
        desk.port.engine?.close()
        clearTimeout(retry)
        close?.()
        audio.close()
        await session.close()
        if (signOut && storage.remembered) {
          try {
            await session.forget()
          } catch {
            console.error('Signed out. Could not remove the saved login. Try --forget.')
          }
        }
        signOut = false
      }
      changed()
      if (!next) {
        if (destination && !exported)
          files.push(storage.export(exportPGN(table.itemFor(desk.study?.record ?? game)), destination))
        break
      }
      game = next
    }
  } finally {
    audio.close()
    for (const path of files) console.log('Saved ' + path)
  }
}

run(process.argv.slice(2)).catch((error) => {
  console.error('ChessDuel 64 — ' + (error instanceof Error ? error.message : 'Could not start the game.'))
  process.exitCode = 1
})
