// Compare the visible Ghostty backing store with the shared engine, then save
// the browser viewport itself so CSS scaling and cropping are also inspectable.
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { parseSquare as sq } from 'chessops/util'
import { Game } from './game.ts'
import { Scene } from './scene.ts'
import { center, W, H } from './projection.ts'

const server = process.env.BASE_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 5195 } })
const baseURL = process.env.BASE_URL ?? server!.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
try {
  await mkdir('shots', { recursive: true })
  const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 864 }, hasTouch: true })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (name: string) => page.screenshot({ path: 'shots/' + name + '.png' })
  const tap = (x: number, y: number) => page.mouse.click(x * 2, y * 2)
  const scene = new Scene(),
    g = new Game()
  async function verify(name: string) {
    const bytes = scene.paint(g).bits
    let expected = 0
    for (let i = W * 22; i < W * H; i++) expected = (Math.imul(expected, 31) + bytes[i]) | 0
    await page.waitForFunction(
      ({ expected, w, h }) => {
        const c = document.querySelector<HTMLCanvasElement>('canvas.term-image')
        if (!c || c.width !== w || c.height !== h) return false
        const data = c.getContext('2d')!.getImageData(0, 22, w, h - 22).data
        let hash = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 0 && data[i] !== 255) return false
          hash = (Math.imul(hash, 31) + data[i] / 255) | 0
        }
        return hash === expected
      },
      { expected, w: W, h: H },
      { timeout: 6000 },
    )
    await shot(name)
    console.log(name, 'matches the shared renderer')
  }
  await page.goto('/')
  await verify('opening')
  await tap(175, 10)
  await page.waitForTimeout(100)
  await shot('settings')
  await tap(190, 53)
  g.mode = '2P'
  for (const [from, to] of [
    ['e2', 'e4'],
    ['d7', 'd5'],
    ['e4', 'd5'],
  ] as const) {
    for (const square of [from, to]) {
      const n = sq(square),
        { x, y } = center(n)
      await tap(Math.round(x), Math.round(y))
      g.choose(n)
      if (square === 'd5' && from === 'e4') {
        await page.waitForTimeout(830)
        await shot('capture')
      }
      await verify(square === from ? 'select-' + from : from + to)
    }
  }
  await page.keyboard.press('f')
  g.flip = true
  await verify('flipped')
  await page.setViewportSize({ width: 844, height: 390 })
  await shot('landscape')
  await page.setViewportSize({ width: 390, height: 844 })
  const board = await page.locator('main').boundingBox()
  assert.ok(board)
  await page.touchscreen.tap(board.x + (board.width * 175) / W, board.y + (board.height * 10) / H)
  await page.waitForTimeout(180)
  await shot('touch')
  await page.setViewportSize({ width: 1280, height: 864 })
  await page.goto('/study.html')
  for (const role of ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King']) {
    await page.selectOption('select', role)
    await page.waitForURL('**/study.html#' + role + '/**', { timeout: 2500 })
    await shot('study-' + role)
  }
  await page.locator('input[type=file]').setInputFiles('shots/opening.png')
  await page.locator('img').waitFor()
  await shot('compare')
  await page.getByText('Replay').click()
  await page.waitForURL('**/study.html#King/1461/0', { timeout: 5000 })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
