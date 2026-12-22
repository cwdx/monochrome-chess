// Run against the Vite build. Keep one mobile tab alive through each fold
// so we exercise viewport events and pointer routing, including mid-move.
// Set FOLD_SHOTS to a directory for device-resolution paired screenshots.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { parseSquare } from 'chessops/util'
import type { SquareName } from 'chessops/types'
import type { DragPreview } from './board-input.ts'
import { Game } from './game.ts'
import { arrange, paired, type Region } from './layout.ts'
import { markings } from './overlays.ts'
import { defaults, preferenceCookie } from './preferences.ts'
import { center, flatCenter } from './projection.ts'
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
      const expectedBoard = (area: Region, flat: boolean, top: number, drag?: DragPreview) => {
        const state = Object.create(g) as Game
        state.flat = flat
        const image = new Scene(area.width, area.height)
        image.paint(state, false, undefined, 0, drag)
        if (!flat)
          assert.ok(
            image.ids.subarray(0, top * area.width).every((id) => id < 0),
            description()
          )
        markings(image, state, true)
        let hash = 0
        for (let i = top * area.width; i < image.bits.length; i++) hash = (Math.imul(hash, 31) + image.bits[i]) | 0
        return { ...area, y: area.y + top, height: area.height - top, hash }
      }
      async function verify(drag?: DragPreview) {
        const frame = layout()
        const boards = [expectedBoard({ x: 0, y: 0, ...frame.board }, g.flat, 20 * frame.scale)]
        if (frame.second) boards.push(expectedBoard(frame.second, true, 22, drag))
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
              return { rect: rect.toJSON(), grid: grid.toJSON(), scroll: [scrollX, scrollY] }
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
        const { rect, grid, scroll } = bounds
        assert.deepEqual(scroll, [0, 0], description())
        assert.ok(
          rect.left >= -1 && rect.top >= -1 && rect.right <= width + 1 && rect.bottom <= height + 1,
          description()
        )
        assert.ok(Math.abs(((grid.width / grid.height) * frame.height) / frame.width - 1) < 0.01, description())
        for (const edge of ['left', 'right', 'top', 'bottom'])
          assert.ok(Math.abs(grid[edge] - rect[edge]) <= 1, description() + ' pointer alignment')
        assert.deepEqual(errors, [])
        return grid
      }
      async function resize(width: number, height: number, capture = false) {
        await page.setViewportSize({ width, height })
        await verify()
        if (capture && mode === 'both' && process.env.FOLD_SHOTS)
          await page.screenshot({
            path: process.env.FOLD_SHOTS + '/both-' + (desk ? 'desk-' : 'record-') + width + 'x' + height + '.png',
          })
      }
      async function tap(x: number, y: number) {
        const bounds = await verify()
        const { width, height } = layout()
        await page.touchscreen.tap(bounds.left + (x * bounds.width) / width, bounds.top + (y * bounds.height) / height)
      }
      async function play(square: SquareName, onFlat = false) {
        const n = parseSquare(square)
        const { second, board } = layout()
        const r = onFlat ? second : undefined
        const area = r ?? board
        const point = g.flat || r ? flatCenter(n, area.width, area.height) : center(n, board)
        await tap((r?.x ?? 0) + point.x, (r?.y ?? 0) + point.y)
        g.choose(n)
        await verify()
      }
      async function dragDiagram(start: SquareName, end: SquareName) {
        const grid = await verify()
        const { second, width, height } = layout()
        assert.ok(second)
        const from = parseSquare(start),
          target = parseSquare(end)
        const a = flatCenter(from, second.width, second.height),
          b = flatCenter(target, second.width, second.height)
        const touch = (p: typeof a) => ({
          x: grid.left + ((second.x + p.x + 0.5) * grid.width) / width,
          y: grid.top + ((second.y + p.y + 0.5) * grid.height) / height,
        })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch(a)] })
        g.choose(from)
        await verify()
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch(b)] })
        // While held, only the diagram follows the finger.
        await verify({ from, target, dx: b.x - a.x, dy: b.y - a.y })
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
        g.choose(target)
        await verify()
      }
      await page.setViewportSize({ width: 344, height: 882 })
      await page.goto('/?mode=' + index + '&desk=' + Number(desk))
      if (mode === 'both') await resize(344, 728)
      await play('e2', true)
      await resize(768, 919, true)
      await resize(512, 342, true)
      await resize(942, 756, true)
      await play('e4')
      assert.equal(g.history.at(-1)?.san, 'e4')
      await resize(882, 344, true)
      await resize(320, 479, true)
      if (desk) {
        const r = layout().desk!
        await tap(r.x + 30, r.y + r.height - 15)
        await page.waitForFunction(() => document.activeElement?.id === 'eve-input', undefined, { timeout: 2500 })
        await resize(344, 382)
        await resize(344, 728)
      }
      await resize(280, 1344)
      await play('e7', true)
      await resize(1400, 260)
      await play('e5')
      assert.equal(g.history.at(-1)?.san, 'e5')
      if (mode === 'both') {
        await resize(344, 882, true)
        await dragDiagram('g1', 'f3')
        await resize(720, 390)
        await dragDiagram('g8', 'f6')
        assert.deepEqual(
          g.history.map((move) => move.san),
          ['e4', 'e5', 'Nf3', 'Nf6']
        )
      }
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
