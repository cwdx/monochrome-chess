import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, editorBounds, logical, rowHeight } from './layout.ts'
import { center, flatCenter, flatHit, hit, H, W, framedWidth } from './projection.ts'
import { MenuBar } from './menu.ts'
import { FicsGame } from './fics-game.ts'
import { Surface } from './ink.ts'

test('responsive regions tile the entire window and preserve board hit tests', () => {
  for (const [width,height] of [[320,720], [390,844], [360,480], [768,1024], [928,836], [844,390],
    [960,720], [1280,864], [1440,900], [1920,1080], [3440,1440], [5120,1440]]) {
    for (const flat of [true,false]) for (const open of [true,false]) {
      const frame = arrange({width,height}, flat, open)
      const {board,desk,record,scale} = frame
      assert.ok(Math.abs(width/height * frame.height - frame.width) <= 3)
      assert.equal(frame.height%rowHeight, 0)
      assert.equal(Math.ceil(frame.width / frame.height * frame.height), frame.width)
      assert.equal(!!desk,open)
      assert.ok(board.width >= (flat ? framedWidth : W))
      assert.ok(flat ? board.height === H : board.height >= H)
      const regions = [{...board,x:0,y:0}, ...(desk ? [desk] : []), ...(record ? [record] : [])]
      let area = 0
      for (const [i,r] of regions.entries()) {
        assert.ok(r.x>=0 && r.y>=0 && r.x+r.width <= frame.width && r.y+r.height <= frame.height)
        for (const value of Object.values(r)) assert.equal(value%scale,0)
        area += r.width*r.height
        for (const other of regions.slice(i+1))
          assert.ok(r.x+r.width <= other.x || r.y+r.height <= other.y || other.x+other.width <= r.x || other.y+other.height <= r.y)
      }
      assert.equal(area, frame.width*frame.height)
      if (desk) {
        if (width < height) assert.equal(desk.y,board.height)
        if (width/height > 1.4) assert.equal(desk.x,board.width)
        assert.ok(editorBounds(logical(desk,scale)).width >= 180)
      }
      for(let sq=0; sq<64; sq++) {
        const {x,y} = flat ? flatCenter(sq,board.width) : center(sq,board)
        assert.equal(flat ? flatHit(x,y,board.width) : hit(x,y,board),sq)
      }
    }
  }
})

test('compact live menu separates Settings from the pair of clocks', () => {
  const g = new FicsGame()
  for (const width of [320,418,640]) {
    const menu = new MenuBar()
    menu.draw(new Surface(width,320),g,new Date(),false,undefined,{open:true,study:false})
    assert.equal(menu.pointer(g,165,9,'press'),'')
    assert.equal(menu.open,3)
    menu.close()
    assert.equal(menu.pointer(g,menu.deskLeft-22,9,'press'),'g')
  }
})
