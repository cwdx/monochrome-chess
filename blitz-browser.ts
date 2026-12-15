// Exercise the real Vite → Ghostty → TUI flow with an isolated FICS wire.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { Chess } from 'chessops/chess'
import { makeFen, parseFen } from 'chessops/fen'
import { parseUci, parseSquare } from 'chessops/util'
import { flatCenter, W, H } from './projection.ts'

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
  let position = Chess.fromSetup(parseFen('7k/P7/8/5p2/8/8/4P3/7K w - - 0 1').unwrap()).unwrap()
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
          this.channel.onmessage = ({data}) => this.onmessage({data});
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
      if (command === 'seek 2 1 unrated formula') push(frame('none'))
      if (command === 'e2e4') {
        position.play(parseUci(command)!)
        push(frame('e4'))
      }
      if (command === 'a7a8=N') {
        position.play(parseUci('a7a8n')!)
        push(frame('a8=N'))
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
  await square('e2')
  await square('e4')
  await wait(async () => (await status()) === 'Opponent to move', 'Waiting for opponent after acknowledged e4')
  await square('a7')
  await square('a8')
  await visual('blitz-promotion')
  await tap(427, 205) // Knight card
  assert.ok(!wire.includes('a7a8=N'), 'Promotion must remain queued until the turn changes')
  assert.equal(await status(), 'Premove queued. Escape to cancel.')
  await visual('blitz-premove')
  position.play(parseUci('f5f4')!)
  push(frame('f4'))
  await wait(() => wire.includes('a7a8=N'), 'Premove underpromotion fired')
  await wait(async () => (await status()) === 'You won', 'Server result surfaced')
  await page.waitForTimeout(300)
  await visual('blitz-result')
  await tap(232, 248) // Review board
  await page.reload()
  await wait(async () => (await status()) === 'Connected as a guest', 'Live Blitz mode restored')
  assert.ok(await cookieHas('control', '2+1'))
  assert.equal(wire.filter((command) => command.startsWith('seek ')).length, 1)
  await tap(229, 286) // Over the Board
  await wait(async () => !!await cookieHas('mode', 'otb'), 'Return to OTB')
  assert.deepEqual(errors, [])
  console.log('Phone touch: in-TUI lobby, 2+1, server clocks, queued underpromotion, result, cookie, OTB')
} finally {
  await browser.close()
  await server?.httpServer.close()
}
