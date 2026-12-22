import { sequence } from './animation.ts'
import { copyBoard, moveNumber } from './companion/study.ts'
import { encounter, pairCount } from './examples.ts'
import { defenders } from './encounters.ts'
import type { Game } from './game.ts'
import { label, width } from './font.ts'
import { K, P, Surface } from './ink.ts'
import { button } from './mac.ts'
import { Scene } from './scene.ts'
import { W, H, center, orient, type Extent } from './projection.ts'
import type { Table } from './table.ts'

export function finish(game: Game, battles = game.battle) {
  const from = Math.max(0, game.history.length - 4)
  const start = copyBoard(game, from, true)
  let duration = 0
  const shots = game.history.slice(from).map((move, i) => {
    const clip = sequence(move, battles)
    const frame = copyBoard(game, from + i + 1, true)
    frame.flat = false
    const shot = { at: duration, game: frame, clip }
    duration += clip.duration + 130
    return shot
  })
  start.flat = false
  function sample(time: number) {
    const i = shots.findLastIndex((s) => s.at <= time)
    const shot = shots[i]
    const elapsed = time - (shot?.at ?? 0)
    const playing = shot && elapsed < shot.clip.duration
    return { game: shot?.game ?? start, clip: playing ? shot.clip : undefined, elapsed, i }
  }
  return { duration, shots, start, sample }
}

const keys = ['left', 'space', 'right', 's', 'f', 'escape']

export class Replay {
  private scene = new Scene()
  private film: ReturnType<typeof finish>
  private clock?: number
  private played = -1
  private table: Table
  private flipped: boolean
  private stopped = false
  private slow = false
  private time = 0
  private study?: number
  private title = ''
  private pressed?: string
  private hover?: string
  private strip?: { x: number; y: number; scale: number; surface: Surface }
  get done() {
    return this.stopped
  }
  get heading() {
    return this.study === undefined ? 'Replay' : this.study + 1 + '/' + pairCount + '   ' + this.title
  }
  get controls() {
    return (
      'Esc return  Space ' +
      (this.stopped ? 'play' : 'pause') +
      '  Left/right ' +
      (this.study === undefined ? 'move' : 'scene') +
      '  F flip  S ' +
      (this.slow ? 'normal' : 'slow')
    )
  }

  constructor(game: Game, table: Table, battles = game.battle, gallery = false) {
    this.table = table
    this.flipped = game.flip
    this.film = finish(game, battles)
    if (gallery) this.load(0)
    else if (!table.prefs.motion) this.seek(this.film.duration)
  }

  private load(index: number) {
    this.study = (index + pairCount) % pairCount
    const { game, label, title } = encounter(this.study)
    this.title = label + (this.table.prefs.commentary ? '   ·   ' + title : '')
    this.film = finish(game, true)
    this.clock = undefined
    this.played = -1
    this.time = 0
    this.stopped = false
    if (!this.table.prefs.motion) this.seek(this.film.shots[0].clip.travel + 450)
  }

  private seek(ms: number) {
    this.stopped = true
    this.clock = undefined
    this.time = Math.min(this.film.duration, Math.max(0, ms))
  }

  // Return false only to dismiss the player. Nothing here edits the source
  // board, its orientation, the game clock or a saved annotation.
  key(k: string) {
    if (k === 'escape' || k === 'tap' || k === 'q') return false
    if (k === 'f') this.flipped = !this.flipped
    if (k === 's') this.slow = !this.slow
    if (k === 'home') this.seek(0)
    if (k === 'end') this.seek(this.film.duration)
    if (k === 'space' || k === ' ' || k === 'enter') {
      if (this.time >= this.film.duration) {
        this.time = 0
        this.played = -1
      }
      this.stopped = !this.stopped
      this.clock = undefined
    }
    if (k === 'left' || k === 'right') {
      const back = k === 'left'
      if (this.study !== undefined) this.load(this.study + (back ? -1 : 1))
      else {
        const shots = this.film.shots
        const shot = back ? shots.findLast((s) => s.at < this.time) : shots.find((s) => s.at > this.time)
        this.seek(shot?.at ?? (back ? 0 : this.film.duration))
      }
    }
    if (k === 'up' || k === 'down') {
      const d = k === 'up' ? -1 : 1
      if (this.study !== undefined) this.load(this.study + defenders.length * d)
      else this.seek(this.time + 40 * d)
    }
    return true
  }

  advance(now: number) {
    if (!this.stopped) {
      this.time = Math.min(
        this.film.duration,
        this.time + Math.max(0, now - (this.clock ?? now)) * (this.slow ? 0.25 : 1)
      )
      this.clock = now
      if (this.time === this.film.duration) this.stopped = true
    }
    const frame = this.film.sample(this.time)
    if (frame.clip && !this.stopped && this.played !== frame.i) {
      this.table.post({ type: 'sound', name: frame.clip.victim === undefined ? 'move' : 'capture' })
    }
    this.played = frame.i
    frame.game.flip = this.flipped
    return frame
  }

  // Character terminals show the position before each step rather than the
  // next ply, which the pixel renderer needs for its moving cels.
  textBoard(now: number) {
    const frame = this.advance(now)
    const board =
      frame.clip && frame.elapsed < frame.clip.travel
        ? (this.film.shots[frame.i - 1]?.game ?? this.film.start)
        : frame.game
    board.flip = this.flipped
    return board
  }

  pointer(x: number, y: number, action: 'press' | 'release' | 'move') {
    const strip = this.strip
    if (!strip || (!this.pressed && action !== 'press')) return
    const { surface, scale } = strip
    const u = (x - strip.x) / scale,
      v = (y - strip.y) / scale
    const inside = u >= 0 && u < surface.width && v >= 0 && v < surface.height
    const hit = !inside ? 'tap' : v < surface.height / 2 ? 'seek' : keys[Math.floor((u * keys.length) / surface.width)]
    this.hover = hit
    if (action === 'press') this.pressed = hit
    if (this.pressed === 'seek') this.seek(((u - 10) / (surface.width - 20)) * this.film.duration)
    if (action === 'release') {
      const activate = this.pressed === hit
      this.pressed = this.hover = undefined
      if (activate && !this.key(hit)) return 'exit'
    }
    return 'redraw'
  }

  paint(out: Uint8Array, w: number, h: number, now: number, view: Extent = { width: w, height: h }) {
    const { game, clip, elapsed } = this.advance(now)
    this.scene.paint(game, false, clip, elapsed)
    const title = this.study === undefined ? 'Replay   ·   ' + moveNumber(game.history.at(-1)) : this.heading
    this.scene.rect(0, 0, W, 22, K)
    this.scene.rect(0, 0, W, 19, P)
    label(this.scene, 10, 4, title)
    const right = this.slow ? '1/4 speed' : 'ChessDuel 64'
    label(this.scene, W - width(right) - 10, 4, right)

    // Keep the controls independent of the board. In particular a tall
    // folded phone can devote two full touch rows to scrubbing and stepping.
    const pitch = Math.max(w / view.width, h / view.height)
    const sw = Math.max(288, Math.min(514, Math.floor(w / pitch)))
    const sh = this.table.touch ? 90 : 58
    const scale = Math.min(w / sw, h / (sh * 3), pitch)
    const strip = new Surface(sw, sh)
    strip.bits.fill(P)
    const marker = Math.round(10 + ((sw - 20) * this.time) / (this.film.duration || 1))
    const mid = Math.floor(sh / 4)
    strip.rect(0, 0, sw, 1)
    strip.rect(10, mid, sw - 19, 1)
    for (const shot of this.film.shots)
      strip.rect(Math.round(10 + ((sw - 20) * shot.at) / this.film.duration), mid - 4, 2, 9)
    strip.rect(marker - 5, mid - 8, 11, 17)
    strip.rect(marker - 3, mid - 6, 7, 13, P)
    const labels = ['Prev', this.stopped ? 'Play' : 'Pause', 'Next', this.slow ? '1x' : '1/4', 'Flip', 'Done']
    for (const [i, text] of labels.entries()) {
      const left = Math.floor((sw * i) / keys.length)
      button(
        strip,
        left + 2,
        sh - mid - 10,
        Math.floor(sw / keys.length) - 4,
        text,
        false,
        this.pressed === keys[i] && this.hover === keys[i]
      )
    }
    const zoom = Math.min(w / W, (h - sh * scale) / H)
    // On a tall screen magnify the duelling pair above the whole court.
    // A fixed camera keeps the floor hatch still as the attacker arrives.
    const free = h - sh * scale - H * zoom
    const loupe = this.study !== undefined && free >= w * 0.65 ? Math.min(w, free) : 0
    const inset = Math.floor((free - loupe) / 2)
    const top = Math.floor(inset + loupe)
    const left = Math.floor((w - W * zoom) / 2)
    this.strip = { surface: strip, x: Math.floor((w - sw * scale) / 2), y: Math.floor(top + H * zoom), scale }
    const target = this.film.shots[0]?.clip.victim
    const focus = center(orient(target ?? 35, this.flipped))
    const magnify = Math.min(w / 202, loupe / 176)
    for (let y = 0; y < h; y++) {
      const detail = y >= inset && y < top
      const controls = y >= this.strip.y
      const surface = controls ? strip : this.scene
      const ratio = controls ? scale : zoom
      const v = detail
        ? Math.round(focus.y - 57 + (y - inset - loupe / 2) / magnify)
        : Math.floor((y - (controls ? this.strip.y : top)) / ratio)
      for (let x = 0; x < w; x++) {
        const u = detail
          ? Math.round(focus.x + (x - w / 2) / magnify)
          : Math.floor((x - (controls ? this.strip.x : left)) / ratio)
        const i = (y * w + x) * 4
        const c =
          detail && y === top - 1
            ? K
            : u >= 0 && v >= 0 && u < surface.width && v < surface.height
              ? surface.bits[v * surface.width + u]
              : (x + y) & 1
        out[i] = out[i + 1] = out[i + 2] = c * 255
        out[i + 3] = 255
      }
    }
  }
}
