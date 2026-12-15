import assert from 'node:assert/strict'
import test from 'node:test'
import { timeseal } from './fics-browser.ts'
import { defaults, preferenceCookie, readPreferences } from './preferences.ts'

test('Timeseal frame uses the agreed binary terminator and fixed-time wire bytes', () => {
  assert.equal(Buffer.from(timeseal('guest', 123456789)).toString('hex'), 'cc7cbb76a7ccb279a5a57f81d8bac27871a7607f61717c79800a')
})

test('play preferences survive a cookie round-trip and unknown controls fall back to 3+2', () => {
  const prefs = { ...defaults, mode: 'fics', control: '2+1', desk: true, flat: true, depth: 3, battle: false } as const
  assert.deepEqual(readPreferences(preferenceCookie(prefs)), prefs)
  assert.equal(readPreferences(preferenceCookie({ ...defaults, control: 'bad' as '3+2' })).control, '3+2')
  assert.deepEqual(readPreferences('rook-crown=%FF'), defaults)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"desk":"false"}')).desk, false)
  assert.equal(readPreferences('rook-crown=' + encodeURIComponent('{"flat":true}')).desk, false)
})
