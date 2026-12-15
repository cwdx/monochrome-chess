import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type AddressInfo, type Socket } from 'node:net'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import { parseUci } from 'chessops/util'
import { connectFics, FicsGame, parseStyle12 } from './fics.ts'

const move = (uci: string) => {
  const { from, to } = parseUci(uci)! as { from: number; to: number }
  return { from, to }
}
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
  assert.deepEqual(game.clocks(), { white: '4:59', black: '4:58', ticking: false, turn: 'white' })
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
  assert.deepEqual(game.result(), { title: 'You won', detail: 'Rival resigns' })
  assert.deepEqual(commands, ['e2e4', 'iset seekinfo 1'])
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
  game.receive(frame(pos).replace(' 42 ', ' 43 '))
  assert.ok(game.play({ ...move('a7a8'), promotion: 'knight' }))
  assert.deepEqual(commands, ['O-O', 'iset seekinfo 1', 'a7a8=N'])
})

test('guest TCP handshake, cancel, 3+2, acknowledged move, and disconnect', { timeout: 5000 }, async () => {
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
      if (cmd === 'seek 3 2 unrated formula' && ++seeks === 2) peer.write('\r\n' + frame() + '\r\nfics% ')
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
    assert.deepEqual(received, ['guest', '', 'set style 12', 'set formula !computer', 'iset seekremove 1', 'iset seekinfo 1', 'set seek 1', 'seek 3 2 unrated formula', 'unseek', 'seek 3 2 unrated formula', 'e2e4'])
    peer.destroy()
    await until(() => game.phase === 'offline')
    assert.match(game.status()!, /disconnected/)
  } finally {
    close()
    peer.destroy()
    server.close()
  }
})

test('preselection survives a confirmed opponent move and premoves send once', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (s) => commands.push(s)
  const pos = Chess.default()
  pos.play(move('e2e4'))
  game.receive(frame(pos, 'none', -1))
  game.choose(move('g1f3').from)
  assert.equal(game.selected, move('g1f3').from)
  pos.play(move('e7e5'))
  game.receive(frame(pos, 'e5'))
  assert.equal(game.selected, move('g1f3').from)
  game.choose(move('g1f3').to)
  pos.play(move('g1f3'))
  game.receive(frame(pos, 'Nf3', -1))
  game.choose(move('b1c3').from)
  game.choose(move('b1c3').to)
  assert.deepEqual(game.premove, move('b1c3'))
  assert.deepEqual(commands, ['g1f3'])
  pos.play(move('b8c6'))
  game.receive(frame(pos, 'Nc6'))
  game.receive(frame(pos, 'Nc6'))
  assert.deepEqual(commands, ['g1f3', 'b1c3'])
  assert.equal(game.premove, undefined)
  assert.equal(game.history.at(-1)?.san, 'Nc6')
})

test('an illegal or cancelled premove is discarded; underpromotion is retained', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (s) => commands.push(s)
  const setup = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  let pos = setup('7k/P7/8/8/8/8/8/7K b - - 0 1')
  game.receive(frame(pos, 'none', -1))
  const prom = move('a7a8')
  game.choose(prom.from)
  game.choose(prom.to)
  assert.deepEqual(game.promotion, prom)
  game.promote('knight')
  assert.deepEqual(game.premove, { ...prom, promotion: 'knight' })
  pos.play(move('h8h7'))
  game.receive(frame(pos, 'Kh7'))
  assert.deepEqual(commands, ['a7a8=N'])

  game.disconnect()
  pos = setup('7k/8/8/8/8/8/r6P/7K b - - 0 1')
  game.receive(frame(pos, 'none', -1))
  const push = move('h2h3')
  game.choose(push.from)
  game.choose(push.to)
  game.clearInput()
  assert.equal(game.premove, undefined)
  game.choose(push.from)
  game.choose(push.to)
  pos.play(move('a2h2'))
  game.receive(frame(pos, 'Rxh2+'))
  assert.equal(game.premove, undefined)
  assert.deepEqual(commands, ['a7a8=N'])
})

test('lobby counts unique unrated human offers for the selected clock only', () => {
  const game = new FicsGame()
  game.phase = 'idle'
  game.guest = 'GuestABCD'
  assert.equal(game.openOffers(), undefined)
  game.receive('<sc>')
  assert.equal(game.openOffers(), 0)
  const ad = (id: number, name: string, t = 3, i = 2, r = 'u', ti = '01', tp = 'blitz') =>
    '<s> ' + id + ' w=' + name + ' ti=' + ti + ' rt=0 t=' + t + ' i=' + i + ' r=' + r + ' tp=' + tp
  for (const line of [ad(1, 'Someone'), ad(2, 'Someone'), ad(3, 'GuestABCD'), ad(4, 'Rated', 3, 2, 'r'),
    ad(5, 'Computer', 3, 2, 'u', '02'), ad(6, 'Other', 2, 1, 'u', '00', 'lightning')]) game.receive(line)
  assert.equal(game.openOffers(), 1)
  assert.equal(game.openOffers('2+1'), 1)
  game.receive('<sr> 1 2')
  assert.equal(game.openOffers(), 0)
  game.disconnect()
  assert.equal(game.openOffers(), undefined)
})

test('capture premoves accept pawn diagonals, en passant, and promotion captures', () => {
  const setup = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
  const scenarios = [
    ['7k/8/3p4/4P3/8/8/8/7K b - - 0 1', 'd6d5', 'd5', 'e5d6', undefined, []],
    ['7k/3p4/8/4P3/8/8/8/7K b - - 0 1', 'd7d5', 'd5', 'e5d6', undefined, ['e5d6']],
    ['7k/8/8/4P3/2p5/8/8/7K b - - 0 1', 'c4c3', 'c3', 'e5d6', undefined, []],
    ['7k/8/2n5/4P3/8/8/8/7K b - - 0 1', 'c6d4', 'Nd4', 'e5d6', undefined, []],
    ['7k/4p3/8/3P4/8/8/8/7K b - - 0 1', 'e7e5', 'e5', 'd5e6', undefined, ['d5e6']],
    ['1r5k/P7/5p2/8/8/8/8/7K b - - 0 1', 'f6f5', 'f5', 'a7b8', 'knight', ['a7b8=N']],
    ['7k/8/3p4/4P3/8/5p2/8/7K b - - 0 1', 'f3f2', 'f2', 'e5d6', undefined, ['e5d6']],
    ['7k/6r1/4p3/4n3/8/8/8/4R2K b - - 0 1', 'e5c4', 'Nc4', 'e1e7', undefined, []],
    ['4r2k/6p1/8/4n3/8/8/8/4R2K b - - 0 1', 'e5c4', 'Nc4', 'e1e8', undefined, ['e1e8']],
  ] as const
  for (const [fen, reply, san, uci, role, expected] of scenarios) {
    const game = new FicsGame()
    game.guest = 'GuestABCD'
    const commands: string[] = []
    game.send = (command) => commands.push(command)
    const pos = setup(fen)
    game.receive(frame(pos, 'none', -1))
    const { from, to } = move(uci)
    game.choose(from)
    assert.ok(game.destinations(from).includes(to), fen)
    game.choose(to)
    if (role) game.promote(role)
    assert.ok(game.premove, fen)
    assert.deepEqual(commands, [], fen)
    pos.play(move(reply))
    game.receive(frame(pos, san))
    assert.deepEqual(commands, expected, fen)
    assert.equal(game.premove, undefined)
  }
})

test('a server result in the same delivery suppresses the queued move', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (command) => commands.push(command)
  const pos = Chess.default()
  pos.play(move('e2e4'))
  game.receive(frame(pos, 'none', -1))
  game.choose(move('g1f3').from)
  game.choose(move('g1f3').to)
  pos.play(move('e7e5'))
  game.receiveBatch([frame(pos, 'e5'), '{Game 42 (GuestABCD vs. Rival) Rival resigns} 1-0'])
  assert.deepEqual(commands, ['iset seekinfo 1'])
  assert.equal(game.premove, undefined)
  assert.equal(game.result()?.title, 'You won')
})

test('an open promotion picker keeps the capture when the turn changes', () => {
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  const commands: string[] = []
  game.send = (command) => commands.push(command)
  const pos = Chess.fromSetup(parseFen('1r5k/P7/5p2/8/8/8/8/7K b - - 0 1').unwrap()).unwrap()
  game.receive(frame(pos, 'none', -1))
  game.choose(move('a7b8').from)
  game.choose(move('a7b8').to)
  pos.play(move('f6f5'))
  game.receive(frame(pos, 'f5'))
  assert.deepEqual(game.promotion, move('a7b8'))
  game.promote('rook')
  assert.deepEqual(commands, ['a7b8=R'])
})

test('a pawn capture premove survives an authoritative coordinate-only reply with a different clock counter', () => {
  const pos = Chess.fromSetup(parseFen('7k/8/3p4/4P3/8/5p2/8/7K b - - 0 1').unwrap()).unwrap()
  const game = new FicsGame()
  game.guest = 'GuestABCD'
  game.receive(frame(pos, 'none', -1))
  const messages: string[] = []
  game.send = (line) => messages.push(line)
  const capture = move('e5d6')
  game.choose(capture.from)
  game.choose(capture.to)
  pos.play(move('f3f2'))
  const fields = frame(pos).split(' ')
  fields[15] = '1'
  fields[27] = 'P/f3-f2'
  game.receive(fields.join(' '))
  assert.deepEqual(messages, ['e5d6'])
})
