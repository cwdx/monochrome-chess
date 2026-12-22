// Run against the Vite build. Keep one mobile tab alive through each fold
// so we exercise viewport events and pointer routing, including mid-move.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { parseSquare } from 'chessops/util'
import { Game } from './game.ts'
import { arrange, paired, type Region } from './layout.ts'
import { markings } from './overlays.ts'
import { defaults, preferenceCookie } from './preferences.ts'
import { center, flatCenter, project } from './projection.ts'
import { Scene } from './scene.ts'

const server = process.env.BASE_URL
  ? null
  : await preview({ configFile: false, preview: { host: '127.0.0.1', port: 5197 } })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({
    baseURL: process.env.BASE_URL ?? server!.resolvedUrls!.local[0],
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2.625,
    viewport: { width: 344, height: 882 },
  })
  const cdp = await page.context().newCDPSession(page)
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  const modes = ['2d', '3d', 'both']
  await page.addInitScript(
    (cookies) => {
      sessionStorage.clear()
      document.cookie = cookies[Number(new URL(location.href).searchParams.get('mode'))]
    },
    modes.map((mode) =>
      preferenceCookie({
        ...defaults,
        intro: false,
        motion: false,
        commentary: false,
        both: mode === 'both',
        flat: mode === '2d',
      })
    )
  )

  for (const [index, mode] of modes.entries())
    for (const desk of [false, true]) {
      const g = new Game()
      g.mode = '2P'
      g.flat = mode === '2d'
      const description = () => mode + (desk ? ' + desk' : '') + ' ' + JSON.stringify(page.viewportSize())
      const layout = () =>
        mode === 'both' ? paired(page.viewportSize()!, desk) : arrange(page.viewportSize()!, g.flat, desk)
      const expectedBoard = (area: Region, flat: boolean, top: number) => {
        // Check the board itself, including the outermost squares, as well
        // as the visible canvas. A clipped source would still hash correctly.
        for (const n of [0, 7, 56, 63]) {
          const p = flat ? flatCenter(n, area.width) : project(n % 8 ? 8 : 0, n < 8 ? 8 : 0, area)
          const pad = flat ? 24 : 0
          assert.ok(
            p.x >= pad && p.x <= area.width - pad && p.y >= top + pad && p.y <= area.height - pad,
            description()
          )
        }
        const state = Object.create(g) as Game
        state.flat = flat
        const image = new Scene(area.width, area.height)
        image.paint(state)
        markings(image, state, true)
        let hash = 0
        for (let i = top * area.width; i < image.bits.length; i++) hash = (Math.imul(hash, 31) + image.bits[i]) | 0
        return { ...area, y: area.y + top, height: area.height - top, hash }
      }
      async function verify() {
        const frame = layout()
        const boards = [expectedBoard({ x: 0, y: 0, ...frame.board }, g.flat, 22 * frame.scale)]
        if (frame.second) boards.push(expectedBoard(frame.second, true, 22))
        const match = await page
          .waitForFunction(
            ({ width, height, boards }) => {
              const c = document.querySelector<HTMLCanvasElement>('canvas.term-image')
              if (!c || c.width !== width || c.height !== height) return
              for (const b of boards) {
                const bytes = c.getContext('2d')!.getImageData(b.x, b.y, b.width, b.height).data
                let hash = 0
                for (let i = 0; i < bytes.length; i += 4) hash = (Math.imul(hash, 31) + bytes[i] / 255) | 0
                if (hash !== b.hash) return
              }
              const rect = c.getBoundingClientRect()
              const grid = document.querySelector('.term-grid')!.getBoundingClientRect()
              const main = document.querySelector('main')!.getBoundingClientRect()
              return {
                rect: rect.toJSON(),
                grid: grid.toJSON(),
                main: main.toJSON(),
                scroll: [scrollX, scrollY],
                doc: [document.documentElement.scrollWidth, document.documentElement.scrollHeight],
              }
            },
            { width: frame.width, height: frame.height, boards },
            { timeout: 5000 }
          )
          .catch((e) => {
            throw new Error(description() + ' failed to render the confirmed move on all boards', { cause: e })
          })
        const bounds = await match.jsonValue()
        await match.dispose()
        assert.ok(bounds)
        const { width, height } = page.viewportSize()!
        const { main, rect, grid, scroll, doc } = bounds
        assert.deepEqual(scroll, [0, 0], description())
        assert.deepEqual(doc, [width, height], description())
        for (const r of [main, grid, rect]) {
          assert.ok(r.left >= -1 && r.top >= -1 && r.right <= width + 1 && r.bottom <= height + 1, description())
          assert.ok(r.width > 0 && r.height > 0, description())
        }
        assert.ok(Math.abs(main.width - width) <= 1 && Math.abs(main.height - height) <= 1, description())
        assert.ok(
          Math.abs(((grid.width / grid.height) * frame.height) / frame.width - 1) < 0.01,
          description() + ' square pixels'
        )
        for (const field of ['left', 'right', 'top', 'bottom']) {
          assert.ok(Math.abs(grid[field] - rect[field]) <= 1, description() + ' pointer alignment')
        }
        assert.ok(
          Math.abs(grid.x * 2 + grid.width - width) <= 1 && Math.abs(grid.y * 2 + grid.height - height) <= 1,
          description() + ' centered'
        )
        assert.ok(
          Math.abs(grid.width - width) <= 1 || Math.abs(grid.height - height) <= 1,
          description() + ' fills one axis'
        )
        assert.deepEqual(errors, [])
        return grid
      }
      async function resize(width: number, height: number) {
        await page.setViewportSize({ width, height })
        return verify()
      }
      async function tap(x: number, y: number) {
        const bounds = await verify()
        const { width, height } = layout()
        await page.touchscreen.tap(bounds.left + (x * bounds.width) / width, bounds.top + (y * bounds.height) / height)
      }
      async function play(square: 'e2' | 'e4' | 'e7' | 'e5') {
        const n = parseSquare(square)
        const { second, board } = layout()
        const r = second && (square === 'e2' || square === 'e7') ? second : undefined
        const point = g.flat || r ? flatCenter(n, (r ?? board).width) : center(n, board)
        await tap((r?.x ?? 0) + point.x, (r?.y ?? 0) + point.y)
        g.choose(n)
        await verify()
      }
      await page.setViewportSize({ width: 344, height: 882 })
      await page.goto('/?mode=' + index + '&desk=' + Number(desk))
      await play('e2')
      await resize(768, 919)
      await resize(942, 756)
      await play('e4')
      assert.equal(g.history.at(-1)?.san, 'e4')
      await resize(882, 344)
      await resize(344, 728)
      await resize(320, 479)
      await resize(375, 540)
      await resize(395, 608)
      if (desk) {
        const r = layout().desk!
        await tap(r.x + 30, r.y + r.height - 15)
        await page.waitForFunction(() => document.activeElement?.id === 'eve-input', undefined, { timeout: 2500 })
        await resize(344, 382)
        await resize(344, 728)
      }
      await resize(280, 1344)
      await play('e7')
      await resize(1400, 260)
      await play('e5')
      assert.equal(g.history.at(-1)?.san, 'e5')
      for (const [w, h] of [
        [2110, 1080],
        [960, 2140],
        [310, 961],
      ])
        await resize(w, h)
      // A non-integer visual scale during a fold must not freeze the old
      // portrait height on a landscape layout.
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1.00001 })
      await resize(983, 348)
      await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
      console.log(mode, desk ? 'desk open' : 'desk closed', 'passed')
    }
} finally {
  await browser.close()
  await server?.close()
}
