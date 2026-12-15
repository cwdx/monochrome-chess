// Exercise the real Vite → Ghostty → TUI flow with an isolated FICS wire.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseUci, parseSquare } from 'chessops/util'
import { center, flatCenter, W, H } from './projection.ts'

const server = process.env.BASE_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 5196 } })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({
    baseURL: process.env.BASE_URL ?? server!.resolvedUrls!.local[0],
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true,
  })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const wire: string[] = []
  const startPosition = () => Chess.fromSetup(parseFen('1r5k/P7/8/5p2/8/8/4P3/7K w - - 0 1').unwrap()).unwrap()
  let position = startPosition()
  let push = (_: string) => {}
  function frame(san: string) {
    const [board, turn, , , half, full] = makeFen(position.toSetup()).split(' ')
    return '\n<12> ' + board.replace(/\d/g, n => '-'.repeat(+n)).replaceAll('/', ' ') +
      ' ' + turn.toUpperCase() + ' -1 0 0 0 0 ' + half + ' 42 GuestABCD Rival ' +
      (turn === 'w' ? 1 : -1) + ' 180 2 39 39 138 72 ' + full + ' none (0:00) ' + san + ' 0 1\nfics% '
  }
  // Dedicated workers aren't covered by Playwright's page WebSocket routes.
  // Substitute just the socket at worker load; both protocol and UI run unchanged.
  await page.addInitScript(() => {
    const channel = new BroadcastChannel('fics-fixture')
    Object.assign(window, { fixture: channel })
    channel.onmessage = ({ data }) => {
      void (window as unknown as { fromWorker: (msg: number[]) => Promise<void> }).fromWorker(data)
    }
  })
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
      wire.push(command)
      if (command === 'guest') push('Press return to enter the server as "GuestABCD":')
      if (command === '') push('\nStarting FICS session\nfics% ')
      if (command === 'set seek 1') push('\n<sc>\n<s> 7 w=Rival ti=00 rt=0 t=2 i=1 r=u tp=lightning\nfics% ')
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
  await mkdir('shots', { recursive: true })
  const visual = async (name: string) => page.screenshot({ path: 'shots/' + name + '.png' })
  const wait = async (predicate: () => Promise<boolean> | boolean, description: string) => {
    for (let i = 0; i < 120; i++) {
      if (await predicate()) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.fail(description + ': ' + wire.join(', '))
  }
  const status = () => page.locator('#live-status').textContent()
  const tap = async (x: number, y: number) => {
    const host = await page.locator('#terminal').boundingBox()
    assert.ok(host)
    await page.touchscreen.tap(host.x + host.width * x / W, host.y + host.height * y / H)
    await page.waitForTimeout(130)
  }
  const square = async (name: string) => {
    const { x, y } = flatCenter(parseSquare(name)!)
    await tap(x, y)
  }
  const cdp = await page.context().newCDPSession(page)
  const touchDrag = async (from: string, to: string, during?: () => Promise<void>) => {
    const rect = await page.locator('#terminal').boundingBox()
    assert.ok(rect)
    const point = (square: string) => {
      const { x, y } = flatCenter(parseSquare(square)!)
      return { x: rect.x + rect.width * x / W, y: rect.y + rect.height * y / H }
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
  await tap(170, 10)  // Play
  await tap(213, 31) // Live Blitz…
  await wait(async () => (await status()) === 'Connected as a guest', 'Touch opens in-TUI guest lobby')
  assert.equal(await cookieHas('control', '3+2'), true)
  await tap(197, 193) // 2+1
  await wait(async () => !!await cookieHas('control', '2+1'), 'Clock selection persisted')
  await visual('blitz-lobby')
  await tap(383, 286) // Find opponent
  await wait(() => wire.includes('seek 2 1 unrated formula'), 'Expected exact seek')
  await wait(async () => (await status()) === 'Your move', 'Match opened board')
  await touchDrag('e2', 'e4')
  await wait(async () => (await status()) === 'Opponent to move', 'Waiting for opponent after acknowledged e4')
  await touchDrag('a7', 'b8', async () => { await visual('blitz-drag-capture') })
  await visual('blitz-promotion')
  await tap(427, 205) // Knight card
  assert.ok(!wire.includes('a7b8=N'), 'Promotion must remain queued until the turn changes')
  assert.equal(await status(), 'Premove queued. Escape to cancel.')
  await visual('blitz-premove')
  position.play(parseUci('f5f4')!)
  push(frame('f4'))
  await wait(() => wire.includes('a7b8=N'), 'Premove underpromotion fired')
  await wait(async () => (await status()) === 'You won', 'Server result surfaced')
  await page.waitForTimeout(300)
  await visual('blitz-result')
  await tap(232, 248) // Review board
  await page.reload()
  await wait(async () => (await status()) === 'Connected as a guest', 'Live Blitz mode restored')
  assert.ok(await cookieHas('control', '2+1'))
  assert.equal(wire.filter((command) => command.startsWith('seek ')).length, 1)

  const seekCount = () => wire.filter((command) => command.startsWith('seek ')).length
  const guestCount = () => wire.filter((command) => command === 'guest').length
  const saved = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('rook-crown-board-v1') || 'null'))
  await tap(383, 286)
  await wait(() => seekCount() === 2, 'Search after refresh still needs a click')
  await wait(async () => (await status()) === 'Your move', 'Second match opened')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.live?.board.moves.includes('e2e4'), 'Confirmed move saved')
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await wait(() => wire.includes('refresh'), 'Still-open socket requests authoritative resync')

  const countBeforeDrop = guestCount()
  push('@fixture-close')
  await wait(() => guestCount() === countBeforeDrop + 1, 'New guest session opens automatically')
  await wait(async () => (await status()) === 'Connected as a guest', 'Reconnection complete')
  assert.equal(seekCount(), 2, 'Reconnection never automatically queues another game')
  assert.ok((await saved()).live.board.moves.includes('e2e4'))
  await visual('blitz-interrupted')
  await tap(388, 255) // Back to lobby from the interrupted position
  await tap(383, 286) // Start another match
  await wait(() => seekCount() === 3, 'Third match opened')
  await wait(async () => (await status()) === 'Your move', 'Third match is playable')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.live?.board.moves.includes('e2e4'), 'Third match checkpoint saved')
  await square('a7')
  await square('b8')
  await tap(427, 205)
  assert.equal(await status(), 'Premove queued. Escape to cancel.')
  page.once('dialog', (dialog) => { void dialog.accept() })
  await page.reload()
  await wait(async () => (await status()) === 'Connected as a guest', 'Page refresh reconnects and restores review')
  assert.equal(seekCount(), 3)
  assert.equal(wire.filter((command) => command === 'a7b8=N').length, 1, 'Unconfirmed premove was not replayed')
  assert.ok((await saved()).live.board.moves.includes('e2e4'))
  await tap(388, 255)
  await tap(229, 286) // Over the Board
  await wait(async () => !!await cookieHas('mode', 'otb'), 'Return to OTB')
  await square('e2')
  await square('e4')
  await wait(async () => (await saved())?.local?.moves.includes('e2e4'), 'Local game autosaved')
  await page.reload()
  await page.locator('canvas.term-image').waitFor()
  await square('e7')
  await square('e5')
  await wait(async () => (await saved())?.local?.moves.join(',') === 'e2e4,e7e5', 'Local play and legal history resume after refresh')
  await page.keyboard.press('3')
  await wait(async () => !!await cookieHas('flat', false), 'Switch to perspective')
  const rect = await page.locator('#terminal').boundingBox()
  assert.ok(rect)
  const e2d4 = (square: 'd2' | 'd4') => {
    const { x, y } = center(parseSquare(square))
    return [rect.x + rect.width * x / W, rect.y + rect.height * y / H] as const
  }
  await page.mouse.move(...e2d4('d2'))
  await page.mouse.down()
  await page.mouse.move(...e2d4('d4'), { steps: 8 })
  await page.mouse.up()
  await wait(async () => (await saved())?.local?.moves.join(',') === 'e2e4,e7e5,d2d4', 'Perspective mouse drag')
  assert.deepEqual(errors, [])
  console.log('Phone touch: drag-to-move, drag-to-capture promotion, automatic reconnect, and OTB refresh')
} finally {
  await browser.close()
  await server?.httpServer.close()
}
