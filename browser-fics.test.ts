import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { timeseal, connectFicsSocket, validLogin, ficsWebSocket } from './fics-websocket.ts'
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
  const errors: string[] = []
  const states: string[] = []
  const stop = connectFicsSocket(
    game,
    () => states.push(game.phase),
    login,
    (message) => errors.push(message)
  )
  t.after(stop)
  const push = (data: string | Uint8Array) => socket.onmessage({ data })
  socket!.onopen()
  return { socket: socket!, game, errors, states, push, stop }
}

test('browser guest handshake keeps partial records and cancels queued seeks before login', (t) => {
  const { socket, game, push, stop } = fixture(t)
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
  const commands = [
    'TIMESEAL2|ChessDuel64|web|',
    'guest',
    '',
    'iset ms 0',
    'set style 12',
    'set formula !computer',
    'iset pendinfo 1',
    'iset gameinfo 1',
    'iset seekremove 1',
    'iset seekinfo 1',
    'set seek 1',
  ]
  assert.deepEqual(
    socket.sent,
    commands.map((command) => timeseal(command))
  )
  push('Rival tells you: fics% <sr> 1\n')
  assert.equal(game.openOffers('2+1'), 1)
  game.acceptOffer(game.offers![0])
  assert.deepEqual(socket.sent.at(-1), timeseal('play 1'))
  socket.close()
  assert.equal(game.seeking, false)
  assert.equal(game.phase, 'offline')
  stop()
  game.connecting()
  push('fics% <sc>\n')
  socket.close()
  assert.equal(game.phase, 'connecting')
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

test('registered handshake waits for the server-confirmed identity and never uses the game command queue for credentials', (t) => {
  const form = { ...signIn }
  const { game, socket, push, errors } = fixture(t, form)
  form.password = ''
  const commands = t.mock.method(game, 'send')
  assert.equal(game.needsLogin, true)
  assert.equal(game.seek('3+2'), false)
  push('Welcome to FICS.\r\nlog')
  push('in: ')
  push('"Bishop" is a registered name. If it is yours, type the password.\r\n\r\npass')
  assert.deepEqual(socket.sent, [timeseal('TIMESEAL2|ChessDuel64|web|'), timeseal('bishop')])
  push(Uint8Array.of(...Buffer.from('word: '), 255, 251, 1))
  assert.deepEqual(socket.sent.at(-1), timeseal(signIn.password))
  assert.equal(game.registered, false)
  assert.equal(game.guest, undefined)
  assert.equal(commands.mock.callCount(), 0)
  push('\r\n**** Starting FICS session as Bish')
  assert.equal(game.phase, 'connecting')
  push('op(FM) ****\r\nwelcome\r\ncustom% ')
  assert.equal(game.registered, true)
  assert.equal(game.needsLogin, false)
  assert.equal(game.guest, 'Bishop')
  assert.equal(game.phase, 'idle')
  assert.equal(
    socket.sent.some((bytes) => Buffer.from(bytes).equals(timeseal('iset defprompt 1'))),
    true
  )
  push('\n09:23_fics% <sc>\n09:23_fics% <s> 7 w=Rival ti=00 rt=1760 t=3 i=2 r=u tp=blitz\n')
  assert.equal(game.openOffers('3+2'), 1)
  const count = socket.sent.length
  push('Rival tells you: password: \npassword: \nlogin: ')
  assert.equal(socket.sent.length, count)
  assert.ok(!JSON.stringify(game).includes(signIn.password))
  assert.deepEqual(errors, [])
  socket.close()
  assert.equal(game.registered, false)
  assert.equal(game.needsLogin, true)
  assert.equal(game.authError, errors[0])
  assert.equal(game.guest, undefined)
  assert.equal(errors.length, 1)
  assert.equal(game.phase, 'offline')
})

for (const [reason, response, afterPassword] of [
  ['unregistered name', 'Press return to enter the server as "Bishop":', false],
  ['another user', '"Other" is a registered name.\npassword: ', false],
  ['unexpected prompt', 'A stranger tells you: password: ', false],
  ['unrelated text before a prompt', 'A stranger tells you:\npassword: ', false],
  ['direct guest admission', 'fics% ', false],
  ['invalid password', '**** Invalid password! ****\nlogin: ', true],
  ['password requested again', 'password: ', true],
  ['duplicate login', 'Bishop is already logged in.', true],
  ['guest session', '**** Starting FICS session as Bishop(U) ****', true],
  ['other session', '**** Starting FICS session as Other ****', true],
  ['no confirmed identity', 'fics% ', true],
] as const) {
  test('registered sign-in stops on ' + reason + ' and cannot retry as a guest', (t) => {
    const { game, socket, push, errors, states } = fixture(t, signIn)
    push('login: ')
    if (afterPassword) push('password: ')
    push(response)
    assert.deepEqual(socket.sent, [
      timeseal('TIMESEAL2|ChessDuel64|web|'),
      timeseal('bishop'),
      ...(afterPassword ? [timeseal(signIn.password)] : []),
    ])
    assert.equal(game.phase, 'offline')
    assert.equal(socket.readyState, 3)
    assert.equal(game.registered, false)
    assert.equal(game.needsLogin, true)
    assert.equal(game.authError, errors[0])
    assert.equal(errors.length, 1)
    assert.equal(states.includes('idle'), false)
    assert.equal(errors[0].includes(signIn.password), false)
    const count = socket.sent.length
    push('login: ')
    push('password: ')
    assert.equal(socket.sent.length, count)
  })
}

test('a password prompt before a handle is never answered', (t) => {
  const { socket, errors, push } = fixture(t, signIn)
  push('password: ')
  assert.deepEqual(socket.sent, [timeseal('TIMESEAL2|ChessDuel64|web|')])
  assert.equal(errors.length, 1)
})

test('a transport error and subsequent close report the failed sign-in only once', (t) => {
  const { socket, errors, game, push } = fixture(t, signIn)
  push('login: ')
  socket.onerror()
  socket.onclose()
  push('password: ')
  assert.equal(game.needsLogin, true)
  assert.equal(game.phase, 'offline')
  assert.equal(socket.sent.length, 2)
  assert.equal(errors.length, 1)
})

test('timeout discards a pending credential without sending it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = fixture(t, signIn)
  pending.push('login: ')
  t.mock.timers.tick(12001)
  pending.push('password: ')
  assert.equal(pending.game.phase, 'offline')
  assert.equal(pending.errors.length, 1)
  assert.equal(pending.socket.sent.length, 2)
})

test('explicit cancellation stays silent even if a late challenge arrives', (t) => {
  const { stop, push, socket, errors } = fixture(t, signIn)
  push('login: ')
  stop()
  push('password: ')
  assert.equal(socket.sent.length, 2)
  assert.deepEqual(errors, [])
})
