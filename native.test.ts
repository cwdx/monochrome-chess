import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { introRate } from './intro-audio.ts'
import { exportPGN } from './library.ts'
import { effect, NativeStorage, options, readGame, wave } from './native.ts'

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
  assert.deepEqual(restored, {prefs, settings, entries:[imported], source:undefined, destination:undefined})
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
