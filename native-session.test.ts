import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { type TestContext } from 'node:test'
import { FicsGame } from './fics-game.ts'
import type { FicsLogin } from './fics-websocket.ts'
import { NativeStorage, options } from './native.ts'
import { NativeSession } from './native-session.ts'

const login = { handle: 'Knight', password: 'test-only!' }
function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'chessduel-account-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  let item: FicsLogin | undefined
  const calls: string[] = []
  const vault = {
    async read() {
      calls.push('read')
      return item
    },
    async save(value: FicsLogin) {
      calls.push('save')
      item = { ...value }
    },
    async forget() {
      calls.push('forget')
      item = undefined
    },
  }
  const storage = new NativeStorage(dir)
  const session = new NativeSession(storage, vault)
  const game = new FicsGame()
  const messages: string[] = []
  const update = () => session.update(game, (msg) => messages.push(msg))
  function accept() {
    game.guest = 'KNIGHT'
    game.registered = true
    game.ready()
    update()
  }
  return { dir, vault, storage, session, game, update, accept, calls, messages }
}

test('login persistence is explicit, independent of watch, and has a guest override', () => {
  assert.equal(options(['--login']).remember, false)
  assert.equal(options(['--remember', '--watch']).login, true)
  assert.equal(options(['--guest', '--watch']).guest, true)
  assert.throws(() => options(['--remember', '--guest']))
  assert.throws(() => options(['--remember', '--local']))
  assert.throws(
    () => options(['--remember=secret']),
    (e) => !String(e).includes('secret')
  )
  assert.throws(() => options(['--login', '--import', 'x']))
})

test('only a confirmed matching login survives restart and only a boolean is written to disk', async (t) => {
  const { session, storage, dir, vault, update, accept, calls } = fixture(t)
  assert.equal(await session.resume(), undefined)
  session.remember(login)
  update()
  assert.deepEqual(calls, [])
  accept()
  update()
  await session.close()
  assert.deepEqual(calls, ['save'])
  assert.equal(storage.remembered, true)
  assert.deepEqual(readdirSync(dir), ['signin.json'])
  assert.equal(readFileSync(join(dir, 'signin.json'), 'utf8'), 'true')
  const restarted = new NativeSession(new NativeStorage(dir), vault)
  assert.deepEqual(await restarted.resume(), login)
  assert.equal(await restarted.resume(), undefined)
  await restarted.forget()
  assert.equal(storage.remembered, false)
  assert.equal(await session.resume(), undefined)
  assert.deepEqual(calls, ['save', 'read', 'forget'])
})

test('cancelled, unrequested, guest and mismatched sign-ins never save', async (t) => {
  const { session, game, update, accept, calls } = fixture(t)
  session.remember(login)
  await session.close()
  accept()
  for (const name of ['GuestAAAA', 'Other']) {
    session.remember(login)
    game.guest = name
    game.registered = name === 'Other'
    update()
  }
  game.disconnect()
  session.remember(login)
  update()
  accept()
  await session.close()
  assert.deepEqual(calls, [])
})

test('a bad saved password disables further automatic sign-ins but a network failure does not', async (t) => {
  const { session, storage, game, update, accept } = fixture(t)
  session.remember(login)
  accept()
  await session.close()
  for (const [error, expected] of [
    ['Disconnected', true],
    ['FICS sign-in failed. Check your handle and password.', false],
  ] as const) {
    assert.deepEqual(await session.resume(), login)
    game.connecting()
    game.disconnect()
    game.authError = error
    update()
    await session.close()
    assert.equal(storage.remembered, expected)
  }
  assert.equal(await session.resume(), undefined)
})

test('sign-out waits for a pending write and keyring errors stay out of the UI', async (t) => {
  const { session, storage, accept, vault, calls, messages } = fixture(t)
  const writing = Promise.withResolvers<void>()
  const save = vault.save
  vault.save = async (value) => {
    await writing.promise
    await save(value)
  }
  session.remember(login)
  accept()
  const done = session.forget()
  writing.resolve()
  await done
  assert.deepEqual(calls, ['save', 'forget'])
  assert.equal(storage.remembered, false)
  vault.save = async () => {
    throw new Error(login.password)
  }
  session.remember(login)
  accept()
  await session.close()
  assert.equal(storage.remembered, false)
  assert.match(messages.at(-1)!, /Could not save/)
  assert.ok(!messages.join('').includes(login.password))
})
