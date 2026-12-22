// Compare the visible Ghostty backing store with the shared engine, then save
// the browser viewport itself so CSS scaling and cropping are also inspectable.
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { parseSquare as sq } from 'chessops/util'
import { Game } from './game.ts'
import { markings } from './overlays.ts'
import { Scene } from './scene.ts'
import { arrange } from './layout.ts'
import { center, flatCenter, orient, W, H } from './projection.ts'

const server = process.env.BASE_URL ? null : await preview({ configFile:false, preview: { host: '127.0.0.1', port: 5195 } })
const baseURL = process.env.BASE_URL ?? server!.resolvedUrls!.local[0]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
try {
  await mkdir('shots', { recursive: true })
  const page = await browser.newPage({ baseURL, viewport: { width: 1280, height: 864 }, hasTouch: true })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const shot = (name: string) => page.screenshot({ path: 'shots/' + name + '.png' })
  const tap = async (x: number, y: number) => {
    const frame = await page.locator('main').boundingBox()
    assert.ok(frame)
    await page.mouse.click(frame.x + x * frame.width / W, frame.y + y * frame.height / H)
  }
  const g = new Game()
  const layout = () => arrange(page.viewportSize()!, g.flat, false)
  async function verify(name: string) {
    const {width, height, board, scale} = layout()
    const scene = new Scene(board.width, board.height)
    const top = 22 * scale
    scene.paint(g)
    markings(scene,g,true)
    const bytes = scene.bits
    let expected = 0
    for (let i = board.width * top; i < bytes.length; i++) expected = (Math.imul(expected, 31) + bytes[i]) | 0
    // WTerm replaces the canvas between frames. Measure the displayed
    // rectangle in the same browser frame as the matching pixels.
    const match = await page.waitForFunction(
      ({ expected, w, h, board, top }) => {
        const c = document.querySelector<HTMLCanvasElement>('canvas.term-image')
        if (!c || c.width !== w || c.height !== h) return false
        const data = c.getContext('2d')!.getImageData(0, top, board.width, board.height - top).data
        let hash = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] !== 0 && data[i] !== 255) return false
          hash = (Math.imul(hash, 31) + data[i] / 255) | 0
        }
        if (hash !== expected) return false
        const image = c.getBoundingClientRect()
        const frame = document.querySelector('main')!.getBoundingClientRect()
        if (!image.width || !image.height) return false
        return { frame: frame.toJSON(), image: image.toJSON() }
      },
      { expected, w: width, h: height, board, top },
      { timeout: 6000 },
    )
    // A correct backing store can still be clipped or scaled a second time.
    const bounds = await match.jsonValue()
    await match.dispose()
    assert.ok(bounds)
    const { frame, image } = bounds
    assert.ok(Math.abs(frame.x + frame.width / 2 - image.x - image.width / 2) < 1, name + ' centered')
    assert.ok(Math.abs(frame.y - image.y) < 1 && Math.abs(frame.height - image.height) < 1, name + ' fills height')
    assert.equal(frame.width, page.viewportSize()!.width)
    assert.equal(frame.height, page.viewportSize()!.height)
    assert.equal(image.width, frame.width)
    assert.ok(Math.abs(image.width / image.height * height - width) <= 3, name + ' square pixels')
    await shot(name)
    console.log(name, 'matches the shared renderer')
  }
  await page.goto('/?view=2d')
  g.flat = true
  await verify('flat')
  await page.goto('/?view=3d')
  g.flat = false
  await verify('opening')
  await tap(85, 10)
  await page.waitForTimeout(100)
  await shot('settings')
  await page.keyboard.press('Escape')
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
  await verify('landscape')
  await page.setViewportSize({ width: 390, height: 844 })
  await verify('portrait')
  const touch = async (x: number, y: number) => {
    const frame = await page.locator('main').boundingBox()
    assert.ok(frame)
    const {width,height,scale} = layout()
    await page.touchscreen.tap(frame.x + frame.width * x * scale / width, frame.y + frame.height * y * scale / height)
  }
  const touchSquare = async (square: number) => {
    const { x, y } = flatCenter(orient(square, g.flip), layout().board.width)
    await touch(x, y)
    g.choose(square)
  }
  await touch(125, 10)
  await page.waitForTimeout(180)
  await shot('touch')
  await touch(140, 38)
  g.flat = true
  await verify('flat-midgame')

  // Start a move on the flipped 2D board, change views twice with the
  // knight selected, then finish the move by touch and undo it in 3D.
  await touchSquare(sq('g8'))
  assert.equal(g.selected, sq('g8'))
  await verify('flat-selected')
  await touch(125, 10)
  await touch(140, 74)
  g.flat = false
  await verify('perspective-selected')
  await page.keyboard.press('2')
  g.flat = true
  await verify('flat-reselected')
  await touchSquare(sq('f6'))
  assert.equal(g.history.at(-1)?.san, 'Nf6')
  await verify('flat-move')
  await page.setViewportSize({ width: 1280, height: 864 })
  await page.keyboard.press('3')
  g.flat = false
  await verify('perspective-move')
  await page.keyboard.press('u')
  g.undo()
  await verify('perspective-undo')
  await page.keyboard.press('v')
  g.flat = true
  await verify('flat-undo')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.context().clearCookies()
  await page.evaluate(() => sessionStorage.clear())
  await page.goto('/?view=2d')
  g.reset()
  g.flat = true
  g.flip = false
  await verify('phone')
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => document.querySelector('main')!.clientWidth > 500)
  await verify('flat-landscape')
  await page.setViewportSize({ width: 1280, height: 864 })
  await page.goto('/study.html')
  for (const role of ['Midgame', 'Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King']) {
    await page.selectOption('select', role)
    await page.waitForURL('**/study.html#' + role + '/**', { timeout: 2500 })
    if (role === 'Midgame') {
      assert.equal(await page.getByLabel('Animation time').isEnabled(), true)
      await page.getByLabel('Animation time').fill('666')
      await page.waitForURL('**/study.html#Midgame/666/0')
    }
    await shot('study-' + role)
  }
  await page.getByLabel('2D').check()
  await page.waitForURL('**/study.html#King/*/0/2d')
  await page.reload()
  assert.equal(await page.getByLabel('2D').isChecked(), true)
  await shot('study-flat')
  await page.getByLabel('2D').uncheck()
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
