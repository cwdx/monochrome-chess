import { createServer } from 'node:http'
import { parseUci } from 'chessops/util'
import { WebSocketServer } from 'ws'
import { connectFics, FicsGame } from '../fics.ts'
import { isBlitzControl } from '../fics-game.ts'

const server = createServer((_, res) => res.writeHead(426).end('WebSocket required'))
const wsServer = new WebSocketServer({ noServer: true, maxPayload: 64, perMessageDeflate: false })
const clients = new Map<string, number>()

server.on('upgrade', (request, socket, head) => {
  const { origin, host } = request.headers
  const path = request.url?.split('?')[0]
  const ip = String(request.headers['x-vercel-forwarded-for'] ?? request.socket.remoteAddress ?? '')
  if (path !== '/api/fics' || !host || (origin !== 'https://' + host && origin !== 'http://' + host)) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  const count = clients.get(ip) ?? 0
  if (count >= 2 || wsServer.clients.size >= 24) {
    socket.end('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n')
    return
  }
  wsServer.handleUpgrade(request, socket, head, (ws) => {
    clients.set(ip, count + 1)
    const game = new FicsGame()
    let state = ''
    let lastMessage = 0
    let lastCommand = ''
    let seekUntil = 0
    let idleSince = Date.now()
    const send = (value: object) => {
      if (ws.readyState === ws.OPEN && ws.bufferedAmount < 65536) ws.send(JSON.stringify(value))
    }
    const publish = () => {
      const next = JSON.stringify([game.phase, game.message, game.guest])
      if (next === state) return
      state = next
      idleSince = Date.now()
      send({ phase: game.phase, message: game.message, guest: game.guest })
    }
    const close = connectFics(game, publish, undefined, (line) => {
      if (/^(<12> |\{Game \d+ .*\}\s+(?:1-0|0-1|1\/2-1\/2|\*)$|Illegal move\b|It is not your move\b)/i.test(line))
        send({ line })
    })
    const timer = setInterval(() => {
      if (game.phase === 'seeking' && Date.now() >= seekUntil) {
        game.cancelSeek()
        game.message = 'No opponent yet · try another clock'
        publish()
      }
      if (['idle', 'ended', 'offline'].includes(game.phase) && Date.now() - idleSince > 60000) ws.close(1000)
    }, 1000)
    ws.on('message', (payload, binary) => {
      const message = payload.toString()
      if (binary || (lastCommand === message && Date.now() - lastMessage < 200)) return
      lastMessage = Date.now()
      lastCommand = message
      const seek = /^seek (\d{1,2}) (\d{1,2}) unrated formula$/.exec(message)
      if (seek) {
        const control = seek[1] + '+' + seek[2]
        if (!isBlitzControl(control) || (game.phase !== 'idle' && game.phase !== 'ended')) return
        seekUntil = Date.now() + 45000
        game.seek(control)
      } else if (message === 'unseek') game.cancelSeek()
      else if (message === 'resign') game.resign()
      else if (/^(?:[a-h][1-8][a-h][1-8](?:=[QRBN])?|O-O(?:-O)?)$/.test(message) && game.phase === 'playing') {
        const rank = game.pos.turn === 'white' ? '1' : '8'
        const move = parseUci(message.startsWith('O') ? 'e' + rank + (message === 'O-O' ? 'g' : 'c') + rank : message.replace('=', '').toLowerCase())
        if (move && 'from' in move) game.play(move)
      }
      publish()
    })
    const dispose = () => {
      clearInterval(timer)
      close()
      const next = (clients.get(ip) ?? 1) - 1
      if (next) clients.set(ip, next)
      else clients.delete(ip)
    }
    ws.once('close', dispose)
    ws.on('error', () => ws.terminate())
  })
})

export default server
