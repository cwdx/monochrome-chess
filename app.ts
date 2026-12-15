import { createImage, drawImage, updateImage, runApp, type AppOptions, type Frame } from 'tui'
import { Game, computer, promotions, targets } from './game.ts'
import { sequence, type Sequence } from './animation.ts'
import { H, W, center, flatHit, hit, orient } from './projection.ts'
import { Scene } from './scene.ts'
import { MenuBar } from './menu.ts'
import { FicsGame } from './fics-game.ts'

function viewport(f: Frame) {
  const { columns, rows } = f.rect
  const aspect = f.graphics && f.cellSize ? f.cellSize.height / f.cellSize.width : 2
  const w = Math.min(297, columns, Math.round((rows * aspect * W) / H))
  const h = Math.min(297, rows, Math.round((w * H) / W / aspect))
  return { x: (columns - w) >> 1, y: (rows - h) >> 1, columns: w, rows: h }
}

export function options(g = new Game(), clock = () => new Date(), onCrop?: (width: number) => void, onChanges?: () => void) {
  const fics = g instanceof FicsGame ? g : undefined
  const scene = new Scene(),
    menu = new MenuBar()
  const rgba = new Uint8Array(W * H * 4)
  const image = createImage(rgba, W, H)
  let width = W
  let cursor = false,
    dirty = true,
    minute = -1
  let redraw = () => {},
    quit = () => {}
  let drag: { x: number; y: number } | undefined
  let motion: Sequence | undefined,
    startAt: number | undefined,
    lastFrame = -1
  let shownClocks: string | undefined
  let cpuAt: number | undefined

  function command(k: string) {
    if (!k) return
    if (k === 'escape') {
      if (!menu.sheet) fics?.cancelSeek()
      g.promotion = undefined
      g.selected = undefined
      menu.close()
      cursor = false
      return
    }
    if (g.promotion) {
      const promotion = promotions['qrbn'.indexOf(k)]
      if (promotion) {
        g.play({ ...g.promotion, promotion })
        menu.close()
        begin()
      }
      return
    }
    if (fics && menu.sheet === 'resign' && (k === 'enter' || k === 'resign')) {
      fics.resign()
      menu.close()
      return
    }
    if (menu.sheet === 'new' && k === 'enter') k = 'confirm'
    if (menu.sheet && k !== 'confirm') {
      menu.close()
      return
    }
    menu.close()
    if (k === 'q' && typeof self === 'undefined') {
      quit()
      return
    }
    if (fics && k === 'o') return fics.seek()
    if (fics && k === 'r' && fics.phase === 'playing') {
      menu.sheet = 'resign'
      return
    }
    if (fics && ['u', 'n', 'confirm', 'm', 'l', 'p', 's', 'k'].includes(k)) return
    if (k === 'u' || k === 'n' || k === 'confirm') {
      if (k === 'n' && g.history.length) {
        menu.sheet = 'new'
        return
      }
      if (k === 'u') g.undo()
      else g.reset()
      motion = cpuAt = undefined
      cursor = false
    } else if (k === '?') menu.sheet = 'help'
    else if (k === 'h') menu.sheet = 'record'
    else if (k === 'm') {
      g.mode = g.mode === 'CPU' ? '2P' : 'CPU'
      g.selected = undefined
    } else if (k === 'l') g.depth = (g.depth % 3) + 1
    else if (k === '2' || k === '3' || k === 'v') {
      const flat = k === 'v' ? !g.flat : k === '2'
      // The move is already committed. A change of board finishes its playback.
      if (g.flat !== flat) {
        g.flat = flat
        drag = motion = undefined
      }
    } else if (['p', 's', 'k'].includes(k)) g.depth = 'psk'.indexOf(k) + 1
    else if (k === 'b') g.battle = !g.battle
    else if (k === 'f') g.flip = !g.flip
    else if (!motion && !cpuTurn()) {
      if (k === 'enter' || k === 'space') {
        cursor = true
        select(g.cursor)
      } else if (['up', 'down', 'left', 'right'].includes(k)) {
        const s = orient(g.cursor, g.flip)
        const u = (s % 8) + (k === 'right' ? 1 : k === 'left' ? -1 : 0)
        const v = (s >> 3) + (k === 'up' ? 1 : k === 'down' ? -1 : 0)
        if (u >= 0 && u < 8 && v >= 0 && v < 8) g.cursor = orient(8 * v + u, g.flip)
        cursor = true
      }
    }
  }

  function cpuTurn() {
    return g.mode === 'CPU' && g.pos.turn === 'black' && !g.status()
  }

  function begin() {
    motion = sequence(g.history.at(-1)!, g.battle, g.flat)
    startAt = cpuAt = undefined
    lastFrame = -1
    cursor = false
  }

  function select(square: number) {
    const before = g.history.length
    g.choose(square)
    if (g.promotion) menu.sheet = 'promote'
    if (before !== g.history.length) begin()
  }

  function pointer(x: number, y: number, action: 'press' | 'release' | 'move') {
    // Captured drags can finish in the letterbox. Never let an off-screen
    // x coordinate wrap into a different row of the sprite hit map.
    if (x < 0 || x >= W || y < 0 || y >= H) {
      if (action !== 'move') drag = undefined
      return
    }
    const prev = menu.open,
      hover = menu.hover
    const result = menu.pointer(g, x, y, action)
    if (result !== undefined) {
      drag = undefined
      if (!result && prev === menu.open && hover === menu.hover) return
      command(result)
    } else {
      if (action === 'move' || motion || cpuTurn() || g.status()) return
      const cell = g.flat ? flatHit(x, y) : hit(x, y)
      const floor = cell === undefined ? undefined : orient(cell, g.flip)
      const id = scene.ids[y * W + x]
      const options = g.selected === undefined ? [] : targets(g.pos, g.selected)
      let square = floor
      // Legal markers always win. Otherwise prefer the foremost visible man,
      // except at the center of an occupied square under another silhouette.
      if (!g.flat && id >= 0 && (floor === undefined || !options.includes(floor))) {
        const p = cell === undefined ? undefined : center(cell)
        if (!p || floor === undefined || !g.pos.board.occupied.has(floor) || Math.hypot(x - p.x, y - p.y) > 10)
          square = id
      }
      if (action === 'press') {
        cursor = false
        if (square !== undefined) select(square)
        else g.selected = undefined
        drag = g.selected === undefined ? undefined : { x, y }
      } else {
        const from = drag
        drag = undefined
        if (!from || Math.hypot(x - from.x, y - from.y) < 8 || square === undefined || !options.includes(square))
          return
        select(square)
      }
    }
    onChanges?.()
    dirty = true
    redraw()
  }

  function view(f: Frame) {
    redraw = f.redraw
    const now = clock()
    if (motion) {
      startAt ??= f.time
      if (f.time - startAt >= motion.duration) {
        motion = undefined
        dirty = true
      }
    }
    if (!motion && !menu.sheet && menu.open === -1 && cpuTurn()) {
      cpuAt ??= f.time + 250
      if (f.time >= cpuAt) {
        const reply = computer(g.pos, g.depth)
        if (reply && g.play(reply)) {
          begin()
          startAt = f.time
        }
      }
    } else cpuAt = undefined
    const elapsed = f.time - (startAt ?? f.time)
    const tick = Math.floor(elapsed / (g.flat ? 24 : 40))
    const clocks = fics?.clocks()
    if (dirty || clocks !== shownClocks || minute !== now.getMinutes() || (motion && lastFrame !== tick)) {
      scene.paint(g, cursor, motion, elapsed)
      menu.draw(scene, g, now, !!motion, clocks)
      shownClocks = clocks
      if (width !== menu.width(g)) {
        width = menu.width(g)
        onCrop?.(width)
      }
      scene.rgba(rgba)
      updateImage(image)
      minute = now.getMinutes()
      lastFrame = tick
      dirty = false
    }
    drawImage(f, viewport(f), image)
    if (motion || cpuAt !== undefined) f.animate()
  }

  const opts: AppOptions = {
    view,
    mouse: true,
    keys(key, f) {
      const m = key.mouse
      if (m) {
        const rect = viewport(f)
        if (m.button === 'left' || m.action === 'move') {
          const x = Math.floor(((m.x - rect.x + 0.5) * W) / rect.columns)
          const y = Math.floor(((m.y - rect.y + 0.5) * H) / rect.rows)
          pointer(x, y, m.action === 'release' ? 'release' : m.action === 'press' ? 'press' : 'move')
        }
        return true
      }
      if (key.ctrl || key.alt) return false
      command(key.base)
      onChanges?.()
      dirty = true
      return true
    },
  }
  return {
    ...opts,
    pointer,
    setPortrait(portrait: boolean) {
      if (menu.portrait === portrait) return
      menu.portrait = portrait
      menu.open = menu.hover = -1
      dirty = true
      redraw()
    },
    sync(previous: (typeof g.history)[number] | undefined) {
      if (g.history.at(-1) && previous !== g.history.at(-1)) begin()
      else if (!g.history.length) motion = undefined
      dirty = true
      redraw()
    },
    bindQuit(stop: () => void) {
      quit = stop
    },
  }
}

export function start(flat = false, onCrop?: (width: number) => void, g = new Game(), onChanges?: () => void) {
  const fics = g instanceof FicsGame ? g : undefined
  g.flat = flat
  const opts = options(g, undefined, onCrop, onChanges)
  const app = runApp(opts)
  const timer = setInterval(app.redraw, fics ? 250 : 15000)
  opts.bindQuit(app.stop)
  void app.done().then(() => clearInterval(timer))
  return { ...app, sync: opts.sync, pointer: opts.pointer, setPortrait: opts.setPortrait }
}
