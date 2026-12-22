// Run against the built site. Browser WebMCP calls are real, the model is stubbed
// so this test never incurs Gateway costs or starts a multiplayer game.
import assert from 'node:assert/strict'
import { center, flatCenter } from '../projection.ts'
import { arrange } from '../layout.ts'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-experimental-web-platform-features'],
})
try {
  const page = await browser.newPage({
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  })
  const errors = []
  page.setDefaultTimeout(9000)
  const questions = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/eve/v1/chess/ask', route => {
    questions.push(route.request().postDataJSON())
    return route.fulfill({ json: { reply: 'The Sicilian Defence.', panel: 'opening', san: '' } })
  })
  let frame
  const verify = async (flat, open) => {
    frame = arrange(page.viewportSize(), flat, open)
    await page.waitForFunction(({width,height,desk}) => {
      const canvas = document.querySelector('canvas.term-image')
      return canvas?.height === height && canvas.width === width &&
        document.querySelector('#eve-toggle').getAttribute('aria-expanded') === String(!!desk)
    }, frame)
    const saved = await page.evaluate(() => JSON.parse(decodeURIComponent(document.cookie.split('; ').find(s=>s.startsWith('rook-crown=')).slice(11))))
    assert.equal(saved.desk, open)
    assert.equal(saved.flat, flat)
  }
  await page.goto('/?view=2d&eve=1&keep=1#game')
  await verify(true,true)
  assert.ok(page.url().endsWith('/?keep=1#game'))
  await page.waitForFunction(async () => (await document.modelContext.getTools()).some(t => t.name === 'chess_study'))
  const tools = await page.evaluate(async () => (await document.modelContext.getTools()).map(t => t.name))
  for (const key of ['position', 'move', 'view', 'ask', 'study']) assert.ok(tools.includes('chess_' + key))
  const call = (name, args = {}) => page.evaluate(async ({ name, args }) => {
    const ctx = document.modelContext
    const tool = (await ctx.getTools()).find(t => t.name === 'chess_' + name)
    const result = await ctx.executeTool(tool, args)
    return typeof result === 'string' ? JSON.parse(result) : result
  }, { name, args })
  const say = async text => {
    const input = page.locator('#eve-input')
    await input.fill(text)
    await input.press('Enter')
    await page.waitForFunction(() => !document.querySelector('#eve-input').value)
  }
  const tap = async (x, y, w = frame.width, h = frame.height) => {
    const rect = await page.locator('main').boundingBox()
    await page.touchscreen.tap(rect.x + rect.width * x / w, rect.y + rect.height * y / h)
  }
  const field = x => tap(x,frame.height-20)
  await field(64)
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  await page.keyboard.type('move')
  await field(24)
  await page.waitForFunction(()=>document.querySelector('#eve-input').selectionStart === 0)
  await page.keyboard.type('my ')
  assert.equal(await page.locator('#eve-input').inputValue(), 'my move')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('X')
  assert.equal(await page.locator('#eve-input').inputValue(), 'my movXe')
  await tap(4, 50)
  await page.waitForFunction(()=>document.activeElement?.id !== 'eve-input')
  await field(120)
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  await say('E four')
  const { position } = await call('position')
  const response = await call('move', {move:'c5',position})
  assert.deepEqual(response.moves,['e4','c5'])
  assert.equal(questions.length,0)
  assert.equal((await call('ask', { question:'Which opening?' })).answer,'The Sicilian Defence.')
  assert.deepEqual(questions[0].record,['e4','c5'])
  assert.equal(questions[0].fen,response.position)
  await say('knight to f3')
  await call('study', {topic:'review'})
  await tap(50,frame.height-50)
  await page.waitForFunction(() => document.querySelector('#eve-access output').textContent.includes('c5'))
  await call('study', {topic:'home'})
  await tap(frame.desk.x + frame.desk.width-84,frame.desk.y+10)
  await page.waitForFunction(() => document.cookie.includes('rook-audio=00'))
  await tap(15,frame.desk.y+10)
  await verify(true,false)
  await page.reload()
  await verify(true,false)
  await page.setViewportSize({width:1180,height:850})
  await verify(true,false)
  await tap(frame.board.width-20,10)
  await verify(true,true)
  assert.equal(frame.desk.y,0)
  await tap(frame.desk.x+40,frame.height-18)
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  assert.equal((await call('view',{view:'3d'})).view,'3d')
  await verify(false,true)
  await page.reload()
  await verify(false,true)
  await page.setViewportSize({width:390,height:844})
  await verify(false,true)
  await tap(26,frame.height-33)
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  await tap(28,frame.desk.y+20)
  await verify(false,false)
  await tap(frame.board.width-42,19)
  await verify(false,true)
  assert.deepEqual((await call('position')).moves,['e4','c5','Nf3'])
  // Drag off the edge into the sidebar, then retry on the board. A drop
  // over a command must neither invoke it nor commit a move.
  await page.setViewportSize({width:1280,height:720})
  await verify(false,true)
  const drag = async (from,to) => {
    const at = pt => page.mouse.move(pt.x * 1280 / frame.width, pt.y * 720 / frame.height)
    await at(from)
    await page.mouse.down()
    await at(to)
    await page.mouse.up()
  }
  const d7 = center(51,frame.board)
  await drag(d7,{x:frame.desk.x+16,y:12})
  assert.deepEqual((await call('position')).moves,['e4','c5','Nf3'])
  await verify(false,true)
  await drag(d7,center(43,frame.board))
  assert.deepEqual((await call('position')).moves,['e4','c5','Nf3','d6'])
  await call('view',{view:'2d'})
  await verify(true,true)
  await drag(flatCenter(11,frame.board.width),flatCenter(27,frame.board.width))
  assert.deepEqual((await call('position')).moves,['e4','c5','Nf3','d6','d4'])
  await page.keyboard.press('3')
  await verify(false,true)
  await page.keyboard.press('/')
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  await page.keyboard.type('2')
  assert.equal(await page.locator('#eve-input').inputValue(),'2')
  await verify(false,true)
  assert.deepEqual(errors,[])
  console.log('The Vizier, WebMCP, touch, preferences and board recovery passed')
} finally {
  await browser.close()
}
