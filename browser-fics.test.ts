import assert from 'node:assert/strict'
import test from 'node:test'
import { timeseal, connectBrowserFics } from './fics-browser.ts'
import { FicsGame } from './fics-game.ts'
import { defaults, preferenceCookie, readPreferences } from './preferences.ts'

test('Timeseal frame uses the agreed binary terminator and fixed-time wire bytes', () => {
  assert.equal(Buffer.from(timeseal('guest', 123456789)).toString('hex'), 'cc7cbb76a7ccb279a5a57f81d8bac27871a7607f61717c79800a')
})

test('play preferences survive a cookie round-trip and unknown controls fall back to 3+2', () => {
  const prefs = { ...defaults, mode: 'fics', control: '2+1', desk: true, flat: true, depth: 3, battle: false } as const
  assert.deepEqual(readPreferences(preferenceCookie(prefs)), prefs)
  assert.equal(readPreferences(preferenceCookie({ ...defaults, control: 'bad' as '3+2' })).control, '3+2')
  assert.deepEqual(readPreferences('rook-crown=%FF'), defaults)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"desk":"false"}')).desk, false)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"flat":true}')).desk, false)
})

test('browser guest handshake keeps partial records and cancels queued seeks before login', t => {
  const original = globalThis.WebSocket
  let socket: MockSocket
  class MockSocket {
    static OPEN = 1
    readyState = 1
    onopen!: () => void
    onmessage!: (event: {data: string | Uint8Array}) => void
    onclose!: () => void
    sent: Uint8Array[] = []
    constructor() { socket = this }
    send(bytes: Uint8Array) { this.sent.push(bytes) }
    close() { this.readyState = 3; this.onclose() }
  }
  t.mock.method(Date, 'now', () => 34567)
  Object.assign(globalThis, { WebSocket: MockSocket })
  t.after(() => Object.assign(globalThis, { WebSocket: original }))
  const game = new FicsGame()
  const stop = connectBrowserFics(game, () => {})
  t.after(stop)
  const push = (data: string | Uint8Array) => socket.onmessage({data})
  socket!.onopen()
  game.seek('3+0')
  push('log')
  push('in: ')
  game.cancelSeek()
  push('Press return to enter the server as "Guest')
  push('ABCD": ')
  push(new TextEncoder().encode('Starting FICS session\nfics% <sc>\n<s> 1 w=Ri'))
  push('val ti=00 rt=0 t=2 i=1 r=u tp=lightning\nfics% ')
  assert.equal(game.guest, 'GuestABCD')
  assert.equal(game.openOffers('2+1'), 1)
  assert.equal(game.seeking, false)
  const commands = ['TIMESEAL2|ChessDuel64|web|', 'guest', '', 'iset ms 0', 'set style 12',
    'set formula !computer', 'iset pendinfo 1', 'iset seekremove 1', 'iset seekinfo 1', 'set seek 1']
  assert.deepEqual(socket!.sent, commands.map(command => timeseal(command)))
  push('Rival tells you: fics% <sr> 1\n')
  assert.equal(game.openOffers('2+1'), 1)
  game.acceptOffer(game.offers![0])
  assert.deepEqual(socket!.sent.at(-1), timeseal('play 1'))
  socket!.close()
  assert.equal(game.seeking, false)
  assert.equal(game.phase, 'offline')
  stop()
  game.connecting()
  push('fics% <sc>\n')
  socket!.close()
  assert.equal(game.phase, 'connecting')
})
