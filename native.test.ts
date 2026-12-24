import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { FicsGame } from './fics-game.ts'
import { credentialStore } from './native-credentials.ts'
import { promptFicsLogin } from './native-login.ts'
import { NativeSession } from './native-session.ts'
import { NativeStorage, options, readGame } from './native.ts'

const login = { handle: 'Bishop', password: 'example-only!' }

test('terminal sign-in masks input and restores the keyboard on submit or cancel', async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode(value: boolean) {
      this.isRaw = value
    },
  })
  const output = Object.assign(new PassThrough(), { isTTY: true })
  let screen = ''
  output.on('data', (chunk) => (screen += chunk))
  for (const key of ['\r', '\x1b']) {
    const pending = promptFicsLogin(input, output)
    assert.ok(input.isRaw)
    input.write(login.handle + '\r' + login.password + key)
    assert.deepEqual(await pending, key === '\r' ? login : undefined)
    assert.equal(input.isRaw, false)
    assert.doesNotMatch(screen, /example-only/)
  }
  assert.throws(
    () => options(['--login', login.password]),
    (e) => !String(e).includes(login.password)
  )
})

test('only a verified login reaches the system keyring and resumes once', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'chessduel-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const storage = new NativeStorage(dir)
  assert.equal(options(['--login']).remember, false)
  for (const platform of ['darwin', 'linux'] as const) {
    let stored = ''
    const vault = credentialStore(platform, async (_, args, input) => {
      assert.doesNotMatch(args.join(' '), /example-only|Bishop/)
      if (input) stored = platform === 'darwin' ? Buffer.from(input.split(' -X ')[1].trim(), 'hex').toString() : input
      return { code: 0, stdout: stored, diagnostic: false }
    })
    const session = new NativeSession(storage, vault)
    const game = new FicsGame()
    session.remember(login)
    session.update(game, () => {})
    assert.equal(stored, '')
    game.registered = true
    game.guest = login.handle
    game.ready()
    session.update(game, () => {})
    await session.close()
    assert.equal(readFileSync(join(dir, 'signin.json'), 'utf8'), 'true')
    assert.deepEqual(await session.resume(), login)
    assert.equal(await session.resume(), undefined)
    await session.forget()
    assert.equal(storage.remembered, false)
  }
})

test('quiet preferences and PGN survive restart, exports cannot overwrite files', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'chessduel-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const store = new NativeStorage(dir)
  const { prefs, settings } = store.load(['--quiet', '--2d', '--no-intro'])
  store.save(prefs, settings)
  const saved = new NativeStorage(dir).load([])
  assert.equal(saved.settings.sounds || saved.prefs.music || saved.prefs.intro, false)
  assert.ok(saved.prefs.flat)
  const file = store.export('1. e4 e5 *')
  assert.throws(() => store.export('overwrite', file))
  store.reset()
  assert.equal(store.load([]).prefs.intro, true)
  assert.deepEqual(readGame(file).board.moves, ['e2e4', 'e7e5'])
})
