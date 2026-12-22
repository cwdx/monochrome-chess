import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, editorBounds, fitImage, logical, paired, rowHeight } from './layout.ts'
import { center, flatCell, flatCenter, flatHit, hit, H, W, framedWidth } from './projection.ts'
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

test('compact live menu keeps Board, both clocks and The Vizier independently clickable', () => {
  const g = new FicsGame()
  g.phase = 'playing'
  const clocks = {white: '0:03.4', black: '0:08.3', ticking: true, turn: 'white'} as const
  for (const [width, boardX] of [[320,78], [418,132], [640,215]]) {
    const menu = new MenuBar()
    menu.draw(new Surface(width,320),g,new Date(),false,clocks,{open:true,study:false})
    assert.equal(menu.pointer(g,boardX,9,'press'),'')
    assert.equal(menu.pointer(g,boardX,29,'release'),'2')
    assert.equal(menu.pointer(g,menu.deskLeft-76,9,'press'),'g')
    assert.equal(menu.pointer(g,menu.deskLeft-22,9,'press'),'g')
    assert.equal(menu.pointer(g,menu.deskLeft+8,9,'press'),'desk')
  }
})

test('each live clock has room for its full label and tenths throughout every menu transition', () => {
  const g = new FicsGame()
  for (const phase of ['playing','watching'] as const) {
    g.phase = phase
    g.side = phase === 'playing' ? 'white' : undefined
    const clocks = {white: '0:08.8', black: '0:08.8', ticking: true, turn: 'black'} as const
    for (let width = 320; width <= 640; width++) {
      const menu = new MenuBar()
      menu.draw(new Surface(width,20),g,new Date(),false,clocks)
      const right = menu.deskLeft - 2
      const left = right - 2 * (10 * 7 + 6)
      assert.equal(menu.pointer(g,left,9,'press'), 'g', phase + ' ' + width)
      assert.equal(menu.pointer(g,right-1,9,'press'), 'g', phase + ' ' + width)
      assert.equal(menu.pointer(g,right+4,9,'press'), 'desk', phase + ' ' + width)
    }
  }
})

test('the smallest live Game menu retains draw, resignation, and Stop Watching', () => {
  const g = new FicsGame(), menu = new MenuBar()
  const clocks = {white:'0:09.8', black:'3:02', turn:'white', ticking:true} as const
  function pick(row: number) {
    menu.draw(new Surface(320,320),g,new Date(),false,clocks)
    menu.pointer(g,45,9,'press')
    return menu.pointer(g,55,30 + 20 * row,'release')
  }
  g.phase = 'playing'
  assert.equal(pick(0), 'local')
  assert.equal(pick(1), 'g')
  assert.equal(pick(2), 'h')
  assert.equal(pick(3), 'draw')
  assert.equal(pick(4), 'r')
  g.phase = 'watching'
  assert.equal(pick(3), 'stop-watch')
})

test('a lifted finger on the extra touch area does not select the first menu item', () => {
  for (const y of [10, 22, 31]) {
    const g = new FicsGame()
    g.phase = 'idle'
    const menu = new MenuBar()
    const screen = new Surface(320, 322)
    menu.table.touch = true
    const draw = () => menu.draw(screen,g,new Date(),false)
    draw()
    menu.pointer(g,45,y,'press')
    draw()
    assert.equal(menu.pointer(g,45,y,'release'), '')
    assert.ok(menu.open >= 0)
    menu.pointer(g,45,31,'press')
    assert.equal(menu.pointer(g,45,31,'release'), 'local')
  }
})

test('short portrait courts magnify controls and keep sheets and the editor usable', () => {
  for (const [width,height,open] of [[320,479,false],[375,540,false],[395,608,true],[420,590,true]] as const) {
    const {board,desk,scale} = arrange({width,height},false,open)
    assert.equal(scale,2)
    assert.ok(board.height / scale >= 280)
    if (desk) assert.ok(desk.height / scale >= 160)
    const menu = new MenuBar()
    const game = new FicsGame()
    const screen = new Surface(board.width / scale,board.height / scale)
    for (const sheet of ['prefs','account','lobby','invite','info','result','library','resign','new','player','promote','record','help'] as const) {
      menu.sheet = sheet
      menu.draw(screen,game,new Date(),false)
      const x = Math.max(6, (screen.width-354)>>1)+15
      let found = false
      for (let y = 20; y < screen.height/2; y++) {
        menu.pointer(game,x,y,'press')
        if (menu.pointer(game,x,y,'release') === 'escape') { found = true; break }
      }
      assert.ok(found,sheet)
    }
  }
})

test('Both Boards keeps every square inside the frame and in reach after folding or rotating', () => {
  for (const width of [280,344,390,512,599,600,720,844,942,1024,1600,4096]) {
    for (const height of [270,390,480,604,740,844,892,1024,2110]) {
      for (const open of [true,false]) {
        const frame = paired({width,height},open)
        const {board, desk, second, record, scale} = frame
        assert.ok(second)
        assert.equal(Boolean(desk),open)
        assert.equal(frame.height % rowHeight,0)
        if (desk) assert.ok(desk.height / scale >= 160 && desk.width / scale >= 280)
        const regions = [{ ...board,x:0,y:0 },second,...(desk ? [desk] : []),...(record ? [record] : [])]
        assert.equal(regions.reduce((n,r) => n+r.width*r.height,0),frame.width*frame.height)
        for (const [i,r] of regions.entries()) {
          assert.ok(r.x >= 0 && r.y >= 0 && r.x+r.width <= frame.width && r.y+r.height <= frame.height)
          for (const n of Object.values(r)) assert.equal(n % scale, 0)
          for (const b of regions.slice(i+1)) {
            assert.ok(r.x+r.width <= b.x || r.y+r.height <= b.y || b.x+b.width <= r.x || b.y+b.height <= r.y)
          }
        }
        const image = fitImage({width,height}, frame)
        assert.ok(image.x >= -1e-6 && image.y >= -1e-6 && image.width <= width+1e-6 && image.height <= height+1e-6)
        assert.ok(board.height >= (scale === 2 ? 496 : H) && board.width >= W)
        const step = flatCell(second.width,second.height)
        assert.ok(step >= 48)
        for (let sq=0; sq<64; sq++) {
          const p = center(sq,board)
          assert.equal(hit(p.x,p.y,board),sq)
          const {x,y} = flatCenter(sq,second.width,second.height)
          for (const dx of [-1,1]) for (const dy of [-1,1]) {
            const px=x+dx*(step/2-1), py=y+dy*(step/2-1)
            assert.ok(px>=0 && px<second.width && py>=22 && py<second.height)
            assert.equal(flatHit(px,py,second.width,second.height),sq)
          }
        }
      }
    }
  }
})
