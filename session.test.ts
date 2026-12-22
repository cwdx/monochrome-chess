import assert from 'node:assert/strict'
import test from 'node:test'
import { alternatives, exportPGN, finishLink, importPGN, notesFor, parseLink, readEntries } from './library.ts'
import { Table } from './table.ts'

test('saving notes and variations keeps the main line, nested branches and player data', () => {
  const table = new Table()
  const original = importPGN(
    '[White "Marian"]\n[WhiteElo "1520"]\n\n1. e4 {Alpha} (1. d4 d5 (1... Nf6)) e5 2. Nf3 {Beta} Nc6 *'
  )!
  const game = table.import(original)!
  table.annotation(game, 2, 'Gamma')
  assert.ok(table.variation(game, 2, ['Bc4', 'Nf6']))
  assert.ok(!table.variation(game, 2, ['Qh8']))
  const saved = readEntries(JSON.parse(JSON.stringify(table.entries)))
  assert.equal(saved.length, 1)
  const text = exportPGN(saved[0])
  assert.match(text, /d5 \(\s*1\.\.\. Nf6\s*\)/)
  const item = importPGN(text)!
  assert.deepEqual(notesFor(item), { 1: 'Alpha', 2: 'Gamma', 3: 'Beta' })
  assert.deepEqual(alternatives(item, 2), [['Bc4', 'Nf6']])
  assert.equal(item.whiteElo, '1520')
  assert.deepEqual(item.board, original.board)
  assert.equal(importPGN('1. e4 (1. e5) e5 *'), undefined)
})

test('autosave and mate sound fire once, shared finishes omit private data', () => {
  const table = new Table()
  const events: string[] = []
  table.post = (a) => events.push(a.type === 'sound' ? a.name : a.type)
  const game = table.import(importPGN('[White "Marian"]\n\n1. f3 {private} e5 2. g4 *'))!
  events.length = 0
  table.follow(game)
  assert.ok(game.play({ from: 59, to: 31 }))
  table.follow(game)
  table.follow(game)
  assert.deepEqual(events, ['mate', 'save-library'])
  const hash = finishLink(game)!
  assert.doesNotMatch(decodeURIComponent(hash), /Marian|private/)
  const parsed = parseLink(hash)
  assert.ok(parsed?.kind === 'finish' && parsed.game.pos.isCheckmate())
  assert.equal(parseLink(hash + '&challenge=Baron,3+2'), undefined)
})
