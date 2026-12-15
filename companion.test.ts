import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen'
import { makeUci } from 'chessops/util'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import { Desk } from './companion/desk.ts'
import { resolveMove, seekTime } from './companion/commands.ts'
import { opening, Study } from './companion/study.ts'
import { validateSpec } from '@json-render/core'
import { specification } from './companion/panel.ts'
import coach from './agent/channels/chess.ts'
import inspect from './agent/tools/study_position.ts'

function fixture(g: Game = new Game()) {
  if (!(g instanceof FicsGame)) g.mode = '2P'
  const events: Record<string,unknown>[] = []
  const desk: Desk = new Desk({
    game: () => g, sync: () => desk.changed(), draw() {},
    command: key => events.push({key}), mode: (mode, time) => events.push({mode,time}),
    post: e => events.push(e),
  })
  desk.toggle()
  return {g,desk,events}
}
function setup(g: Game, fen: string) {
  g.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap()
}

test('spoken coordinates, algebraic moves and common Parakeet transcriptions', () => {
  const {g,desk} = fixture()
  for (const phrase of ['E four', 'e2e4', 'E2 to E4', 'Echo four.', 'pawn to E4']) {
    assert.equal(resolveMove(g,phrase)?.[0].label, 'e4',phrase)
  }
  for (const phrase of ['night to F three', 'Knight 2 F3.', 'Light to F3', 'G1F3', 'Nf3']) {
    assert.equal(resolveMove(g,phrase)?.[0].label, 'Nf3',phrase)
  }
  for (const phrase of ['B1 C3','b one to c three','Nc3']) assert.equal(resolveMove(g,phrase)?.[0].label,'Nc3',phrase)
  assert.deepEqual(resolveMove(g,'e5'),[])
  assert.equal(resolveMove(g,'Should I play e4?'),undefined)
  for (const san of ['e4','e5','Nf3','Nc6','Bb5','a6','Ba4','Nf6','castle king side']) desk.submit(san)
  assert.equal(g.history.at(-1)?.san,'O-O')
  assert.equal(opening(g)?.[1],'Ruy Lopez')
  assert.equal(seekTime('find me a two plus one'), '2+1')
  assert.equal(seekTime('3+2'), '3+2')
  assert.equal(seekTime('10+15'), undefined)
})

test('ambiguous knight requests and promotion wait for an explicit choice', () => {
  const {desk,g} = fixture()
  setup(g,'4k3/8/8/8/8/8/8/1N2KN2 w - - 0 1')
  desk.changed()
  desk.submit('knight to d2')
  assert.equal(g.history.length, 0)
  desk.action('choice:1')
  assert.equal(g.history[0].san,'Nfd2')
  g.reset()
  setup(g,'4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
  desk.changed()
  desk.submit('a8')
  assert.equal(g.history.length,0)
  desk.submit('knight')
  assert.equal(g.history[0].san,'a8=N')
})

test('review, alternatives, lesson and all puzzles use isolated boards', () => {
  const {desk,g} = fixture()
  desk.submit('e4')
  desk.submit('c5')
  const original = makeFen(g.pos.toSetup())
  desk.submit('review')
  desk.submit('previous')
  assert.deepEqual(desk.board.history.map(m=>m.san),['e4'])
  desk.action('alternative')
  assert.equal(desk.study?.kind, 'Variation')
  desk.submit('lesson')
  for (let i=0; i<10; ++i) desk.action('next')
  assert.equal(desk.board.history.at(-1)?.san,'Nxd4')
  for (const san of ['Qh4','Qxf7','Nd5']) {
    desk.submit('puzzle')
    desk.submit(san)
    assert.equal(desk.board.pos.isCheckmate(),true)
  }
  desk.submit('back')
  assert.equal(desk.board,g)
  assert.equal(makeFen(g.pos.toSetup()),original)
  assert.equal(new Study('Review',g).scores.length,3)
})

test('WebMCP requires a fresh FEN and a unique local move', async () => {
  const {desk,g} = fixture()
  const position = INITIAL_FEN
  assert.ok('error' in await desk.tool('chess_move',{move:'d5',position}))
  await desk.tool('chess_move',{move:'e4',position})
  assert.ok('error' in await desk.tool('chess_move',{move:'e5',position}))
  assert.deepEqual(g.history.map(m=>m.san),['e4'])
  assert.ok('legal' in await desk.tool('chess_position',{}))
  await desk.tool('chess_study',{topic:'review'})
  assert.ok('error' in await desk.tool('chess_move',{move:'e5',position:makeFen(g.pos.toSetup())}))
})

test('live play blocks assistant tools, still accepts direct moves and conditional premoves', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected call') })
  const game = new FicsGame()
  game.phase = 'playing'
  game.side = 'white'
  const sent: string[] = []
  game.send = text => sent.push(text)
  const {desk} = fixture(game)
  for (const name of ['chess_move','chess_view','chess_ask','chess_position','chess_study'])
    assert.ok('error' in await desk.tool(name,{question:'hint',move:'e4',position:INITIAL_FEN}))
  for (const q of ['hint','puzzle','which move wins?','review']) desk.submit(q)
  assert.equal(fetch.mock.callCount(),0)
  assert.equal(desk.study, undefined)
  desk.submit('e4')
  assert.deepEqual(sent,['e2e4'])
  assert.equal(game.history.length,0)

  const second = new FicsGame()
  setup(second,'1r5k/P7/8/5p2/8/8/4P3/7K b - - 0 1')
  second.phase = 'playing'
  second.side = 'white'
  const live = fixture(second)
  live.desk.submit('a7 takes b8 promote to rook')
  assert.equal(second.premove && makeUci(second.premove),'a7b8r')
})

test('Eve offers a legal move without playing it, and invalidates it when the board changes', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({reply:'Try e4.',panel:'move',san:'e4'}))
  const {desk,g} = fixture()
  assert.deepEqual(await desk.tool('chess_ask',{question:'What should I play?'}),{answer:'Try e4.'})
  assert.equal(g.history.length,0)
  desk.submit('d4')
  desk.action('choice:0')
  assert.deepEqual(g.history.map(m=>m.san),['d4'])
})

test('TUI adapter evaluates json-render nodes and maps buttons in portrait and landscape', () => {
  const {desk} = fixture()
  const spec = specification({title:'Test',body:'Test',actions:[['Hint','hint']]})
  assert.equal(validateSpec(spec).valid,true)
  for (const visible of [418,640]) {
    const panel = desk.draw(visible)
    assert.equal(panel.hit((640-visible)/2+22,103),'hint')
    assert.ok(panel.bits.every(bit=>bit===0 || bit===1))
  }
})

test('Eve channel rejects untrusted calls and validates FEN before starting a session', async () => {
  const route = coach.routes[0]
  assert.ok('handler' in route)
  const handler = route.handler as unknown as (request: Request, ctx: object) => Promise<Response>
  const post = (fen:string, site='same-origin') => handler(new Request('https://example.org/eve/v1/chess/ask',{
    method:'POST', headers:{'content-type':'application/json','sec-fetch-site':site,'x-rook-crown':'1'},
    body: JSON.stringify({thread:crypto.randomUUID(),question:'What opening?',mode:'2P',record:[],fen}),
  }), {from:()=>({send:async()=>({result:async()=>({data:{reply:'Ready',panel:'none',san:''}})})})})
  assert.equal((await post(INITIAL_FEN,'cross-site')).status,403)
  assert.equal((await post('bad')).status,400)
  assert.equal((await post(INITIAL_FEN)).status,200)
  const execute = inspect.execute as unknown as (args:{fen:string;line:string[]})=>{legal:string[]}
  assert.ok(execute({fen:INITIAL_FEN,line:['e4']}).legal.includes('c5'))
})

test('bitmap speech typography normalizes nonbreaking hyphens and spaces without duplicate Eve titles', () => {
  const {desk} = fixture()
  const render = (title: string, body: string) => {
    const panel = desk.panel
    panel.paint(specification({ title, body, actions: [] }), desk.state, 640)
    return panel.bits.slice()
  }
  assert.deepEqual(render('Eve','Well‑known line'), render('Eve','Well-known line'))
  assert.notDeepEqual(render('Eve','e4'), render('Eve Eve','e4'))
})
