// Run against the built site. Browser WebMCP calls are real, the model is stubbed
// so this test never incurs Gateway costs or starts a multiplayer game.
import assert from 'node:assert/strict'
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
  await page.goto('/?view=2d&eve=1')
  await page.waitForFunction(() => document.querySelector('canvas.term-image')?.height === 592)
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
  const tap = async (x, y, w = 418, h = 592) => {
    const rect = await page.locator('main').boundingBox()
    await page.touchscreen.tap(rect.x + rect.width * x / w, rect.y + rect.height * y / h)
  }
  await tap(64, 570)
  await page.waitForFunction(()=>document.activeElement?.id === 'eve-input')
  await page.keyboard.type('move')
  await page.waitForTimeout(140)
  await tap(24, 570)
  await page.waitForFunction(()=>document.querySelector('#eve-input').selectionStart === 0)
  await page.keyboard.type('my ')
  assert.equal(await page.locator('#eve-input').inputValue(), 'my move')
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.type('X')
  assert.equal(await page.locator('#eve-input').inputValue(), 'my movXe')
  await tap(4, 50)
  await page.waitForFunction(()=>document.activeElement?.id !== 'eve-input')
  await tap(120,570)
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
  await tap(50, 537)
  await page.waitForFunction(() => document.querySelector('#eve-access output').textContent.startsWith('c5'))
  await call('study', {topic:'home'})
  await tap(367,451)
  await page.waitForFunction(() => document.cookie.includes('rook-audio=00'))
  await tap(395,10)
  await page.waitForFunction(() => document.querySelector('canvas.term-image')?.height === 432)
  await page.setViewportSize({width:1180,height:850})
  await page.waitForFunction(() => document.querySelector("main").getBoundingClientRect().width > 1000)
  await tap(618,10,640,432)
  await page.waitForFunction(() => document.querySelector('canvas.term-image')?.height === 592)
  assert.equal((await call('view',{view:'3d'})).view,'3d')
  await page.reload()
  await page.waitForSelector('canvas.term-image')
  assert.deepEqual((await call('position')).moves,['e4','c5','Nf3'])
  assert.deepEqual(errors,[])
  console.log('Eve, WebMCP, touch, preferences and board recovery passed')
} finally {
  await browser.close()
}
