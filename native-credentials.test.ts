import assert from 'node:assert/strict'
import test from 'node:test'
import { CredentialError, credentialStore } from './native-credentials.ts'

const fixture = { handle: 'KnightErrant', password: ' sample " $() \\ -w ; ?\' ' }
const value = JSON.stringify(fixture)
const success = { code: 0, stdout: '', diagnostic: false }
const failed = (error: unknown) =>
  error instanceof CredentialError && error.code === 'failed' && !String(error.stack).includes('sample') && !error.cause

for (const platform of ['linux', 'darwin'] as const) {
  test(platform + ' keeps the entire FICS login off argv, using one scoped keyring item', async () => {
    const calls: { file: string; args: string[]; input?: string }[] = []
    const store = credentialStore(platform, async (file, args, input) => {
      calls.push({ file, args, input })
      return { ...success, stdout: calls.length === 2 ? value + '\n' : '' }
    })
    await store.save(fixture)
    assert.deepEqual(await store.read(), fixture)
    await store.forget()
    assert.equal(calls.length, 3)
    const [save, read, forget] = calls
    for (const call of calls) {
      assert.equal(call.file, platform === 'linux' ? '/usr/bin/secret-tool' : '/usr/bin/security')
      assert.doesNotMatch(call.args.join(' '), /sample|KnightErrant/)
    }
    assert.equal(read.input, undefined)
    assert.equal(forget.input, undefined)
    if (platform === 'linux') {
      assert.equal(save.input, value)
      assert.equal(save.args[0], 'store')
      assert.deepEqual(read.args, ['lookup', ...save.args.slice(2)])
      assert.deepEqual(forget.args, ['clear', ...save.args.slice(2)])
    } else {
      assert.deepEqual(save.args, ['-i'])
      assert.match(
        save.input!,
        /^add-generic-password -U -T "" -s ChessDuel64\.FICS -a www\.freechess\.org -X [a-f0-9]+\n$/
      )
      assert.equal(Buffer.from(save.input!.split(' -X ')[1].trim(), 'hex').toString(), value)
      assert.deepEqual(read.args, ['find-generic-password', ...forget.args.slice(1), '-w'])
      assert.equal(forget.args[0], 'delete-generic-password')
    }
  })

  test(platform + ' distinguishes a missing item from a failed operation, without leaking diagnostics', async () => {
    const missing = { ...success, code: platform === 'darwin' ? 44 : 1 }
    const store = credentialStore(platform, async () => missing)
    assert.equal(await store.read(), undefined)
    await store.forget()
    await assert.rejects(store.save(fixture), failed)
    const rejected = credentialStore(platform, async () => ({ code: 1, diagnostic: true, stdout: value }))
    await assert.rejects(rejected.read(), failed)
    await assert.rejects(rejected.save(fixture), failed)
    await assert.rejects(rejected.forget(), failed)
    const broken = credentialStore(platform, async () => {
      throw new Error(value)
    })
    await assert.rejects(broken.save(fixture), failed)
    const absent = credentialStore(platform, async () => ({ ...success, code: 'ENOENT' }))
    await assert.rejects(absent.read(), { code: 'unavailable' })
  })
}

test('forget does not report success when a locked item survived a Linux clear', async () => {
  const store = credentialStore('linux', async (_, args) =>
    args[0] === 'clear' ? { ...success, code: 1 } : { ...success, stdout: value }
  )
  await assert.rejects(store.forget(), failed)
})

test('invalid logins and unsupported systems cannot trigger storage or expose the input', async () => {
  let requests = 0
  const run = async () => {
    requests++
    return success
  }
  const unsupported = credentialStore('win32', run)
  await assert.rejects(unsupported.save(fixture), { code: 'unavailable' })
  const invalid = { ...fixture, password: 'sample\nsecond command' }
  await assert.rejects(credentialStore('darwin', run).save(invalid), failed)
  assert.equal(requests, 0)
  for (const stdout of [value.slice(0, -4), 'sample', JSON.stringify(invalid), '{}', 'null']) {
    await assert.rejects(credentialStore('linux', async () => ({ ...success, stdout })).read(), failed)
  }
})
