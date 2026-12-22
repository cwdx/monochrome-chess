import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { makeFen } from 'chessops/fen'
import { parseSan } from 'chessops/san'
import { isLive } from './companion/commands.ts'
import { FicsGame } from './fics-game.ts'
import { Rivals } from './fics-history.ts'
import { FicsPanels } from './fics-panels.ts'
import { OpenGames } from './open-games.ts'
import { MenuBar } from './menu.ts'
import { Surface } from './ink.ts'
import { TerminalMenu } from './terminal-menu.ts'

const board = (score: string, observer = true) => {
  const pos = Chess.default()
  const moves = score.split(' ').filter(Boolean)
  for (const san of moves) pos.play(parseSan(pos, san)!)
  const [fen, side, , , half, full] = makeFen(pos.toSetup()).split(' ')
  const ranks = fen.replace(/\d/g, (n) => '-'.repeat(+n)).replaceAll('/', ' ')
  return `<12> ${ranks} ${side.toUpperCase()} -1 1 1 1 1 ${half} 42 Scout Earl ${observer ? 0 : 1} 3 2 39 39 100 120 ${full} none (0:01) ${moves.at(-1) ?? 'none'} 0 0`
}

function session(registered = false) {
  const f = new FicsGame()
  f.guest = registered ? 'Scout' : 'GuestABCD'
  f.registered = registered
  const wire: string[] = []
  f.send = (s) => wire.push(s)
  f.ready()
  wire.length = 0
  return { f, wire }
}

function observe(score = 'e4 e5') {
  const { f, wire } = session()
  f.listGames()
  f.receive('42 1520 Scout 2100 Earl [ br 3 2] 1:40 - 2:00 (39-39) W: 2')
  assert.ok(f.watch(f.games![0]))
  f.receive(board(score))
  return { f, wire }
}

const score = ['Movelist for game 42:', 'Move White Black', '1. e4 (0:01.000) e5 (0:03.002)']

test('a midgame score can arrive after the next live move without rewinding play or enabling help', () => {
  const { f, wire } = observe()
  assert.equal(f.partial, true)
  assert.equal(wire.at(-1), 'moves 42')
  f.receiveBatch([...score.slice(0, 2), board('e4 e5 Nf3'), score[2]])
  assert.equal(f.partial, false)
  assert.deepEqual(
    f.history.map((h) => h.san),
    ['e4', 'e5', 'Nf3']
  )
  f.jump(1)
  const frozen = makeFen(f.rewound!.pos.toSetup())
  assert.equal(f.rewound?.history.length, 1)
  assert.ok(isLive(f))
  assert.ok(isLive(f.rewound!))
  assert.equal(f.canSelect(), false)
  f.receive(board('e4 e5 Nf3 Nc6'))
  assert.equal(f.history.length, 4)
  assert.equal(f.watchIndex, 1)
  assert.equal(makeFen(f.rewound!.pos.toSetup()), frozen)
  assert.equal(f.rewound?.clocks()?.turn, 'white')
  assert.equal(f.rewound?.pos.turn, 'black')
  f.jump(f.history.length)
  assert.equal(f.rewound, undefined)
  assert.equal(f.history.at(-1)?.san, 'Nc6')
  assert.deepEqual(wire, ['games /bls', 'observe 42', 'moves 42'])
})

test('a different game, an invalid score or a legal but divergent score cannot overwrite a server position', () => {
  for (const lines of [
    ['Movelist for game 41:', score[2]],
    [score[0], '1. e4 (0:01) e8 (0:01)'],
    [score[0], '1. d4 (0:01) d5 (0:01)'],
  ]) {
    const { f, wire } = observe()
    const live = makeFen(f.pos.toSetup())
    f.receiveBatch(lines)
    assert.equal(f.partial, true)
    assert.equal(f.history.length, 0)
    assert.equal(makeFen(f.pos.toSetup()), live)
    f.receive(board('e4 e5 Nf3 Nc6'))
    assert.equal(wire.at(-1), 'moves 42')
    f.receiveBatch([...score, '2. Nf3 (0:00) Nc6 (0:01)'])
    assert.equal(f.partial, false)
    assert.equal(f.history.length, 4)
  }
})

test('a watch target survives restart but a recycled ID cannot redirect to another match', () => {
  const { f: first } = observe()
  const { f, wire } = session()
  f.rivals.load({ watching: first.rivals.lastWatch })
  assert.ok(f.rewatch())
  assert.equal(wire.at(-1), 'observe 42')
  f.receive(board('e4').replace('Scout', 'Another'))
  assert.equal(f.phase, 'idle')
  assert.equal(wire.at(-1), 'unobserve 42')
  assert.equal(f.rivals.lastWatch, undefined)
  f.rivals.load({ watching: first.rivals.lastWatch })
  f.listGames()
  f.receiveBatch(['42 1650 Another 2300 Person [ br 3 2] 2:10 - 2:11 (39-39) W: 10', '1 game displayed'])
  assert.equal(f.rewatch(), false)
  assert.equal(f.games?.[0].white, 'Another')
  assert.equal(wire.at(-1), 'games /bls')
  const clean = new Rivals()
  clean.load({ watching: { id: '42\nseek 3 2', white: 'Scout', black: 'Earl', control: '3+2' } })
  assert.equal(clean.lastWatch, undefined)
})

test('no blanket resume or accidental seek, only explicitly selected stored opponents go on the wire', () => {
  const { f, wire } = session(true)
  const panel = new FicsPanels()
  panel.open(f, 'stored')
  const row = '1: W Earl Y [ br 3 2]  0-0 B24 A01 Mon Jan 19, 16:58 CST 1998'
  f.receiveBatch([
    'Stored games of Other:',
    row,
    'Stored games of Scout:',
    row,
    row.replace('Earl Y', 'Knight N'),
    row.replace('br', 'wr'),
  ])
  assert.equal(f.stored.length, 2)
  assert.deepEqual(wire, ['refresh', 'stored'])
  assert.equal(f.resumeStored(f.stored[1]), false)
  assert.equal(f.resumeStored({ ...f.stored[0] }), false)
  assert.equal(panel.command(f, 'stored', 'continue-Knight'), undefined)
  assert.equal(panel.command(f, 'stored', 'continue-Earl'), 'lobby')
  assert.equal(wire.at(-1), 'resume Earl')
  assert.equal(f.phase, 'seeking')
  assert.equal(f.clocks(), undefined)
  assert.equal(f.canSelect(), false)
  f.receive(board('e4 e5', false))
  assert.equal(f.phase, 'playing')
  assert.equal(f.matchRated, true)
  assert.equal(f.canSelect(), true)
  assert.equal(wire.at(-1), 'moves 42')
  const guest = session()
  assert.equal(guest.f.loadStored(), false)
  assert.deepEqual(guest.wire, [])
})

test('rated rematch keeps the server clock and never accepts a casual counteroffer by mistake', () => {
  const { f, wire } = session(true)
  f.receiveBatch([
    'Creating: Scout (1500) Earl (2100) rated blitz 3 2',
    board('', false),
    '{Game 42 (Scout vs. Earl) Earl resigns} 1-0',
  ])
  f.control = '5+0'
  f.receive('<pf> 19 w=Earl t=match p=Earl (2100) Scout (1501) unrated blitz 3 2')
  assert.ok(f.rematch())
  assert.equal(wire.at(-1), 'match Earl 3 2 rated black')
  f.cancelSeek()
  f.receiveBatch([
    'Creating: Scout (1500) Earl (2100) rated blitz 3 2',
    board('', false),
    '{Game 42 (Scout vs. Earl) Earl resigns} 1-0',
  ])
  f.receive('<pf> 20 w=Earl t=match p=Earl (2100) Scout (1501) rated blitz 3 2')
  assert.equal(f.challengeRated, true)
  assert.ok(f.rematch())
  assert.equal(wire.at(-1), 'accept 20')
})

test('history and favourites are player-specific, private games and other profile text are ignored', () => {
  const { f, wire } = session(true)
  const m = new MenuBar()
  f.receiveBatch(['<sc>', '<s> 7 w=Earl ti=00 rt=1720P t=2 i=1 r=u tp=lightning'])
  const offers = m.offers
  offers.command(f, 'down', false)
  m.directory.open(f, 'players', offers)
  assert.equal(wire.at(-1), 'history Earl')
  const row = '23: + 1681 W 1521 Opponent [ br 2 12] A84 Res Fri Apr 21 06:29:12 1995'
  f.receiveBatch([
    'History for Scout:',
    row,
    'Someone tells you: History for Earl:',
    row,
    'History for Earl:',
    row.replace('[ br', '[pbr'),
    row,
  ])
  assert.equal(f.past.length, 1)
  assert.equal(f.past[0].opponent, 'Opponent')
  m.directory.command(f, 'players', 'favourite')
  m.sheet = 'players'
  const lines = new TerminalMenu(m, f).lines(50, 16)
  assert.match(lines!.join('\n'), /Won.*Opponent.*1521.*2\+12/)
  assert.ok(f.favourite('Earl'))
  offers.command(f, 'filter', false)
  assert.equal(offers.filter, 'Starred')
  assert.equal(offers.list(f, false).rows?.length, 1)
  f.guest = 'Someone'
  assert.equal(offers.list(f, false).rows?.length, 0)
})

test('restart preserves a separate best of five per opponent and rolls over after a win', () => {
  const book = new Rivals()
  let data: unknown
  book.save = (current) => (data = structuredClone(current))
  book.toggle('Scout', 'Earl')
  book.result('Scout', 'Earl', 1)
  book.result('Scout', 'Knight', 0)
  book.result('Scout', 'Earl', 1)
  const restored = new Rivals()
  restored.load(data)
  assert.equal(restored.list('Scout')[0].opponent, 'Earl')
  assert.equal(restored.get('Scout', 'Earl')?.star, true)
  assert.equal(restored.result('Scout', 'Earl', 1)?.games, 3)
  assert.equal(restored.result('Scout', 'Earl', 0)?.games, 1)
  assert.equal(restored.get('Scout', 'Earl')?.won, 3)
  assert.equal(restored.get('Scout', 'Knight')?.lost, 1)
})

test('seek graph supports filters and can select a dot without joining until confirmation', () => {
  const { f, wire } = session()
  f.receiveBatch([
    '<sc>',
    '<s> 7 w=Earl ti=00 rt=1520P t=2 i=1 r=u tp=lightning',
    '<s> 8 w=Knight ti=00 rt=2200 t=3 i=2 r=u tp=blitz',
  ])
  const list = new OpenGames()
  list.command(f, 'graph', false)
  const screen = new Surface(376, 432)
  list.draw(screen, f, false)
  assert.match(list.chart(f.offers!).join('\n'), /2000\+.*1/)
  const x = 12 + 43 + 37
  const y = 75 + 48 + 9 + 68
  list.pointer(x, y, 'press')
  assert.equal(list.pointer(x, y, 'release'), 'select')
  assert.equal(list.selection?.id, 7)
  assert.deepEqual(wire, [])
  f.receiveBatch(['<sr> 7', '<s> 7 w=NewName ti=00 rt=1580 t=2 i=1 r=u tp=lightning'])
  list.command(f, 'enter', false)
  assert.deepEqual(wire, [])
})
