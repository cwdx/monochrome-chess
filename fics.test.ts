import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import type { NormalMove } from 'chessops/types'
import { parseUci } from 'chessops/util'
import { isLive } from './companion/commands.ts'
import { FicsGame, parseStyle12 } from './fics-game.ts'
import { OpenGames } from './open-games.ts'

function session(registered = false) {
  const game = new FicsGame()
  const wire: string[] = []
  game.guest = registered ? 'Scout' : 'GuestABCD'
  game.registered = registered
  game.send = (cmd) => wire.push(cmd)
  game.ready()
  return { game, wire }
}

const move = (uci: string) => parseUci(uci) as NormalMove
const setup = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
function frame(pos = Chess.default(), san = 'none', names = 'GuestABCD Earl', relation = 1) {
  const [board, turn, rights, ep, half, full] = makeFen(pos.toSetup()).split(' ')
  const ranks = board.replace(/\d/g, (n) => '-'.repeat(+n)).replaceAll('/', ' ')
  const castles = [...'KQkq'].map((c) => +rights.includes(c)).join(' ')
  const file = 'abcdefgh'.indexOf(ep[0])
  return `<12> ${ranks} ${turn.toUpperCase()} ${file} ${castles} ${half} 42 ${names} ${relation} 180 2 39 39 10 9 ${full} none (0:01) ${san} 0 1`
}

test('only FICS confirms moves, clocks and results, even across refreshes', (t) => {
  const { game, wire } = session()
  t.mock.method(performance, 'now', () => 1000)
  const pos = Chess.default()
  const start = frame(pos)
  assert.equal(parseStyle12(start.replace(' 10 ', ' bad ')), undefined)
  game.receive(start)
  assert.equal(game.clocks(1333)?.white, '0:09.7')
  assert.equal(game.clocks(12000)?.white, '0:00.0')
  assert.equal(game.result(), undefined)
  assert.ok(game.play(move('e2e4')))
  game.receive(start)
  assert.equal(game.play(move('d2d4')), false)
  assert.equal(game.history.length, 0)
  pos.play(move('e2e4'))
  const reply = frame(pos, 'e4')
  game.receiveBatch([reply, reply, '{Game 42 (Other vs. Earl) Earl resigns} 1-0'])
  assert.deepEqual(
    game.history.map((h) => h.san),
    ['e4']
  )
  assert.equal(game.phase, 'playing')
  game.choose(move('g1f3').from)
  game.choose(move('g1f3').to)
  pos.play(move('e7e5'))
  game.receiveBatch([frame(pos, 'e5'), '{Game 42 (GuestABCD vs. Earl) Earl resigns} 1-0'])
  assert.equal(game.result()?.title, 'You won')
  assert.ok(!wire.includes('g1f3'))
})

test('castling notation never goes through promotion formatting', () => {
  for (const [uci, expected] of [
    ['e8c8', 'O-O-O'],
    ['e8g8', 'O-O'],
  ]) {
    const { game, wire } = session()
    game.receive(frame(setup('r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1'), 'none', 'Earl GuestABCD'))
    assert.equal(game.flip, true)
    assert.ok(game.play(move(uci)))
    assert.equal(wire.at(-1), expected)
  }
})

test('premoves are rechecked for legality and fire once after confirmation', () => {
  for (const [fen, reply, uci, expected] of [
    ['7k/3p4/8/4P3/8/8/8/7K b - - 0 1', 'd5', 'e5d6', ['e5d6']],
    ['7k/8/3p4/4P3/8/8/8/7K b - - 0 1', 'd5', 'e5d6', []],
    ['1r5k/P7/5p2/8/8/8/8/7K b - - 0 1', 'f5', 'a7b8', ['a7b8=N']],
  ] as const) {
    const { game, wire } = session()
    wire.length = 0
    const pos = setup(fen)
    game.receive(frame(pos))
    const { from, to } = move(uci)
    game.choose(from)
    game.choose(to)
    if (game.promotion) game.promote('knight')
    assert.ok(game.premove)
    assert.deepEqual(wire, [])
    pos.play(parseSan(pos, reply)!)
    const record = frame(pos, reply)
    game.receiveBatch([record, record])
    assert.deepEqual(wire, expected)
  }
})

const rated = '<s> 7 w=Earl ti=00 rt=1700P t=3 i=2 r=r tp=blitz'
test('rated offers require opt-in, a member and the original listing', () => {
  const { game, wire } = session(true)
  game.receiveBatch([rated, rated.replace('7 w', '8 w').replace('ti=00', 'ti=02')])
  assert.equal(game.openOffers(), 0)
  game.rated = true
  assert.equal(game.openOffers(), 1)
  const list = new OpenGames()
  list.command(game, 'down', false)
  const stale = game.offers![0]
  assert.equal(stale.rating, '1700P')
  game.receiveBatch(['<sr> 7', rated.replace('Earl', 'Knight')])
  list.command(game, 'enter', false)
  assert.equal(game.acceptOffer(stale), false)
  assert.equal(game.seeking, false)
  assert.ok(game.acceptOffer(game.offers![0]))
  assert.equal(wire.at(-1), 'play 7')
  const guest = session()
  guest.game.rated = true
  guest.game.receive(rated)
  assert.equal(guest.game.openOffers(), 0)
  assert.equal(guest.game.challenge('Knight\nseek 3 2', '3+2'), false)
  guest.game.seek()
  assert.equal(guest.wire.at(-1), 'seek 3 2 unrated formula')
})

test('requested tables ignore other accounts and private results, and clear on disconnect', () => {
  const { game, wire } = session(true)
  assert.equal(wire.at(-1), 'finger Scout /bls r')
  const result = '1: + 1600 W 1521 Knight [ br 2 12] A84 Res'
  game.showPlayer('Earl')
  game.receiveBatch([
    'Finger of Other:',
    'Blitz 9999 90.1 1 2 3 6',
    'Finger of scout:',
    'Blitz 1500E 75.3 28 10 2 40',
    'Timeseal : On',
    'Lightning 1800 90.1 1 2 3 6',
    'History for Scout:',
    result,
    'History for Earl:',
    result.replace(' br', 'pbr'),
    result,
  ])
  assert.deepEqual(game.myRatings, [{ category: 'Blitz', rating: '1500E', wins: 28, losses: 10, draws: 2 }])
  assert.deepEqual(
    game.past.map((r) => r.opponent),
    ['Knight']
  )
  game.disconnect()
  assert.equal(game.myRating, undefined)
  assert.equal(game.past.length, 0)
  assert.equal(game.seek(), false)
  assert.equal(game.needsLogin, true)
})

test('resume targets only the selected online opponent and waits for the server board', () => {
  const { game, wire } = session(true)
  assert.ok(game.loadStored())
  game.receiveBatch([
    'Stored games of Other:',
    '1: W Rival Y [ br 3 2]',
    'Stored games of Scout:',
    '1: W Earl Y [ br 3 2]',
    '2: B Knight N [ bu 3 2]',
  ])
  assert.equal(game.resumeStored(game.stored[1]), false)
  assert.equal(game.resumeStored({ ...game.stored[0] }), false)
  assert.ok(game.resumeStored(game.stored[0]))
  assert.equal(wire.at(-1), 'resume Earl')
  assert.equal(game.canSelect(), false)
  game.receive(frame(Chess.default(), 'none', 'Scout Earl'))
  assert.equal(game.canSelect(), true)
  assert.equal(game.matchRated, true)
})

test('rematches preserve the confirmed clock, stakes and reversed colours', () => {
  for (const [color, stakes, command] of [
    ['black', 'rated', 'match Earl 3 2 rated black'],
    ['white', 'unrated', 'match Earl 3 2 rated black'],
    ['white', 'rated', 'accept 20'],
  ]) {
    const { game, wire } = session(true)
    game.receiveBatch([
      'Creating: Scout (1500) Earl (2100) rated blitz 3 2',
      frame(Chess.default(), 'none', 'Scout Earl'),
      '{Game 42 (Scout vs. Earl) Earl resigns} 1-0',
      `<pf> 20 w=Earl t=match p=Earl (2100) [${color}] Scout (1501) ${stakes} blitz 3 2`,
    ])
    game.control = '5+0'
    assert.ok(game.rematch())
    assert.equal(wire.at(-1), command)
  }
})

test('spectator replay verifies the score, stays read-only and never follows a recycled ID', () => {
  const { game, wire } = session()
  const row = '42 1520P Scout 2100 Earl [ sr 60 10]'
  game.listGames()
  game.receiveBatch([row.replace(' sr', 'psr'), row, '1 game displayed'])
  assert.equal(game.games?.length, 1)
  assert.ok(game.watch(game.games![0]))
  const pos = Chess.default()
  const advance = (san: string) => {
    pos.play(parseSan(pos, san)!)
    return frame(pos, san, 'Scout Earl', 0)
  }
  advance('e4')
  game.receive(advance('e5'))
  assert.equal(wire.at(-1), 'moves 42')
  assert.deepEqual(
    [game.whiteRating, game.blackRating, game.matchControl, game.control],
    ['1520P', '2100', '60+10', '3+2']
  )
  game.receiveBatch(['Movelist for game 42:', '1. d4 d5'])
  assert.equal(game.history.length, 0)
  game.stopWatching()
  assert.ok(game.rewatch())
  game.receive(frame(pos, 'e5', 'Scout Earl', 0))
  game.receiveBatch(['Movelist for game 42:', advance('Nf3'), '1. e4 (0:01) e5 (0:02)'])
  assert.equal(game.partial, false)
  game.jump(1)
  game.receive(advance('Nc6'))
  assert.equal(game.rewound?.history.at(-1)?.san, 'e4')
  assert.ok(isLive(game.rewound!))
  assert.equal(game.history.at(-1)?.san, 'Nc6')
  assert.equal(game.canSelect(), false)
  assert.equal(game.offerDraw(), false)
  game.stopWatching()
  assert.ok(game.rewatch())
  game.receive(frame(pos, 'Nc6', 'Other Earl', 0))
  assert.equal(wire.at(-1), 'unobserve 42')
  assert.equal(game.rivals.lastWatch, undefined)
})
