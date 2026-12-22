import { sequence } from './animation.ts'
import { copyBoard } from './companion/study.ts'
import type { Game } from './game.ts'
import { label, width } from './font.ts'
import { K, P } from './ink.ts'
import { Scene } from './scene.ts'
import { W, H } from './projection.ts'
import type { Table } from './table.ts'

export class Replay {
  private scene = new Scene()
  private game: Game
  private events: { start: number; clip: ReturnType<typeof sequence>; game: Game }[] = []
  private length = 0
  private start?: number
  private played = -1
  private table: Table
  private final = false
  get done() {
    return this.final
  }

  constructor(game: Game, table: Table, battles = game.battle) {
    this.game = copyBoard(game)
    this.table = table
    this.game.flat = false
    for (let i = Math.max(0, game.history.length - 4); i < game.history.length; i++) {
      const clip = sequence(game.history[i], battles)
      this.events.push({ start: this.length, clip, game: copyBoard(this.game, i + 1) })
      this.length += clip.duration + 130
    }
  }
  advance(now: number) {
    this.start ??= now
    const elapsed = this.table.prefs.motion ? now - this.start : this.length
    const index = this.events.findLastIndex((e) => elapsed >= e.start)
    const e = this.events[index]
    const playing = elapsed < this.length && e
    if (playing && this.played !== index) {
      this.played = index
      this.table.post({ type: 'sound', name: e.clip.victim === undefined ? 'move' : 'capture' })
    }
    this.final = elapsed >= this.length
    return {
      game: playing ? e.game : this.game,
      clip: playing ? e.clip : undefined,
      elapsed: elapsed - (e?.start ?? 0),
    }
  }

  paint(out: Uint8Array, w: number, h: number, now: number) {
    const { game, clip, elapsed } = this.advance(now)
    this.scene.paint(game, false, clip, elapsed)
    const m = game.history.at(-1)
    const text = 'Replay   ·   ' + (m ? m.pos.fullmoves + (m.pos.turn === 'white' ? '.' : '...') + m.san : '')
    const right = 'Esc or tap to return'
    this.scene.rect(0, 0, W, 22, K)
    this.scene.rect(0, 0, W, 19, P)
    label(this.scene, 10, 4, text)
    label(this.scene, W - width(right) - 10, 4, right)
    const scale = Math.min(w / W, h / H)
    const x0 = Math.floor((w - W * scale) / 2),
      y0 = Math.floor((h - H * scale) / 2)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const u = Math.floor((x - x0) / scale),
          v = Math.floor((y - y0) / scale),
          i = (y * w + x) * 4
        const c = u >= 0 && v >= 0 && u < W && v < H ? this.scene.bits[v * W + u] : (x + y) & 1
        out[i] = out[i + 1] = out[i + 2] = c * 255
        out[i + 3] = 255
      }
  }
}
