import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Chess} from 'chessops/chess'
import {parseSquare} from 'chessops/util'
import {createTestApp} from 'tui'
import {Game,moves,computer} from './game.ts'
import {options} from './app.ts'
test('legal opening, undo, illegal move',()=>{const g=new Game();assert.equal(moves(g.pos).length,20);assert.equal(g.play({from:12,to:28}),true);assert.equal(g.play({from:52,to:20}),false);assert.equal(g.pos.turn,'black');g.undo();assert.equal(g.pos.turn,'white')})
test('CPU returns legal move',()=>{const p=Chess.default();assert.ok(p.isLegal(computer(p,2)!))})
test('terminal key controls and render',()=>{const g=new Game();g.mode='2P';const a=createTestApp({...options(g),columns:90,rows:30});a.press('enter');a.press('up');a.press('up');a.press('enter');assert.equal(g.pos.board.get(parseSquare('e4'))?.role,'pawn');assert.ok(a.screen().join(' ').includes('MONOCHROME'))})

