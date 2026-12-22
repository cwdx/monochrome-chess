import assert from 'node:assert/strict'
import test from 'node:test'
import { FicsGame, parseStyle12 } from './fics-game.ts'
import { category } from './fics-profile.ts'

function session(registered = true) {
  const game = new FicsGame()
  const wire: string[] = []
  game.send = (cmd) => wire.push(cmd)
  game.guest = registered ? 'Archer' : 'GuestABCD'
  game.registered = registered
  game.ready()
  return { game, wire }
}

const board =
  '<12> rnbqkbnr pppppppp -------- -------- -------- -------- PPPPPPPP RNBQKBNR W -1 1 1 1 1 0 42 Archer Hunter 1 3 2 39 39 180 180 1 none (0:00) none 0 0'
const gameInfo = '<g1> 42 p=0 t=blitz r=1 u=1,1 it=3,3 i=2,2 pt=0 rt=1586E,2100  ts=1,0'
const profile = [
  'Statistics for Archer(GM)   On for: 55   Idle: 0',
  'rating     RD     win   loss   draw  total   best',
  'Blitz     1586E     75.3     28     10      2     40   1936 (01-Jun-95)',
  'Standard  ----     350.0      0      0      0      0',
  'Lightning 1288P     92.3     13      6      1     20   1838 (03-Jun-95)',
]
const unrated = '<s> 12 w=GuestEFGH ti=01 rt=0 t=3 i=2 r=u tp=blitz a=f'
const rated = '<s> 13 w=Hunter ti=00 rt=1700P t=3 i=2 r=r tp=blitz a=t'

test('only own requested statistics are retained and selected by the clock', () => {
  const { game, wire } = session()
  assert.ok(wire.includes('iset defprompt 1'))
  assert.ok(wire.includes('iset gameinfo 1'))
  assert.equal(wire.at(-1), 'finger Archer /bls r')
  assert.ok(!wire.some((line) => line.startsWith('set formula')))
  game.receiveBatch([
    profile[2],
    'Hunter tells you: ' + profile[0],
    profile[2],
    profile[0].replace('Archer', 'ArcherLong'),
    profile[2],
  ])
  assert.deepEqual(game.myRatings, [])
  game.receiveBatch([...profile, 'Wild 1111 90.1 1 2 3 6', 'Statistics for Archer', 'Blitz 9999 90.1 1 2 3 6'])
  assert.deepEqual(game.myRatings, [
    { category: 'Blitz', rating: '1586E', wins: 28, losses: 10, draws: 2 },
    { category: 'Standard', rating: '----', wins: 0, losses: 0, draws: 0 },
    { category: 'Lightning', rating: '1288P', wins: 13, losses: 6, draws: 1 },
  ])
  assert.equal(game.myRating, '1586E')
  game.control = '2+1'
  assert.equal(game.myRating, '1288P')
  assert.equal(category('3+0'), 'Blitz')
  assert.equal(category('15+0'), 'Standard')
  assert.equal(parseStyle12(board)?.control, '3+2')
  assert.equal(parseStyle12(board.replace('1 3 2 39', '1 180 2 39'))?.control, '3+2')
})

test('the live Finger header admits a partial ratings table only for the signed-in player', () => {
  const { game } = session()
  game.receiveBatch([
    'Other tells you: Finger of Archer:',
    profile[2],
    'Finger of SomeoneElse:',
    profile[2],
    'Finger of archer:',
    'rating     RD      win    loss    draw   total   best',
    'Blitz      1520    350.0       3       1       0       4',
    'Standard   1600    350.0       1       1       1       3',
    'Timeseal  : On',
    profile[4],
  ])
  assert.deepEqual(game.myRatings.map(row => [row.category, row.rating]), [['Blitz', '1520'], ['Standard', '1600']])
  assert.equal(game.myRating, '1520')
  game.control = '2+1'
  assert.equal(game.myRating, undefined)
})

test('rated play is opt-in, excludes guests and computers and rechecks the selected offer at acceptance', () => {
  const { game, wire } = session()
  game.receiveBatch([
    unrated,
    rated,
    rated.replace('13', '14').replace('ti=00', 'ti=02'),
    rated.replace('13', '15').replace('ti=00', 'ti=01'),
  ])
  assert.equal(game.rated, false)
  assert.equal(game.openOffers(), 1)
  const casual = game.offers![0]
  assert.equal(casual.rating, 'Guest')
  game.rated = true
  assert.equal(game.acceptOffer(casual), false)
  assert.equal(game.openOffers(), 1)
  const offer = game.offers![0]
  assert.equal(offer.rating, '1700P')
  assert.ok(game.seek())
  assert.equal(wire.at(-1), 'seek 3 2 rated formula')
  game.cancelSeek()
  game.rated = false
  assert.equal(game.acceptOffer(offer), false)
  game.rated = true
  assert.ok(game.acceptOffer(offer))
  assert.equal(wire.at(-1), 'play 13')
  game.receive(board)
  assert.equal(game.matchRated, true)
  assert.equal(game.blackRating, '1700P')
})

test('guest sessions cannot opt into rated play or request profiles', () => {
  const { game, wire } = session(false)
  assert.ok(wire.includes('set formula !computer'))
  game.rated = true
  game.receiveBatch([...profile, rated, unrated])
  assert.deepEqual(game.myRatings, [])
  assert.ok(!wire.some((line) => line.startsWith('finger ')))
  assert.deepEqual(
    game.offers?.map((ad) => ad.id),
    [12]
  )
  assert.ok(game.seek())
  assert.equal(wire.at(-1), 'seek 3 2 unrated formula')
  game.cancelSeek()
  assert.ok(game.challenge('Archer', '3+0'))
  assert.equal(wire.at(-1), 'match Archer 3 0 unrated')
  game.cancelSeek()
  game.receive('<pf> 91 w=Archer t=match p=Archer (1586E) GuestABCD (++++) unrated blitz 3 0')
  assert.equal(game.challenger, 'Archer')
  assert.ok(game.answerChallenge(true))
  assert.equal(wire.at(-1), 'accept 91')
})

test('game ratings follow the confirmed game only and the player profile refreshes after a result', () => {
  const { game, wire } = session()
  game.receiveBatch([...profile, gameInfo, board])
  assert.equal(game.whiteRating, '1586E')
  assert.equal(game.blackRating, '2100')
  assert.equal(game.matchRated, true)
  assert.equal(game.matchType, 'Blitz')
  game.receiveBatch([
    gameInfo.replace('42', '43').replace('1586E', '2500'),
    'Message: ' + gameInfo.replace('1586E', '1900'),
  ])
  assert.equal(game.whiteRating, '1586E')
  game.receive('{Game 42 (Archer vs. Hunter) Hunter resigns} 1-0')
  assert.equal(game.myRating, undefined)
  assert.equal(wire.filter((cmd) => cmd === 'finger Archer /bls r').length, 2)
  game.receiveBatch(profile.map((line) => line.replace('1586E', '1600').replace('Archer(GM)', 'Archer:')))
  assert.equal(game.myRating, '1600')
  assert.equal(game.whiteRating, '1586E')
  game.receiveBatch([gameInfo.replace('42', '44'), board.replace('42', '43')])
  assert.equal(game.whiteRating, '1600')
  assert.equal(game.blackRating, undefined)
  assert.equal(game.matchRated, undefined)
  game.receive('Game 43: Archer (1600) Hunter (2077P) rated blitz 3 2')
  assert.equal(game.blackRating, '2077P')
  assert.equal(game.matchRated, true)
})

test('creation text matches both names before the board can display ratings', () => {
  const { game } = session(false)
  const position = board.replace('Archer', 'GuestABCD')
  const header = 'Creating: GuestABCD (++++) Hunter (1950) unrated blitz 3 2'
  game.receiveBatch([header.replace('Hunter', 'Other'), position])
  assert.equal(game.blackRating, undefined)
  game.receive('{Game 42 (GuestABCD vs. Hunter) Game aborted} *')
  game.receiveBatch([header, position.replace('42', '43')])
  assert.equal(game.blackRating, '1950')
  assert.equal(game.whiteRating, 'Guest')
  assert.equal(game.matchRated, false)
})

test('observation keeps both ratings and the actual control without altering the lobby or requesting a player profile', () => {
  const { game, wire } = session()
  game.listGames()
  const row = '42 1820P Scout 2150 Earl [ sr 60 10] 58:23 - 51:40 (38-37) W: 8'
  const position = board.replace('Archer Hunter 1 3 2', 'Scout Earl 0 60 10')
  game.receiveBatch([row.replace('42', '43').replace(' sr', 'psr'), row, '1 game displayed'])
  assert.equal(game.games?.length, 1)
  assert.ok(game.watch(game.games![0]))
  game.receive(position)
  assert.equal(game.matchRated, true)
  assert.equal(game.whiteRating, '1820P')
  assert.equal(game.blackRating, '2150')
  assert.equal(game.matchControl, '60+10')
  assert.equal(game.matchType, 'Standard')
  assert.equal(game.control, '3+2')
  game.receive('<g1> 42 p=0 t=standard r=1 u=1,1 it=60,60 i=10,10 pt=0 rt=1821 ,2150E ts=1,1 extra=2')
  assert.equal(game.whiteRating, '1821')
  assert.equal(game.blackRating, '2150E')
  assert.equal(game.canSelect(), false)
  game.stopWatching()
  assert.equal(game.whiteRating, undefined)
  assert.equal(game.blackRating, undefined)
  assert.ok(game.watch(game.games![0]))
  game.receiveBatch([position, '{Game 42 (Scout vs. Earl) Game drawn} 1/2-1/2'])
  assert.equal(wire.filter((cmd) => cmd.startsWith('finger ')).length, 1)
  assert.equal(game.rematch(), false)
})

test('losing an authenticated connection clears the profile and requires an explicit new session', () => {
  const { game, wire } = session()
  let reconnects = 0
  game.reconnect = () => reconnects++
  game.rated = true
  game.receiveBatch([...profile, rated])
  game.disconnect()
  assert.equal(game.needsLogin, true)
  assert.equal(game.registered, false)
  assert.equal(game.rated, false)
  assert.equal(game.guest, undefined)
  assert.deepEqual(game.myRatings, [])
  assert.equal(game.seek(), false)
  assert.equal(game.challenge('Archer', '5+0'), false)
  game.listGames()
  assert.equal(reconnects, 0)
  game.connecting()
  game.guest = 'GuestABCD'
  game.ready()
  assert.equal(game.needsLogin, false)
  assert.ok(!wire.some((cmd) => /^(?:seek|match|games) /.test(cmd)))
})
