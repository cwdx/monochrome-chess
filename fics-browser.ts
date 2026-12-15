import type { FicsGame } from './fics-game.ts'

// FICS's own public WebSocket port uses Timeseal binary packets.
// Protocol reference: https://github.com/freechessclub/freechessclub-app/blob/master/src/js/session.ts
export const ficsWebSocket = 'wss://www.freechess.org:5001'
const key = 'Timestamp (FICS) v1.0 - programmed by Henrik Gram.'
const encoder = new TextEncoder()

export function timeseal(command: string, now = Date.now()) {
  const payload = encoder.encode(command + '\x18' + now % 10_000_000 + '\x19')
  const padded = Math.ceil(payload.length / 12) * 12
  const packet = new Uint8Array(padded + 2)
  packet.fill(49, 0, padded)
  packet.set(payload)
  for (let i = 0; i < padded; i += 12) {
    for (const a of [0, 2, 4]) {
      const b = 11 - a
      ;[packet[i + a], packet[i + b]] = [packet[i + b], packet[i + a]]
    }
  }
  for (let i = 0; i < padded; i++)
    packet[i] = ((packet[i] | 128) ^ key.charCodeAt(i % key.length)) - 32
  packet.set([128, 10], padded)
  return packet
}

export function connectBrowserFics(game: FicsGame, update: (previous: FicsGame['history'][number] | undefined) => void) {
  const ws = new WebSocket(ficsWebSocket)
  ws.binaryType = 'arraybuffer'
  let stopped = false
  let step: 'login' | 'guest' | 'prompt' | 'ready' = 'login'
  let buffer = ''
  let seekTimeout: ReturnType<typeof setTimeout> | undefined
  const timer = setTimeout(() => ws.close(), 12000)
  const send = (cmd: string) => { if (ws.readyState === WebSocket.OPEN) ws.send(timeseal(cmd)) }
  game.phase = 'connecting'
  game.message = 'Connecting to FICS…'
  game.send = (cmd) => {
    send(cmd)
    clearTimeout(seekTimeout)
    if (cmd.startsWith('seek ')) seekTimeout = setTimeout(() => {
      if (game.phase !== 'seeking') return
      game.cancelSeek()
      game.message = 'No opponent yet · try another clock'
      update(game.history.at(-1))
    }, 45000)
  }
  ws.onopen = () => send('TIMESEAL2|RookAndCrown|web|')
  ws.onmessage = ({ data }) => {
    if (stopped) return
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data)
    if (buffer.length + text.length > 65536) { ws.close(); return }
    const previous = game.history.at(-1)
    buffer += text.replace(/[\r\x01\x07\uFFFD]/g, '')
    buffer = buffer.replace(/\[G\]\0/g, () => { send('\x029'); return '' })
    if (step === 'login' && /login:\s*$/i.test(buffer)) {
      step = 'guest'
      buffer = ''
      send('guest')
    }
    if (step === 'guest' && /Press return to enter the server as/i.test(buffer)) {
      const guest = /Press return to enter the server as ["']?(Guest[A-Za-z]+)["']?\s*:/i.exec(buffer)
      if (guest) {
        game.guest = guest[1]
        step = 'prompt'
        buffer = ''
        send('')
      }
    }
    if (step === 'prompt' && /fics%/i.test(buffer)) {
      clearTimeout(timer)
      step = 'ready'
      buffer = buffer.slice(buffer.toLowerCase().indexOf('fics%') + 5)
      game.phase = 'idle'
      game.message = 'Connected as a guest'
      // Use seconds consistently with the CLI transport.
      send('iset ms 0')
      send('set style 12')
      send('set formula !computer')
    }
    if (step === 'ready') {
      const lines = buffer.replace(/fics%\s*/gi, '\n').split('\n')
      buffer = lines.pop()!
      for (const line of lines) game.receive(line.replaceAll('\0', '').trim())
      if (game.phase === 'playing') clearTimeout(seekTimeout)
    }
    update(previous)
  }
  const cleanup = () => { clearTimeout(timer); clearTimeout(seekTimeout) }
  ws.onclose = () => {
    cleanup()
    if (stopped) return
    game.phase = 'offline'
    game.message = 'FICS disconnected · try again'
    update(game.history.at(-1))
  }
  update(game.history.at(-1))
  return () => {
    stopped = true
    cleanup()
    ws.close()
  }
}
