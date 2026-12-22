// Exercise the real Vite → Ghostty → TUI flow with an isolated FICS wire.
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseUci, parseSquare } from 'chessops/util'
import { center, flatCenter } from './projection.ts'
import { arrange } from './layout.ts'
import { defaults, preferenceCookie } from './preferences.ts'

// The fixture serves the existing build. It has no need for a live Eve backend.
const server = process.env.BASE_URL ? null : await preview({ configFile: false, preview: { host: '127.0.0.1', port: 5196 } })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox'] })
try {
  const baseURL = process.env.BASE_URL ?? server!.resolvedUrls!.local[0]
  await mkdir('shots', { recursive: true })
  await checkLocalPlay(baseURL)
  const viewport = { width: 390, height: 844 }
  const flat = arrange(viewport, true, false)
  const court = arrange(viewport, false, false)
  const page = await browser.newPage({
    baseURL,
    viewport, deviceScaleFactor: 2, hasTouch: true,
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const wire: string[] = []
  const member = 'Baron'
  let rejectLogin = true, duplicateLogin = false
  const password = 'fixture-only!'
  // External password manager fixture. Only the test owns the test password
  // across page loads, and only after an acknowledged FICS login.
  let managerHandle = ''
  let stores = 0, reads = 0
  await page.exposeFunction('saveFixtureLogin', (id: string, secret: string) => {
    assert.equal(id, member)
    assert.equal(secret, password)
    managerHandle = id
    stores++
  })
  await page.exposeFunction('readFixtureLogin', (request: { password: boolean; mediation: string }) => {
    reads++
    assert.equal(request.password, true)
    assert.equal(request.mediation, 'silent')
    return managerHandle ? { type: 'password', id: managerHandle, password } : null
  })
  const startPosition = () => Chess.fromSetup(parseFen('1r5k/P7/8/5p2/8/8/4P3/7K w - - 0 1').unwrap()).unwrap()
  let position = startPosition()
  let push = (_: string) => {}
  function frame(san: string) {
    const [board, turn, , , half, full] = makeFen(position.toSetup()).split(' ')
    return '\n<12> ' + board.replace(/\d/g, n => '-'.repeat(+n)).replaceAll('/', ' ') +
      ' ' + turn.toUpperCase() + ' -1 0 0 0 0 ' + half + ' 42 GuestABCD Rival ' +
      (turn === 'w' ? 1 : -1) + ' 120 1 39 39 118 72 ' + full + ' none (0:00) ' + san + ' 0 1\nfics% '
  }
  // Dedicated workers aren't covered by Playwright's page WebSocket routes.
  // Substitute just the socket at worker load; both protocol and UI run unchanged.
  await page.addInitScript(cookie => {
    // Also skip the title on reload so the test can target board controls directly.
    if (!document.cookie.includes('rook-crown=')) document.cookie = cookie
    const manager = window as unknown as {
      readFixtureLogin: (options: unknown) => Promise<unknown>
      saveFixtureLogin: (handle: string, password: string) => Promise<void>
    }
    Object.defineProperty(window, 'PasswordCredential', {
      value: class {
        constructor(data: object) { Object.assign(this, data) }
      }
    })
    Object.defineProperty(navigator, 'credentials', {value: {
      get: (options: unknown) => manager.readFixtureLogin(options),
      store: (credential: {id: string; password: string}) => manager.saveFixtureLogin(credential.id, credential.password),
      preventSilentAccess: async () => {},
    }})
    const channel = new BroadcastChannel('fics-fixture')
    Object.assign(window, { fixture: channel })
    channel.onmessage = ({ data }) => {
      void (window as unknown as { fromWorker: (msg: number[]) => Promise<void> }).fromWorker(data)
    }
  }, preferenceCookie({ ...defaults, intro: false }))
  await page.route('**/assets/worker-*.js', async (route) => {
    const upstream = await route.fetch()
    const socket = `
      globalThis.WebSocket = class {
        static OPEN = 1;
        readyState = 1;
        channel = new BroadcastChannel('fics-fixture');
        constructor() {
          this.channel.onmessage = ({data}) => data === '@fixture-close' ? this.close() : this.onmessage({data});
          queueMicrotask(() => { this.onopen(); this.onmessage({data: 'login: '}); });
        }
        send(data) { this.channel.postMessage([...data]); }
        close() { this.channel.close(); this.onclose?.(); }
      };
    `
    await route.fulfill({ response: upstream, body: socket + await upstream.text() })
  })
  push = (data) => {
    void page.evaluate((message) => (window as unknown as { fixture: BroadcastChannel }).fixture.postMessage(message), data)
  }
  await page.exposeFunction('fromWorker', (bytes: number[]) => {
      const key = 'Timestamp (FICS) v1.0 - programmed by Henrik Gram.'
      const data = Array.from(bytes.slice(0, -2), (n, i) => ((n + 32) ^ key.charCodeAt(i % key.length)) & 127)
      for (let i = 0; i < data.length; i += 12) for (const a of [0, 2, 4]) {
        const b = 11 - a
        ;[data[i + a], data[i + b]] = [data[i + b], data[i + a]]
      }
      const command = String.fromCharCode(...data).split('\x18')[0]
      wire.push(command === password ? '[password]' : command)
      if (command === member) push(duplicateLogin ? 'Baron is already logged in.' : '\n"Baron" is a registered name.\npassword: ')
      if (command === password) push(rejectLogin ? '\nInvalid password.\nlogin: ' : '\n**** Starting FICS session as Baron ****\nfics% ')
      if (command === 'finger Baron /bls r') push(
        '\nStatistics for Baron             On for: 00:01\n' +
        'Blitz      1731  35.0  20  10  5  35\n' +
        'Lightning  1603  46.0  30  28  2  60\n' +
        'Standard   1802P 92.0   7   4  2  13\nfics% ')
      if (command === 'games /bls') push(
        '\n42 1832 Harper 1734 Archer [ br 3 2] 2:05 - 2:45 (39-39) W: 1\n' +
        '45 ++++ GuestTHEM 1578 Page [ lu 1 0] 0:59 - 0:58 (39-39) B: 2\n2 games displayed\nfics% ')
      if (command === 'observe 42') push(
        '\n<12> rnbqkbnr pppp-ppp -------- ----p--- ----P--- -------- PPPP-PPP RNBQKBNR ' +
        'W -1 1 1 1 1 0 42 Harper Archer 0 180 2 39 39 125 165 2 P/e7-e5 (0:01) e5 0 1\nfics% ')
      if (command === 'moves 42') push('\nMovelist for game 42:\n1. e4 (0:01) e5 (0:01)\nfics% ')
      if (command === 'history Rival') push('\nHistory for Rival:\n1: + 1600 W 1510 GuestTHEM [ bu 3 0] B00 Res\nfics% ')
      if (command === 'guest') push('Press return to enter the server as "GuestABCD":')
      if (command === '') push('\nStarting FICS session\nfics% ')
      if (command === 'set seek 1') push('\n<sc>\n<s> 7 w=Rival ti=00 rt=0 t=2 i=1 r=u tp=lightning\nfics% ')
      if (command === 'play 7') push('\nBad index given; no such ad.\nfics% ')
      if (command === 'refresh') push(frame('none'))
      if (command === 'seek 2 1 unrated formula') {
        position = startPosition()
        push(frame('none'))
      }
      if (command === 'e2e4') {
        position.play(parseUci(command)!)
        push(frame('e4'))
      }
      if (command === 'a7b8=N') {
        position.play(parseUci('a7b8n')!)
        push(frame('axb8=N'))
        push('\n{Game 42 (GuestABCD vs. Rival) Rival resigns} 1-0\nfics% ')
      }
  })
  const visual = async (name: string) => page.screenshot({ path: 'shots/' + name + '.png' })
  const wait = async (predicate: () => Promise<boolean> | boolean, description: string) => {
    for (let i = 0; i < 120; i++) {
      if (await predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.fail(description + ': ' + wire.join(', '))
  }
  const announces = async (text: string) => (await page.locator('#live-status').textContent())?.includes(text) ?? false
  const tap = async (x: number, y: number) => {
    const host = await page.locator('main').boundingBox()
    assert.ok(host)
    await page.touchscreen.tap(host.x + host.width * x / flat.width, host.y + host.height * y / flat.height)
    await page.waitForTimeout(130)
  }
  const square = async (name: string) => {
    const { x, y } = flatCenter(parseSquare(name)!, flat.board.width)
    await tap(x, y)
  }
  const cdp = await page.context().newCDPSession(page)
  const touchDrag = async (from: string, to: string, during?: () => Promise<void>) => {
    const rect = await page.locator('main').boundingBox()
    assert.ok(rect)
    const point = (square: string) => {
      const { x, y } = flatCenter(parseSquare(square)!, flat.board.width)
      return { x: rect.x + rect.width * x / flat.width, y: rect.y + rect.height * y / flat.height }
    }
    const a = point(from), b = point(to)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] })
    for (let i = 1; i <= 5; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * i / 5, y: a.y + (b.y - a.y) * i / 5 }],
      })
    }
    if (during) await during()
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(130)
  }
  const cookieHas = async (key: string, value: unknown) => {
    const cookie = (await page.context().cookies()).find(({ name }) => name === 'rook-crown')
    return cookie && JSON.parse(decodeURIComponent(cookie.value))[key] === value
  }
  await page.goto('/?view=2d')
  await page.locator('canvas.term-image').waitFor()
  assert.equal(await page.locator('nav').count(), 0)
  await tap(50, 10) // Game
  await tap(84, 188) // Live Blitz…
  await wait(() => announces('Connected as a guest'), 'Touch opens in-TUI guest lobby')
  assert.equal(await cookieHas('control', '3+2'), true)
  await tap(88, 173) // 2+1
  await wait(async () => !!await cookieHas('control', '2+1'), 'Clock selection persisted')
  await visual('blitz-lobby')
  await tap(122, 256) // Open Games
  await page.keyboard.press('ArrowDown')
  await visual('blitz-offers')
  await page.keyboard.press('v')
  await page.waitForTimeout(120)
  await visual('blitz-graph')
  await page.keyboard.press('p')
  await wait(() => wire.includes('history Rival'), 'Selected player history requested explicitly')
  await page.waitForTimeout(120)
  await visual('blitz-player')
  await page.keyboard.press('Escape')
  assert.ok(!wire.includes('play 7'), 'Inspecting a player cannot accept the selected offer')
  await page.keyboard.press('Enter')
  await wait(() => announces('That game was taken.'), 'A stale ad returns to Open Games')
  assert.equal(wire.filter(cmd => cmd === 'play 7').length, 1)
  await tap(105, 346) // Post Offer…
  await tap(294, 326) // Find opponent
  await wait(() => wire.includes('seek 2 1 unrated formula'), 'Expected exact seek')
  await wait(() => announces('Your move'), 'Match opened board')
  await touchDrag('e2', 'e4')
  await wait(() => announces('Opponent to move'), 'Waiting for opponent after acknowledged e4')
  await touchDrag('a7', 'b8', async () => { await visual('blitz-drag-capture') })
  await visual('blitz-promotion')
  await tap(333, 214) // Knight card
  assert.ok(!wire.includes('a7b8=N'), 'Promotion must remain queued until the turn changes')
  assert.ok(await announces('Premove queued. Escape to cancel.'))
  await visual('blitz-premove')
  position.play(parseUci('f5f4')!)
  push(frame('f4'))
  await wait(() => wire.includes('a7b8=N'), 'Premove underpromotion fired')
  await wait(() => announces('You won'), 'Server result surfaced')
  await page.waitForTimeout(300)
  await visual('blitz-result')
  await page.keyboard.press('g') // Lobby
  await page.reload()
  await wait(() => announces('Connected as a guest'), 'Live Blitz mode restored')
  assert.ok(await cookieHas('control', '2+1'))
  assert.equal(wire.filter((command) => command.startsWith('seek ')).length, 1)

  const seekCount = () => wire.filter((command) => command.startsWith('seek ')).length
  const guestCount = () => wire.filter((command) => command === 'set seek 1').length
  const saved = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('rook-crown-board-v1') || 'null'))
  await tap(294, 326)
  await wait(() => seekCount() === 2, 'Search after refresh still needs a click')
  await wait(() => announces('Your move'), 'Second match opened')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.live?.board.moves.includes('e2e4'), 'Confirmed move saved')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await wait(() => wire.includes('refresh'), 'Still-open socket requests authoritative resync')

  const countBeforeDrop = guestCount()
  push('@fixture-close')
  await wait(() => guestCount() === countBeforeDrop + 1, 'New guest session opens automatically')
  await wait(() => announces('Game interrupted'), 'Reconnected in review only')
  assert.equal(seekCount(), 2, 'Reconnection never automatically queues another game')
  assert.ok((await saved()).live.board.moves.includes('e2e4'))
  await visual('blitz-interrupted')
  await tap(294, 302) // Back to lobby from the interrupted position
  await tap(294, 326) // Start another match
  await wait(() => seekCount() === 3, 'Third match opened')
  await wait(() => announces('Your move'), 'Third match is playable')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.live?.board.moves.includes('e2e4'), 'Third match checkpoint saved')
  await square('a7')
  await square('b8')
  await tap(333, 214)
  assert.ok(await announces('Premove queued. Escape to cancel.'))
  const beforeRefresh = guestCount()
  page.once('dialog', (dialog) => { void dialog.accept() })
  await page.reload()
  await wait(() => guestCount() === beforeRefresh + 1 && announces('Game interrupted'), 'Page refresh reconnects and restores review')
  assert.equal(seekCount(), 3)
  assert.equal(wire.filter((command) => command === 'a7b8=N').length, 1, 'Unconfirmed premove was not replayed')
  assert.ok((await saved()).live.board.moves.includes('e2e4'))
  await tap(294, 302)
  await tap(294, 291) // Over the Board
  await wait(async () => !!await cookieHas('mode', 'otb'), 'Return to OTB')
  await page.keyboard.press('/')
  await wait(async () => !!await cookieHas('desk', true), 'Leaving the lobby releases the command key')
  await page.keyboard.press('Escape')
  await wait(async () => !!await cookieHas('desk', false), 'Return to board input')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.local?.moves.includes('e2e4'), 'Local game autosaved')
  await page.reload()
  await page.locator('canvas.term-image').waitFor()
  await square('e7')
  await square('e5')
  await wait(async () => (await saved())?.local?.moves.join(',') === 'e2e4,e7e5', 'Local play and legal history resume after refresh')
  // A member can observe without accepting a game or altering the local board.
  await page.keyboard.press('a')
  await wait(() => announces('Connected as a guest'), 'Account sheet opens from local play')
  const dialog = page.locator('#fics-account')
  const guestSessions = () => wire.filter(cmd => cmd === 'guest').length
  const logins = () => wire.filter(cmd => cmd === '[password]').length
  const signIn = async (remember = false) => {
    await tap(294, 291)
    await dialog.waitFor({ timeout: 5000 })
    await dialog.locator('#fics-handle').fill(member)
    await dialog.locator('#fics-password').pressSequentially(password)
    await dialog.locator('#fics-remember').setChecked(remember)
    await dialog.locator('button[type=submit]').click()
  }
  await tap(126, 291) // Register opens the official registration and activation links
  await dialog.waitFor({ timeout: 5000 })
  const destinations = await dialog.locator('a').evaluateAll(links => links.map(link => link.getAttribute('href')))
  assert.deepEqual(destinations, ['https://www.freechess.org/Register/index.html',
    'https://www.freechess.org/cgi-bin/Register/FICS_activate.cgi?Language=English'])
  await visual('blitz-register')
  await dialog.locator('#fics-password').fill(password)
  await dialog.getByRole('button', {name:'Close'}).click()
  assert.equal(await dialog.locator('#fics-password').inputValue(), '')
  assert.equal(logins(), 0)
  const beforeLogin = guestSessions()
  await signIn(true)
  await wait(() => announces('sign-in failed'), 'Invalid credentials offer a retry')
  assert.equal(stores, 0, 'Rejected attempts cannot save a password')
  assert.equal(guestSessions(), beforeLogin)
  rejectLogin = false
  await signIn()
  await wait(() => wire.includes('finger Baron /bls r'), 'Member requested own rating table')
  await wait(() => announces('Signed in as Baron'), 'Member login acknowledged')
  await wait(() => announces('1603'), 'Current lightning rating announced')
  assert.equal(logins(), 2)
  assert.equal(await dialog.locator('#fics-password').inputValue(), '')
  const persisted = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  assert.ok(!persisted.includes(password), 'No password in browser storage')
  await visual('blitz-account')
  await page.keyboard.press('Enter')
  await tap(294, 256) // Watch
  await wait(() => wire.includes('games /bls'), 'Public game list requested')
  await tap(38, 68) // Watch window close box
  await page.keyboard.press('g')
  await tap(294, 256)
  await wait(() => wire.filter(cmd => cmd === 'games /bls').length === 2, 'Close box releases lobby shortcuts')
  await tap(171, 147) // Black player in the first paired row
  await visual('blitz-watch-list')
  await page.keyboard.press('Enter')
  await wait(() => wire.includes('observe 42'), 'Either player selects the public game')
  await wait(() => announces('Watching'), 'Observer received the selected board')
  assert.ok(await announces('1832') && await announces('1734'), 'Both player ratings announced')
  assert.equal(seekCount(), 3, 'Watching does not seek a game')
  await wait(() => announces('Last move e5'), 'Score was reconstructed before spectating')
  await page.keyboard.press('ArrowLeft')
  await wait(async () => await announces('1 ply behind') && await announces('Last move e4'), 'Spectator can rewind the observed board')
  await page.keyboard.press('Escape')
  await wait(() => announces('Last move e5'), 'Jump to Live restores the position')
  await visual('blitz-watching')
  await tap(100, flat.board.height + 42) // Open details by tapping the white clock
  await visual('blitz-watch-info')
  await page.keyboard.press('Escape')
  await page.keyboard.press('g')
  await tap(211, 270) // Stop watching
  await wait(() => wire.includes('unobserve 42'), 'Leaving observation unsubscribes')
  await page.reload()
  await wait(() => announces('Sign in again'), 'Reload requests sign-in and never replays credentials')
  assert.equal(guestSessions(), beforeLogin)
  assert.equal(logins(), 2)
  assert.equal(stores, 0, 'A regular login never requests a password save')
  assert.equal(reads, 0)
  const pref = () => page.evaluate(() => localStorage.getItem('chessduel64:fics-auto-sign-in'))
  await signIn(true)
  await wait(() => announces('Signed in as Baron'), 'Member can sign in after reload')
  await wait(async () => (await pref()) === 'baron', 'Password manager saved the verified account')
  assert.equal(stores, 1)
  const snapshot = await saved()
  await page.evaluate(() => sessionStorage.clear())
  await page.reload()
  await wait(() => announces('Signed in as Baron'), 'A new browser session restores the member')
  assert.equal(logins(), 4)
  assert.equal(reads, 1)
  assert.equal(stores, 1, 'Auto-login does not store again')
  assert.equal(guestSessions(), beforeLogin)
  assert.equal(seekCount(), 3)
  const browserState = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, document.cookie]))
  assert.ok(!browserState.includes(password), 'No password in app storage even when remembered')
  // A recovered match is for review, never a reason to take over the session.
  await page.evaluate(value => sessionStorage.setItem('rook-crown-board-v1', JSON.stringify({
    ...value, live: {board: value.local, flip: false}
  })), snapshot)
  await page.reload()
  await wait(() => announces('Game interrupted'), 'Interrupted games do not trigger automatic login')
  assert.equal(reads, 1)
  await page.evaluate(value => sessionStorage.setItem('rook-crown-board-v1', JSON.stringify(value)), snapshot)
  managerHandle = 'Other'
  await page.reload()
  await wait(() => announces('Sign in again'), 'A different saved account is not submitted')
  assert.equal(logins(), 4)
  assert.ok(!wire.includes('Other'))
  managerHandle = member
  duplicateLogin = true
  await page.reload()
  await wait(() => announces('already signed in'), 'Another active session remains untouched')
  assert.equal(logins(), 4)
  assert.equal(await pref(), 'baron', 'Duplicate login keeps the preference')
  duplicateLogin = false
  rejectLogin = true
  await page.reload()
  await wait(() => announces('sign-in failed'), 'A stale saved credential fails once')
  await wait(async () => (await pref()) === null, 'Automatic login disabled on rejection')
  await page.reload()
  await wait(() => announces('Sign in again'), 'No automatic retry after rejection')
  assert.equal(logins(), 5)
  assert.equal(guestSessions(), beforeLogin)
  rejectLogin = false
  await signIn(true)
  await wait(async () => (await pref()) === 'baron', 'Member can opt in again')
  await tap(126, 326) // Sign out
  await wait(() => announces('Connected as a guest'), 'Sign out returns to guest lobby')
  assert.ok(!await announces('1603'), 'Member rating cleared')
  assert.equal(await pref(), null, 'Sign out disables automatic sign-in')
  await page.reload()
  await wait(() => announces('Connected as a guest'), 'Sign-out survives a reload')
  assert.equal(logins(), 6)
  await page.keyboard.press('a')
  await signIn(true)
  await wait(async () => (await pref()) === 'baron', 'Sign in again before leaving Live Blitz')
  await page.keyboard.press('Enter')
  await tap(294, 291)
  await wait(async () => !!await cookieHas('mode', 'otb'), 'Return to local game after watching')
  assert.equal(await pref(), null, 'Leaving Live Blitz disables automatic sign-in')
  assert.equal((await saved()).local.moves.join(','), 'e2e4,e7e5')

  await page.keyboard.press('3')
  await wait(async () => !!await cookieHas('flat', false), 'Switch to perspective')
  const rect = await page.locator('main').boundingBox()
  assert.ok(rect)
  const e2d4 = (square: 'd2' | 'd4') => {
    const { x, y } = center(parseSquare(square), court.board)
    return [rect.x + rect.width * x / court.width, rect.y + rect.height * y / court.height] as const
  }
  await page.mouse.move(...e2d4('d2'))
  await page.mouse.down()
  await page.mouse.move(...e2d4('d4'), { steps: 8 })
  await page.mouse.up()
  await wait(async () => (await saved())?.local?.moves.join(',') === 'e2e4,e7e5,d2d4', 'Perspective mouse drag')
  await page.goto('/?view=2d#challenge=GuestEFGH,3+2')
  await page.locator('canvas.term-image').waitFor()
  await wait(() => announces('Connected as a guest'), 'Guest link opens the invitation')
  assert.equal(new URL(page.url()).hash, '', 'A challenge URL is consumed once')
  assert.equal(wire.filter(cmd => cmd.startsWith('match ')).length, 0, 'Links require explicit confirmation')
  await tap(294, 266) // Challenge
  await wait(() => wire.includes('match GuestEFGH 3 2 unrated'), 'Confirmed guest challenge')
  await page.keyboard.press('Escape')
  await wait(() => wire.includes('withdraw t match'), 'Pending challenge is cancellable')
  assert.deepEqual(errors, [])
  console.log('FICS registration, opt-in sign-in, rejection, profile, Watch, reload and sign-out passed')
  console.log('Phone touch: drag-to-move, drag-to-capture promotion, automatic reconnect, and OTB refresh')
} finally {
  await browser.close()
  await server?.httpServer.close()
}

// An isolated context uses the shipping title, audio defaults and storage.
// No injected FICS transport, deep link, session or preferences on first load.
async function checkLocalPlay(baseURL: string) {
  const viewport = {width:640,height:432}
  const context = await browser.newContext({baseURL, viewport, reducedMotion:'no-preference'})
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(6000)
  const status = (expected: string) => page.waitForFunction(
    text => document.querySelector('#live-status')?.textContent?.includes(text), expected)
  const click = async (x: number, y: number) => {
    await page.mouse.click(x,y)
    // The next pointer event can target controls built on the following frame.
    await page.waitForTimeout(80)
  }
  const resetSession = async () => {
    await page.evaluate(() => sessionStorage.clear())
    await page.reload()
    await page.locator('canvas.term-image').waitFor()
  }
  const preferences = () => page.evaluate(() => {
    const encoded = document.cookie.split('; ').find(c => c.startsWith('rook-crown='))
    return JSON.parse(decodeURIComponent(encoded!.slice(11)))
  })
  const expectQuiet = async () => {
    const prefs = await preferences()
    for (const key of ['intro','music','motion','commentary','battle','ticks']) assert.equal(prefs[key], false, key)
    assert.equal((await page.context().cookies()).find(c => c.name === 'rook-audio')?.value, '00')
  }
  try {
    await page.goto('/')
    await page.locator('canvas.term-image').waitFor()
    await status('Intro starts automatically')
    const title = await page.screenshot({path:'shots/first-launch.png'})
    // No gesture, no audio permission and no input are required to reach the board.
    await status('Tap or press any key to skip')
    await status('White to move')
    assert.ok(!(await page.screenshot()).equals(title), 'The title gives way to the board')

    await resetSession()
    await status('Intro starts automatically')
    await page.keyboard.press('Escape')
    await status('White to move')
    assert.equal((await preferences()).intro,true, 'Escape skips just this visit')
    let board = await page.screenshot()
    for (let i = 0; i < 12 && board.equals(title); i++) board = await page.screenshot()
    assert.ok(!board.equals(title), 'The first Escape opens the board')

    await resetSession()
    await status('Intro starts automatically')
    await click(381,356) // Skip on the splash
    await status('White to move')

    await resetSession()
    await status('Intro starts automatically')
    await page.keyboard.press('Space')
    await status('Tap or press any key to skip')
    await click(320,216)
    await status('White to move')

    await click(16,9)   // Crown
    await click(74,49)  // Preferences
    await click(345,232) // Turn spoken replies on before testing Quiet mode.
    await page.waitForFunction(() => document.cookie.includes('rook-audio=11'))
    await click(399,301) // Quiet mode
    await page.waitForFunction(() => document.cookie.includes('rook-audio=00'))
    await expectQuiet()
    await page.screenshot({path:'shots/quiet-preferences.png'})
    await click(403,342) // Done
    await resetSession()
    await status('White to move')
    await expectQuiet()
    await page.keyboard.press('2')
    await page.waitForFunction(() => document.cookie.includes('%22flat%22%3Atrue'))

    // A short local game gives us an actual finish to archive and share.
    for (const square of ['f2','f3','e7','e5','g2','g4','d8','h4']) {
      const {x,y} = flatCenter(parseSquare(square)!,viewport.width)
      await click(x,y)
    }
    await status('Black wins. Checkmate')
    const library = () => page.evaluate(() => JSON.parse(localStorage.getItem('chessduel64-library-v1') || '[]'))
    assert.deepEqual((await library())[0].board.moves,['f2f3','e7e5','g2g4','d8h4'])
    await click(232,263) // Share Finish
    await page.locator('#transfer').waitFor()
    const link = await page.locator('#transfer-text').inputValue()
    assert.equal(new URL(link).origin, new URL(baseURL).origin)
    assert.ok(new URL(link).hash.startsWith('#finish='))
    await page.getByRole('button',{name:'Cancel'}).click()
    await click(47,9)    // File
    await click(82,29)   // Game Library
    await click(321,219) // Star
    assert.equal((await library())[0].star,true)

    const [download] = await Promise.all([page.waitForEvent('download'), click(428,253)])
    assert.equal(download.suggestedFilename(),'ChessDuel-64.pgn')
    const pgn = await readFile(await download.path(),'utf8')
    assert.match(pgn,/1\. f3 e5 2\. g4 Qh4# 0-1/)
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), click(235,332)])
    await picker.setFiles({
      name:'opening.pgn', mimeType:'application/x-chess-pgn',
      buffer:Buffer.from('[White "Postman"]\n[Black "King"]\n\n1. e4 e5 2. Nf3 *'),
    })
    await status('Last move Nf3')
    const entries = await library()
    assert.deepEqual(entries[0].board.moves,['e2e4','e7e5','g1f3'])
    assert.equal(entries[1].star,true)
    const puzzle = await context.newPage()
    puzzle.on('pageerror',e => errors.push(e.message))
    await puzzle.goto(link)
    await puzzle.locator('canvas.term-image').waitFor()
    await puzzle.locator('#eve-access output').filter({hasText:'Puzzle'}).waitFor({state:'attached',timeout:6000})
    assert.equal(new URL(puzzle.url()).hash,'', 'The puzzle link is consumed once')
    assert.equal(await puzzle.locator('#eve-toggle').getAttribute('aria-expanded'),'true')
    assert.deepEqual(errors,[])
    console.log('Title skip, persistent quiet mode, library, PGN and shared finish')
  } catch (error) {
    await page.screenshot({path:'shots/local-failure.png'})
    console.error('Local play',await page.locator('#live-status').textContent(),errors)
    throw error
  } finally {
    await context.close()
  }
}
