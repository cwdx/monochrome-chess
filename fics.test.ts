import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { connectFics, FicsGame, parseStyle12 } from './fics.ts'

const move = (uci: string) => parseUci(uci)! as { from: number; to: number }
function frame(pos = Chess.default(), san = 'none', relation = 1, guestWhite = true) {
  const [board, turn, rights, ep, half, full] = makeFen(pos.toSetup()).split(' ')
  const ranks = board.replace(/\d/g, (n) => '-'.repeat(+n)).replaceAll('/', ' ')
  const names = guestWhite ? 'GuestABCD Rival' : 'Rival GuestABCD'
  return `<12> ${ranks} ${turn.toUpperCase()} ${ep === '-' ? -1 : 'abcdefgh'.indexOf(ep[0])} ${[...'KQkq'].map((c) => +rights.includes(c)).join(' ')} ${half} 42 ${names} ${relation} 300 0 39 39 299 298 ${full} none (0:00) ${san} 0 0`
}

test('style 12 restores the documented position and ignores malformed input', () => {
  const initial = parseStyle12(frame())!
  assert.equal(makeFen(initial.pos.toSetup()), makeFen(Chess.default().toSetup()))
  assert.deepEqual([initial.id, initial.white, initial.black, initial.whiteTime, initial.blackTime], [42, 'GuestABCD', 'Rival', 299, 298])
  assert.equal(parseStyle12('<12> bad input'), undefined)
  assert.equal(parseStyle12(frame().replace(' 299 ', ' not-a-clock ')), undefined)
})

test('server owns moves, clocks, turn and result; duplicates never replay a move', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (s) => commands.push(s)
  const pos = Chess.default()
  game.receive(frame(pos))
  assert.equal(game.clocks(), 'W 4:59  B 4:58')
  assert.ok(game.play(move('e2e4')))
  assert.equal(game.pos.turn, 'white')
  assert.equal(game.history.length, 0)
  assert.equal(game.play(move('d2d4')), false)
  game.receive(frame(pos)) // refresh while the move is still in flight
  assert.equal(game.play(move('d2d4')), false)
  pos.play(move('e2e4'))
  game.receive(frame(pos, 'e4', -1))
  game.receive(frame(pos, 'e4', -1))
  assert.equal(game.history.length, 1)
  assert.equal(game.history[0].san, 'e4')
  assert.equal(game.play(move('e7e5')), false)
  pos.play(move('c7c5'))
  game.receive(frame(pos, 'c5'))
  assert.equal(game.history.length, 2)
  assert.equal(game.pos.turn, 'white')
  game.receive('{Game 77 (GuestABCD vs. Rival) Rival resigns} 1-0')
  assert.equal(game.phase, 'playing')
  game.receive('{Game 42 (GuestABCD vs. Rival) Rival resigns} 1-0')
  assert.equal(game.phase, 'ended')
  assert.match(game.status()!, /White wins/)
  assert.deepEqual(commands, ['e2e4'])
})

test('black seats flip the board; only the wire move uses FICS castling/promotion syntax', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (s) => commands.push(s)
  const setup = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  let pos = setup('r3k2r/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R b KQkq - 0 1')
  game.receive(frame(pos, 'none', 1, false))
  assert.equal(game.flip, true)
  assert.ok(game.play(move('e8g8')))
  pos.play(parseSan(pos, 'O-O')!)
  game.receive(frame(pos, 'O-O', -1, false))
  assert.equal(game.history.at(-1)?.san, 'O-O')
  game.receive('{Game 42 (Rival vs. GuestABCD) Game drawn} 1/2-1/2')
  pos = setup('7k/P7/8/8/8/8/8/7K w - - 0 1')
  game.receive(frame(pos))
  assert.ok(game.play({ ...move('a7a8'), promotion: 'knight' }))
  assert.deepEqual(commands, ['O-O', 'a7a8=N'])
})

test('guest TCP handshake, cancel, 5+0, acknowledged move, and disconnect', { timeout: 5000 }, async () => {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const game = new FicsGame()
  const client = once(server, 'connection')
  const received: string[] = []
  const close = connectFics(game, () => {}, { host: '127.0.0.1', port: (server.address() as AddressInfo).port })
  const [peer] = await client as [Socket]
  let input = ''
  let seeks = 0
  peer.on('data', (chunk) => {
    input += chunk.toString()
    for (let n = input.indexOf('\n'); n >= 0; n = input.indexOf('\n')) {
      const cmd = input.slice(0, n)
      input = input.slice(n + 1)
      received.push(cmd)
      if (cmd === 'guest') {
        peer.write('Press return to enter the ser')
        setImmediate(() => peer.write('ver as "GuestABCD":'))
      }
      if (cmd === '') peer.write('\r\nStarting FICS session\r\nfics% ')
      if (cmd === 'seek 5 0 unrated formula' && ++seeks === 2) peer.write('\r\n' + frame() + '\r\nfics% ')
      if (cmd === 'e2e4') {
        const pos = Chess.default()
        pos.play(move(cmd))
        peer.write('\r\n' + frame(pos, 'e4', -1) + '\r\nfics% ')
      }
    }
  })
  const until = async (predicate: () => boolean) => {
    for (let i = 0; i < 100; i++) {
      if (predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.fail('fixture did not reach expected state')
  }
  try {
    peer.write('lo')
    setImmediate(() => peer.write('gin: '))
    await until(() => game.phase === 'idle')
    assert.equal(game.guest, 'GuestABCD')
    game.seek()
    game.cancelSeek()
    await until(() => received.includes('unseek'))
    game.seek()
    await until(() => game.phase === 'playing')
    assert.ok(game.play(move('e2e4')))
    await until(() => game.history.length === 1)
    assert.deepEqual(received, ['guest', '', 'set style 12', 'set formula !computer', 'seek 5 0 unrated formula', 'unseek', 'seek 5 0 unrated formula', 'e2e4'])
    peer.destroy()
    await until(() => game.phase === 'offline')
    assert.match(game.status()!, /disconnected/)
  } finally {
    close()
    peer.destroy()
    server.close()
  }
})
