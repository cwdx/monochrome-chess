import { createConnection, type TcpSocketConnectOpts } from 'node:net'
import type { FicsGame } from './fics-game.ts'
export { FicsGame, parseStyle12 } from './fics-game.ts'

export function connectFics(game: FicsGame, redraw: () => void, endpoint: TcpSocketConnectOpts = { host: 'freechess.org', port: 5000 }, observe?: (line: string) => void) {
  let socket: ReturnType<typeof createConnection> | undefined
  let stopped = false
  game.reconnect = () => {
    if (stopped || (socket && !socket.destroyed)) return
    game.phase = 'connecting'
    game.message = 'Connecting to FICS…'
    const wire = socket = createConnection(endpoint)
    let stage: 'login' | 'confirm' | 'prompt' | 'ready' = 'login'
    let buffer = ''
    // Decline optional Telnet modes; accept text only and never render raw
    // protocol/chat bytes into the terminal.
    let telnet = 0, verb = 0
    const timeout = setTimeout(() => wire.destroy(new Error('login timeout')), 10000)
    game.send = (line) => { if (!wire.destroyed) wire.write(line + '\n') }
    wire.on('data', (chunk: Buffer) => {
      for (const byte of chunk) {
        if (telnet === 1) {
          if (byte >= 251 && byte <= 254) { verb = byte; telnet = 2 }
          else telnet = byte === 250 ? 3 : 0
        } else if (telnet === 2) {
          if (verb === 251 || verb === 253) wire.write(Buffer.from([255, verb === 251 ? 254 : 252, byte]))
          telnet = 0
        } else if (telnet === 3) {
          if (byte === 255) telnet = 4
        } else if (telnet === 4) telnet = byte === 240 ? 0 : 3
        else if (byte === 255) telnet = 1
        else if (byte === 10 || (byte >= 32 && byte < 127)) buffer += String.fromCharCode(byte)
      }
      if (stage === 'login' && /login:\s*$/i.test(buffer)) {
        stage = 'confirm'
        buffer = ''
        game.send('guest')
      }
      if (stage === 'confirm') {
        const guest = /Press return to enter the server as ["']?(Guest[A-Za-z0-9]+)["']?\s*:/i.exec(buffer)
        if (guest) {
          game.guest = guest[1]
          stage = 'prompt'
          buffer = ''
          game.send('')
        }
      }
      if (stage === 'prompt' && /fics%/i.test(buffer)) {
        clearTimeout(timeout)
        stage = 'ready'
        buffer = ''
        game.phase = 'idle'
        game.message = 'FICS guest · O to play 5+0'
        game.send('set style 12')
        game.send('set formula !computer')
      }
      if (stage === 'ready') {
        const lines = buffer.split('\n')
        buffer = lines.pop()!
        for (const line of lines) {
          const value = line.replace(/^(?:\s*fics%\s*)+/i, '').trim()
          game.receive(value)
          observe?.(value)
        }
      }
      if (buffer.length > 32768) wire.destroy(new Error('oversized FICS line'))
      redraw()
    })
    wire.on('error', () => {})
    wire.on('close', () => {
      clearTimeout(timeout)
      if (stopped) return
      game.phase = 'offline'
      game.message = 'FICS disconnected · O to reconnect'
      redraw()
    })
    redraw()
  }
  game.reconnect()
  return () => { stopped = true; socket?.destroy() }
}
