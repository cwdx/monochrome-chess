import { label, width } from './font.ts'
import { Surface, K, P, LIGHT } from './ink.ts'
import { button, titleBar } from './mac.ts'
import { landscape } from './landscape.ts'
import { stamp } from './staunton.ts'
import type { Game } from './game.ts'

// A scoresheet occupies the spare strip beside or below the board.
export class RecordPanel extends Surface {
  private margin = 0
  private paper?: Uint8Array

  constructor(width: number, height: number) {
    super(width,height)
    if (width < 310 || height < 312) return
    this.margin = Math.min(110, (width-168)>>1)
    this.bits.fill(P)
    for (const night of [false,true]) landscape(this,this.margin,night)
    this.paper = this.bits.slice()
  }

  private buttons: { x: number; y: number; w: number; key: string }[] = []

  hit(x: number, y: number) {
    return this.buttons.find(b => x >= b.x && x < b.x+b.w && y >= b.y-4 && y < b.y+26)?.key
  }

  paint(g: Game, open: boolean, study: boolean) {
    const w = this.width, h = this.height, cx = w >> 1
    const center = (x: number, y: number, title: string) => label(this, x-(width(title)>>1), y, title)
    this.buttons = []
    if (this.paper) this.bits.set(this.paper)
    else this.bits.fill(P)
    this.rect(0,0,1,h)
    this.rect(w-1,0,1,h)
    this.rect(0,h-1,w,1)
    const mode = study ? 'Study' : g.mode === 'FICS' ? 'Live Blitz' : g.mode === 'CPU' ? 'Play Computer' : 'Two Players'
    const moves = g.history
    const count = Math.ceil(moves.length/2)
    if (h < 74) {
      if (h < 20) this.rect(1, 1, w-2, h-2, LIGHT)
      else center(cx, (h-10)>>1, mode + '      ' + moves.slice(-6).map(move => move.san).join('    '))
      return
    }
    titleBar(this, 0, 0, w, study ? 'Study' : 'Move Record')
    const horizontal = w >= 310
    let end = h-5
    if (!study && h >= (horizontal ? 112 : 194)) {
      const buttons = [[g.flat ? '3D Board' : '2D Board','v'], ['Flip Board','f'], ...(open ? [] : [['Chess Desk','desk']])]
      const slot = Math.min(132, Math.floor((w-10) / (horizontal ? buttons.length : 1)))
      end -= horizontal ? 37 : 30 * buttons.length + 7
      this.rect(1,end,w-2,h-end-1,P)
      this.rect(1, end, w-2, 1)
      buttons.forEach(([caption,key],i) => {
        const x = cx - (slot * (horizontal ? buttons.length : 1) >> 1) + (horizontal ? slot*i : 0)
        const y = end + 10 + (horizontal ? 0 : 30*i)
        this.buttons.push({x, y, w:slot, key})
        button(this, x+4, y, slot-8, caption)
      })
    }
    if (this.margin) {
      this.rect(this.margin,22,1,end-22)
      this.rect(w-this.margin-1,22,1,end-22)
    }
    const table = Math.min(w-2-2*this.margin, 320)
    const cols = Math.floor(table/2)-8
    let top = 22
    const portraits = end > 175
    if (portraits) {
      center(cx, top+11, mode)
      stamp(this, {color:'white',role:'king'}, cx-(cols>>1), top+52)
      stamp(this, {color:'black',role:'king'}, cx+(cols>>1), top+52)
      top += 78
    }
    const left = cx - (table >> 1)
    const white = cx - (cols>>1), black = cx + (cols>>1)
    center(white, top+5, 'White')
    center(black, top+5, 'Black')
    this.rect(left, top+20, table, 1)
    top += 21
    const row = horizontal && end-top > 180 ? 25 : 18
    const capacity = Math.floor((end-top)/row)
    const start = Math.max(0, count - capacity)
    for (let i=0; i<capacity; i++) {
      const y = top+i*row
      const n = start+i
      this.rect(left+1, y+row-1, table-2, 1, LIGHT)
      if (n >= count) continue
      label(this, left+3, y+((row-10)>>1), (n+1)+'.')
      center(white, y+((row-10)>>1), moves[2*n].san)
      center(black, y+((row-10)>>1), moves[2*n+1]?.san ?? '')
    }
  }
}
