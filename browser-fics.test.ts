import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { timeseal, connectFicsSocket, ficsWebSocket } from './fics-websocket.ts'
import { validLogin } from './fics-profile.ts'
import { FicsGame } from './fics-game.ts'
import { defaults, preferenceCookie, readPreferences } from './preferences.ts'

test('Timeseal frame uses the agreed binary terminator and fixed-time wire bytes', () => {
  assert.equal(
    Buffer.from(timeseal('guest', 123456789)).toString('hex'),
    'cc7cbb76a7ccb279a5a57f81d8bac27871a7607f61717c79800a'
  )
})

test('play preferences survive a cookie round-trip and unknown controls fall back to 3+2', () => {
  const prefs = { ...defaults, mode: 'fics', control: '2+1', desk: true, flat: true, depth: 3, battle: false } as const
  assert.deepEqual(readPreferences(preferenceCookie(prefs)), prefs)
  assert.equal(readPreferences(preferenceCookie({ ...defaults, control: 'bad' as '3+2' })).control, '3+2')
  assert.deepEqual(readPreferences('rook-crown=%FF'), defaults)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"desk":"false"}')).desk, false)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"flat":true}')).desk, false)
})

function fixture(t: TestContext, login?: { handle: string; password: string }) {
  const original = globalThis.WebSocket
  let socket: MockSocket
  class MockSocket {
    static OPEN = 1
    static CLOSED = 3
    readyState = 1
    onopen!: () => void
    onmessage!: (event: { data: string | Uint8Array }) => void
    onclose!: () => void
    onerror!: () => void
    sent: Uint8Array[] = []
    constructor(url: string) {
      assert.equal(url, ficsWebSocket)
      socket = this
    }
    send(bytes: Uint8Array) {
      this.sent.push(bytes)
    }
    close() {
      this.readyState = 3
      this.onclose()
    }
  }
  t.mock.method(Date, 'now', () => 34567)
  Object.assign(globalThis, { WebSocket: MockSocket })
  t.after(() => Object.assign(globalThis, { WebSocket: original }))
  const game = new FicsGame()
  const stop = connectFicsSocket(game, () => {}, login)
  t.after(stop)
  const push = (data: string | Uint8Array) => socket.onmessage({ data })
  socket!.onopen()
  return { socket: socket!, game, push, stop }
}

test('guest handshake preserves split records and honours cancelled seeks', (t) => {
  const { game, push, socket } = fixture(t)
  game.seek('3+0')
  push('login: ')
  game.cancelSeek()
  push('Press return to enter the server as "Guest')
  push('ABCD": ')
  push(new TextEncoder().encode('Starting FICS session\nfics% <sc>\n<s> 1 w=Ri'))
  push('val ti=00 rt=0 t=2 i=1 r=u tp=lightning\nfics% ')
  push('Rival tells you: fics% <sr> 1\n')
  assert.equal(game.guest, 'GuestABCD')
  assert.equal(game.openOffers('2+1'), 1)
  assert.equal(game.seeking, false)
  assert.ok(game.acceptOffer(game.offers![0]))
  assert.deepEqual(socket.sent.at(-1), timeseal('play 1'))
})

const signIn = { handle: 'bishop', password: 'only-a-fixture!' }

test('registered login requires an ordinary FICS handle and a single printable Timeseal field', () => {
  assert.equal(ficsWebSocket, 'wss://www.freechess.org:5001')
  assert.equal(validLogin(signIn), true)
  for (const handle of ['Guest', 'ab', 'guest42', 'abc\n', 'a'.repeat(18), 'abcd;guest']) {
    assert.equal(validLogin({ ...signIn, handle }), false)
  }
  for (const password of ['', '   ', 'abc\n', 'abc\r', '\x00', '\x18', 'å', 'x'.repeat(129)]) {
    assert.equal(validLogin({ ...signIn, password }), false)
  }
})

test('only the confirmed account may sign in and credentials bypass game commands', (t) => {
  const { game, socket, push } = fixture(t, signIn)
  const commands = t.mock.method(game, 'send')
  assert.equal(game.seek('3+2'), false)
  push('Welcome to FICS.\r\nlog')
  push('in: ')
  push('"Bishop" is a registered name. If it is yours, type the password.\r\n\r\npass')
  push(Uint8Array.of(...Buffer.from('word: '), 255, 251, 1))
  assert.deepEqual(socket.sent.at(-1), timeseal(signIn.password))
  assert.equal(commands.mock.callCount(), 0)
  push('\r\n**** Starting FICS session as Bish')
  assert.equal(game.registered, false)
  push('op(FM) ****\r\nwelcome\r\ncustom% ')
  assert.equal(game.registered, true)
  assert.equal(game.guest, 'Bishop')
  assert.ok(!JSON.stringify(game).includes(signIn.password))
  const count = socket.sent.length
  push('Rival tells you: password: \npassword: \nlogin: ')
  assert.equal(socket.sent.length, count)
  socket.close()
  assert.equal(game.needsLogin, true)
  assert.equal(game.guest, undefined)
})

test('a spurious prompt, rejected identity or cancellation cannot leak or replay credentials', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const [challenge, response] of [
    ['"Other" is a registered name.\npassword: '],
    ['A stranger tells you:\npassword: '],
    ['Press return to enter the server as "Bishop":'],
    ['password: ', '**** Starting FICS session as Other ****'],
    ['password: ', '**** Starting FICS session as Bishop(U) ****'],
    ['password: ', 'Invalid password.\nlogin: '],
    ['password: ', 'password: '],
    ['timeout'],
    ['cancel'],
  ]) {
    const { game, socket, push, stop } = fixture(t, signIn)
    push('login: ')
    if (challenge === 'timeout') t.mock.timers.tick(12001)
    else if (challenge === 'cancel') stop()
    else push(challenge)
    if (response) push(response)
    push('password: ')
    assert.equal(socket.sent.length, response ? 3 : 2, challenge)
    assert.equal(socket.readyState, 3)
    assert.equal(game.needsLogin, true)
    assert.equal(game.registered, false)
    assert.equal(!!game.authError, challenge !== 'cancel')
  }
})
