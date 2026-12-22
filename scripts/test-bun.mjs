// Bun's PTY runs the shipped TUI and its stockfish worker with no browser.
// Test source, the standalone JS file, and the optional native executable.
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
const binaries = [[process.execPath, 'cli.ts']]
if (existsSync('bin/chessduel64.mjs')) binaries.push([process.execPath, 'bin/chessduel64.mjs'])
if (existsSync('bin/chessduel64')) binaries.push([resolve('bin/chessduel64')])
for (const exe of binaries) {
  const folder = mkdtempSync(join(tmpdir(), 'chessduel-test-'))
  const pgn = join(folder, 'moves.pgn')
  let screen = ''
  const child = Bun.spawn([...exe, '--quiet', '--no-intro', '--text', '--local', '--2d', '--export', pgn], {
    env: {
      ...process.env,
      XDG_DATA_HOME: folder,
      TERM_PROGRAM: 'Apple_Terminal',
      TERM: 'xterm-256color',
      NO_COLOR: '1',
    },
    terminal: {
      cols: 104,
      rows: 34,
      data(_, bytes) {
        screen += new TextDecoder().decode(bytes).replace(/\x1b\[[0-9;?<>]*[a-zA-Z]/g, '')
      },
    },
  })
  const wait = async (condition) => {
    for (let i = 0; i < 180; i++) {
      if (condition()) return
      await Bun.sleep(50)
    }
    throw new Error('No expected terminal response. ' + screen.slice(-600))
  }
  const send = async (value) => {
    child.terminal.write(value)
    await Bun.sleep(120)
  }
  try {
    await wait(() => screen.split(' ').join('').includes('Whitetomove'))
    await send('/')
    for (const command of ['e4', 'e5', 'analyse']) {
      await send(command)
      await send('\r')
    }
    await wait(() => screen.includes('depth') && screen.includes('Try'))
    await send('\x1b')
    await send('q')
    await wait(() => child.exitCode !== null)
    assert.equal(await child.exited, 0)
    assert.match(readFileSync(pgn, 'utf8'), /1\. e4 e5 \*/)
    console.log('Passed ' + exe.join(' '))
  } finally {
    if (child.exitCode === null) child.kill()
    child.terminal.close()
    rmSync(folder, { recursive: true, force: true })
  }
}
