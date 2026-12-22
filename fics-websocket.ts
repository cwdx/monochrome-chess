import { validLogin, type FicsLogin } from './fics-profile.ts'
import { bindSender, type FicsGame } from './fics-game.ts'

// FICS's own public WebSocket port uses Timeseal binary packets.
// Protocol reference: https://github.com/freechessclub/freechessclub-app/tree/master/src/js
export const ficsWebSocket = 'wss://www.freechess.org:5001'
const key = 'Timestamp (FICS) v1.0 - programmed by Henrik Gram.'
const encoder = new TextEncoder()

export function timeseal(command: string, now = Date.now()) {
  const payload = encoder.encode(command + '\x18' + (now % 10_000_000) + '\x19')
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
  for (let i = 0; i < padded; i++) packet[i] = ((packet[i] | 128) ^ key.charCodeAt(i % key.length)) - 32
  packet.set([128, 10], padded)
  return packet
}

const loginPrompt = /(?:^|\n)\s*login:\s*$/i
const passwordPrompt = /(?:^|\n)\s*password:\s*$/i
const guestPrompt = /Press return to enter (?:the )?(?:server|FICS) as/i
const sessionBanner = /(?:^|\n)\s*\*{4} Starting FICS session as ([a-z]+)((?:\([^()\n]*\))*) \*{4}/i
const failed = 'FICS sign-in failed. Check your handle and password.'
const unrecognised = 'FICS does not recognise that handle. Check it or register.'
export function loginRejected(message?: string) {
  return message === failed || message === unrecognised
}

const closed = 'FICS disconnected. Sign in again or play as a guest.'

type Update = (previous: FicsGame['history'][number] | undefined) => void

// Only a guest can reconnect automatically. A member gets one attempt,
// even if the network comes back while the account dialog is open.
export function openFics(game: FicsGame, update: Update, account: () => void, login?: FicsLogin, reachable = true) {
  const member = game.needsLogin || !!login
  let retry: ReturnType<typeof setTimeout> | undefined
  let attempts = 0
  let connectedAt = 0
  let close: (() => void) | undefined

  function guest() {
    clearTimeout(retry)
    if (member || !reachable || game.phase !== 'offline') return
    close = connectFicsSocket(game, (previous) => {
      if (game.phase === 'idle' && !connectedAt) connectedAt = Date.now()
      if (game.phase === 'playing') attempts = 0
      if (game.phase === 'offline') {
        if (connectedAt && Date.now() - connectedAt > 15000) attempts = 0
        connectedAt = 0
        if (reachable && attempts < 3) retry = setTimeout(guest, 1000 * 2 ** attempts++)
      }
      update(previous)
    })
  }

  game.reconnect = () => {
    if (member) return account()
    attempts = 0
    guest()
  }
  if (!member) {
    game.phase = 'offline'
    guest()
  } else if (login) {
    if (reachable) close = connectFicsSocket(game, update, login)
    else {
      game.disconnect()
      game.needsLogin = true
      game.authError = game.message = 'Offline. Reconnect and sign in again.'
      update(game.history.at(-1))
    }
  }
  login = undefined

  return {
    network(online: boolean) {
      reachable = online
      if (!online) clearTimeout(retry)
      else if (game.phase === 'offline' && !member) game.reconnect()
      else if (game.phase === 'playing') game.send('refresh')
    },
    close() {
      clearTimeout(retry)
      game.reconnect = () => {}
      close?.()
    },
  }
}

export function connectFicsSocket(game: FicsGame, update: Update, login?: FicsLogin) {
  const member = login !== undefined
  const handle = login?.handle
  game.connecting()
  game.needsLogin = member
  function disconnected(message: string) {
    game.disconnect()
    if (member) {
      game.needsLogin = true
      game.authError = message
      game.message = message
    }
    update(game.history.at(-1))
  }
  if (login !== undefined && !validLogin(login)) {
    disconnected('Check your FICS handle and password.')
    return () => {}
  }
  let ws: WebSocket
  try {
    ws = new WebSocket(ficsWebSocket)
  } catch {
    disconnected('Could not connect to FICS. Try signing in again.')
    return () => {}
  }
  // Keep only the validated values while waiting for the challenge. The UI
  // is free to clear its own form immediately.
  let password = login?.password
  login = undefined
  ws.binaryType = 'arraybuffer'
  let stopped = false
  let step: 'login' | 'guest' | 'prompt' | 'password' | 'session' | 'ready' = 'login'
  let buffer = ''
  // Give each handshake step its own deadline. Slow TLS setup shouldn't
  // consume the time reserved for the server's password challenge.
  const timeout = () => setTimeout(() => end('FICS connection timed out. Try again.'), 12000)
  let timer = timeout()
  function progress() {
    clearTimeout(timer)
    timer = timeout()
  }
  const send = (cmd: string) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(timeseal(cmd))
  }
  const dispose = bindSender(
    game,
    (line) => {
      if (!stopped && step === 'ready') send(line)
    },
    () => update(game.history.at(-1))
  )
  function end(error?: string) {
    if (stopped) return
    stopped = true
    password = undefined
    buffer = ''
    clearTimeout(timer)
    dispose()
    if (ws.readyState !== WebSocket.CLOSED) ws.close()
    // A deliberate close (changing accounts or leaving the lobby) is silent.
    if (error) disconnected(error)
  }
  function ready() {
    clearTimeout(timer)
    step = 'ready'
    send('iset ms 0')
    game.needsLogin = false
    game.ready()
  }
  ws.onopen = () => {
    if (stopped) return
    progress()
    send('TIMESEAL2|ChessDuel64|web|')
  }
  ws.onmessage = ({ data }) => {
    if (stopped) return
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data)
    if (buffer.length + text.length > 65536) return end('FICS sent an unexpected response.')
    const previous = game.history.at(-1)
    buffer += text.replace(/[\r\x01\x07\uFFFD]/g, '')
    buffer = buffer.replace(/\[G\]\0/g, () => {
      send('\x029')
      return ''
    })
    if (step !== 'ready') buffer = buffer.replaceAll('\0', '')
    if (step === 'login') {
      if (member && (passwordPrompt.test(buffer) || sessionBanner.test(buffer) || guestPrompt.test(buffer)))
        return end(failed)
      if (loginPrompt.test(buffer)) {
        step = member ? 'password' : 'guest'
        buffer = ''
        progress()
        send(handle ?? 'guest')
      }
    } else if (step === 'guest') {
      const guest = /Press return to enter (?:the )?(?:server|FICS) as ["']?(Guest[A-Za-z0-9]+)["']?\s*:/i.exec(buffer)
      if (guest) {
        game.guest = guest[1]
        step = 'prompt'
        buffer = ''
        send('')
      }
    } else if (step === 'prompt' && /fics%/i.test(buffer)) {
      buffer = buffer.slice(buffer.toLowerCase().indexOf('fics%') + 5)
      ready()
    } else if (step === 'password' || step === 'session') {
      if (guestPrompt.test(buffer) || /not a registered name|unregistered name/i.test(buffer)) return end(unrecognised)
      if (/already (?:logged in|connected)/i.test(buffer))
        return end('That handle is already signed in. Sign out there first.')
      if (loginPrompt.test(buffer) || /invalid password|incorrect password|try again\./i.test(buffer))
        return end(failed)
      if (step === 'password') {
        const prompt = passwordPrompt.exec(buffer)
        if (sessionBanner.test(buffer) || /fics%/i.test(buffer) || (/password:/i.test(buffer) && !prompt))
          return end(failed)
        if (password && prompt) {
          // Accept a bare prompt or FICS's registered-name notice for this
          // handle. A password request embedded in other text is not a prompt.
          const notice = buffer.slice(0, prompt.index).trim()
          const name = /^["']?([a-z]+)["']? is a registered name\b/i.exec(notice)?.[1]
          if (notice && name?.toLowerCase() !== handle?.toLowerCase()) return end(failed)
          step = 'session'
          buffer = ''
          // The password never goes through the game command queue, and is
          // dropped before the server can send another login prompt.
          const secret = password
          password = undefined
          progress()
          send(secret)
        }
      } else {
        const banner = sessionBanner.exec(buffer)
        if (passwordPrompt.test(buffer) || (!banner && /fics%/i.test(buffer))) return end(failed)
        if (banner) {
          if (banner[1].toLowerCase() !== handle?.toLowerCase() || /\(U\)/i.test(banner[2])) return end(failed)
          game.guest = banner[1]
          game.registered = true
          buffer = buffer.slice(banner.index + banner[0].length)
          ready()
        }
      }
    }
    if (step === 'ready') {
      const lines = buffer.split('\n')
      buffer = lines.pop()!
      game.receiveBatch(
        lines.map((line) =>
          line
            .replaceAll('\0', '')
            .replace(/^(?:\s*(?:\d\d?:\d\d_)?fics%\s*)+/i, '')
            .trim()
        )
      )
    }
    update(previous)
  }
  ws.onerror = ws.onclose = () => end(closed)
  update(game.history.at(-1))
  return () => end()
}
