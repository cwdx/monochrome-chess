import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { introRate } from './intro-audio.ts'
import { exportPGN } from './library.ts'
import { effect, NativeStorage, options, readGame, wave } from './native.ts'
import { promptFicsLogin } from './native-login.ts'

test('native login takes no credentials in arguments or saved preferences', () => {
  const member = options(['--login', '--control', '3+2'])
  assert.equal(member.prefs.mode, 'fics')
  assert.equal(member.login, true)
  assert.equal(options(['--fics']).login, false)
  assert.ok(!('login' in member.prefs))
  for (const args of [
    ['--login', 'example-only'],
    ['--login=example-only'],
    ['--password', 'example-only'],
    ['--password=example-only'],
    ['--login', '--local'],
    ['--login', '--import', 'game.pgn'],
  ]) {
    assert.throws(() => options(args), (error: Error) => !error.message.includes('example-only'))
  }
})

function terminal() {
  class Input extends PassThrough {
    isTTY = true
    isRaw = false
    setRawMode(on: boolean) {
      this.isRaw = on
    }
  }
  const input = new Input()
  const output = Object.assign(new PassThrough(), { isTTY: true })
  let screen = ''
  output.on('data', (chunk) => (screen += chunk))
  return { input, output, screen: () => screen }
}

test('terminal masks password editing and restores the keyboard before returning', async () => {
  const { input, output, screen } = terminal()
  const pending = promptFicsLogin(input, output)
  assert.equal(input.isRaw, true)
  input.write('Bishop\r')
  input.write('discard\x15example-only?\x7f!\r')
  assert.deepEqual(await pending, { handle: 'Bishop', password: 'example-only!' })
  assert.match(screen(), /Handle: Bishop\r\nPassword: \*+/)
  assert.doesNotMatch(screen(), /discard|example-only/)
  assert.equal(input.isRaw, false)
  assert.equal(input.listenerCount('data'), 0)
})

test('terminal sign-in refuses redirected input and clears cancelled passwords', async () => {
  const { input, output, screen } = terminal()
  input.isTTY = false
  await assert.rejects(promptFicsLogin(input, output), /interactive terminal/)
  assert.equal(screen(), '')
  input.isTTY = true
  for (const key of ['\x1b', '\x03', '\x04']) {
    const pending = promptFicsLogin(input, output)
    input.write('Bishop\rfixture' + key)
    assert.equal(await pending, undefined)
    assert.equal(input.isRaw, false)
    assert.equal(input.listenerCount('data'), 0)
    assert.doesNotMatch(screen(), /fixture/)
  }
})

test('native controls can mute individual cues or the entire mix before launch', () => {
  const {prefs, settings} = options(['--2d','--desk','--no-intro','--no-motion','--no-commentary',
    '--fics','--control','2+1','--speech','--quiet'])
  assert.deepEqual(settings, {sounds:false, speech:false})
  assert.equal(prefs.intro || prefs.music || prefs.motion || prefs.commentary || prefs.ticks, false)
  assert.equal(prefs.mode, 'fics')
  assert.equal(prefs.control, '2+1')
  assert.equal(prefs.flat && prefs.desk, true)
  assert.equal(options(['--no-music']).settings.sounds, true)
  assert.equal(options(['--no-sound']).prefs.music, true)
  assert.throws(() => options(['--control','3+7']))
  assert.throws(() => options(['--import']))
})

test('native settings, archive and legal PGN survive a restart without replacing an export', t => {
  const folder = mkdtempSync(join(tmpdir(),'chessduel64-test-'))
  t.after(() => rmSync(folder, {recursive:true,force:true}))
  const store = new NativeStorage(folder)
  const {prefs, settings} = store.load(['--quiet','--2d','--desk','--control','5+0','--no-intro'])
  store.save(prefs, settings)
  const path = join(folder,'source.pgn')
  writeFileSync(path, '[White "The King"]\n\n1. e4 e5 2. Nf3 *')
  const imported = readGame(path)
  store.write('games.json', JSON.stringify([imported]))
  const restored = new NativeStorage(folder).load([])
  assert.deepEqual(restored, {prefs, settings, entries:[imported], source:undefined, destination:undefined, login:false, text:false, watch:false, eve:undefined, remember:false, guest:false})
  const dest = store.export(exportPGN(imported))
  assert.deepEqual(readGame(dest).board, imported.board)
  assert.throws(() => store.export('wrong',dest))
  assert.match(readFileSync(dest, 'utf8'), /Nf3/)
  writeFileSync(path, '1. e4 Ke6 *')
  assert.throws(() => readGame(path))
  store.write('settings.json','broken')
  assert.equal(store.load([]).prefs.control, '3+2')
})

test('all native cues generate bounded mono PCM without invoking a sound device', () => {
  for (const name of ['move','capture','castle','check','mate','promotion','match','result','tick','mic']) {
    const samples = effect(name)!
    assert.ok(samples.some(x => x > 0.01))
    assert.ok(samples.every(x => Math.abs(x) <= 1))
    const wav = wave(samples)
    assert.equal(wav.subarray(0,4).toString(), 'RIFF')
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt32LE(24), introRate)
    assert.equal(wav.readUInt32LE(40), 2 * samples.length)
  }
})

test('the terminal remember switch is opt-in, reversible and stays masked', async () => {
  const {input,output,screen}=terminal()
  const choice={remember:false}
  const pending=promptFicsLogin(input,output,choice)
  input.write('Bishop\rkeep\x12\x12\x12me\r')
  assert.deepEqual(await pending,{handle:'Bishop',password:'keepme'})
  assert.equal(choice.remember,true)
  assert.doesNotMatch(screen(),/keep/)
  assert.match(screen(),/Remember on this device/)
})
