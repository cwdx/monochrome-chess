import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
const server = process.env.BASE_URL
  ? null
  : await preview({ configFile: false, preview: { host: '127.0.0.1', port: 5188 } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ['--enable-experimental-web-platform-features'],
})
try {
  const page = await browser.newPage({ baseURL: process.env.BASE_URL ?? server.resolvedUrls.local[0] })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let snapshot
  await page.route('**/eve/v1/chess/ask', (route) => {
    snapshot = route.request().postDataJSON()
    return route.fulfill({ json: { reply: 'Look at the centre.', panel: 'none', san: '' } })
  })
  await page.goto('/?view=2d&desk=1&intro=0')
  const say = async (message) => {
    const input = page.locator('#eve-input')
    await input.fill(message)
    await input.press('Enter')
    await page.waitForFunction(() => !document.querySelector('#eve-input').value)
  }
  const wait = async (text) => {
    try {
      await page.waitForFunction(
        (value) => document.querySelector('#eve-access output').textContent.includes(value),
        text,
        { timeout: 8000 }
      )
    } catch (e) {
      console.error(await page.locator('#eve-access output').textContent(), errors)
      throw e
    }
  }
  await say('clock 3+2')
  await wait('Local clock set')
  // Read the actual position through the browser's registered WebMCP tool.
  await page.waitForFunction(async () =>
    (await document.modelContext.getTools()).some((t) => t.name === 'chess_position')
  )
  const moves = await page.evaluate(async () => {
    const ctx = document.modelContext
    const tool = (await ctx.getTools()).find((t) => t.name === 'chess_position')
    const result = await ctx.executeTool(tool, {})
    return (typeof result === 'string' ? JSON.parse(result) : result).moves
  })
  assert.deepEqual(moves, [])
  await say('f3')
  await say('e5')
  await say('g4')
  await say('analyse')
  await wait('Mate in 1')
  await say('Why is this losing?')
  await wait('Look at the centre')
  assert.equal(snapshot.analysis.line[0], 'Qh4#')
  assert.equal(snapshot.analysis.mate, 1)
  await say('turning point')
  await wait('Reveal')
  await say('retry')
  await wait('Try the improvement')
  assert.deepEqual(errors, [])
  console.log('WebMCP, clock, Stockfish worker, Eve context and saved retry passed')
} finally {
  await browser.close()
  if (server) await server.close()
}
