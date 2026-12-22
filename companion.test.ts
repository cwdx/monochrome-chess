import assert from 'node:assert/strict'
import test from 'node:test'
import { Chess } from 'chessops/chess'
import { INITIAL_FEN, makeFen, parseFen } from 'chessops/fen'
import { makeUci } from 'chessops/util'
import { Game } from './game.ts'
import { FicsGame } from './fics-game.ts'
import { Desk } from './companion/desk.ts'
import { resolveMove, seekTime } from './companion/commands.ts'
import { mateInOne, opening, puzzles, Study } from './companion/study.ts'
import { validateSpec } from '@json-render/core'
import { editorLine } from './companion/editor.ts'
import { editorBounds } from './layout.ts'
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
    assert.equal(panel.hit(22,103),'hint')
    assert.ok(panel.bits.every(bit=>bit===0 || bit===1))
  }
})

test('Eve channel rejects untrusted calls and validates FEN before starting a session', async () => {
  const route = coach.routes[0]
  assert.ok('handler' in route)
  const handler = route.handler as unknown as (request: Request, ctx: object) => Promise<Response>
  const post = (fen:string, site='same-origin') => handler(new Request('https://example.org/eve/v1/chess/ask',{
    method:'POST', headers:{'content-type':'application/json','sec-fetch-site':site,'x-chessduel':'1'},
    body: JSON.stringify({thread:crypto.randomUUID(),question:'What opening?',mode:'2P',record:[],fen}),
  }), {from:()=>({send:async()=>({result:async()=>({data:{reply:'Ready',panel:'none',san:''}})})})})
  assert.equal((await post(INITIAL_FEN,'cross-site')).status,403)
  assert.equal((await post('bad')).status,400)
  assert.equal((await post(INITIAL_FEN)).status,200)
  const execute = inspect.execute as unknown as (args:{fen:string;line:string[]})=>{legal:string[]}
  assert.ok(execute({fen:INITIAL_FEN,line:['e4']}).legal.includes('c5'))
})

test('bitmap speech typography normalizes nonbreaking hyphens and spaces without duplicate The Vizier titles', () => {
  const {desk} = fixture()
  const render = (title: string, body: string) => {
    const panel = desk.panel
    panel.paint(specification({ title, body, actions: [] }), desk.state, 0)
    return panel.bits.slice()
  }
  assert.deepEqual(render('The Vizier','Well‑known line'), render('The Vizier','Well-known line'))
  assert.notDeepEqual(render('The Vizier','e4'), render('The Vizier The Vizier','e4'))
})

test('Eve streams allowlisted tool facts and keeps exploratory lines out of spoiler-free hints', async () => {
  const route = coach.routes[0]
  assert.ok('handler' in route)
  const handler = route.handler as unknown as (request: Request, ctx: object) => Promise<Response>
  const send = async () => ({
    async *stream() {
      yield {type:'model.started'}
      yield {type:'content.delta',data:{delta:'private'}}
      yield {type:'call.requested',data:{callId:'a',capability:{kind:'tool',name:'study_position'},input:{fen:INITIAL_FEN,line:['e4','c5']}}}
      yield {type:'call.started',data:{callId:'a'}}
      yield {type:'call.settled',data:{callId:'a',outcome:'completed',output:{legal:['Nf3','d4'],private:'private'}}}
      yield {type:'call.requested',data:{callId:'b',capability:{kind:'tool',name:'private'},input:'private'}}
      yield {type:'call.settled',data:{callId:'b',outcome:'failed'}}
    },
    result:async()=>({data:{reply:'Try this.',panel:'none',san:'',line:[]}}),
  })
  const response = await handler(new Request('https://example.org/eve/v1/chess/ask',{
    method:'POST', headers:{'content-type':'application/json',accept:'application/x-ndjson','x-chessduel':'1'},
    body: JSON.stringify({thread:crypto.randomUUID(),question:'What line?',mode:'2P',record:[],fen:INITIAL_FEN}),
  }), {from:()=>({send})})
  assert.match(response.headers.get('content-type')!, /ndjson/)
  const events = (await response.text()).trim().split('\n').map(s=>JSON.parse(s))
  assert.deepEqual(events, [{stage:'accepted'}, {stage:'thinking'}, {stage:'study'}, {stage:'checked',legal:2},
    {result:{reply:'Try this.',panel:'none',san:'',line:[]}}])
})

test('chunked NDJSON renders a clickable variation without moving the game and drops illegal lines', async t => {
  let line = ['e4','c5','Nf3']
  t.mock.method(globalThis,'fetch',async()=>new Response(new ReadableStream({
    start(c) {
      const bytes = new TextEncoder().encode('{"stage":"study"}\n{"stage":"checked","legal":27}\n' +
        JSON.stringify({result:{reply:'Try this…',panel:'move',san:'e4',line}}) + '\n')
      for (let i=0; i<bytes.length; i+=3) c.enqueue(bytes.slice(i,i+3))
      c.close()
    },
  }),{headers:{'content-type':'application/x-ndjson'}}))
  const {desk,g} = fixture()
  assert.deepEqual(await desk.askFromTool('Show me a line'), {answer:'Try this…'})
  const panel = desk.draw(418)
  const ply = panel.hits.find(h=>h.id === 'ply:2')!
  desk.click(ply.x+1, ply.y+1)
  assert.deepEqual(desk.board.history.map(e=>e.san),['e4','c5'])
  assert.equal(g.history.length,0)
  desk.action('home')
  line = ['e4','e6','e3']
  await desk.askFromTool('Another')
  assert.ok(!desk.draw(640).hits.some(h=>h.id.startsWith('ply:')))
  assert.equal(g.history.length,0)
})

test('the dark editor blinks only while focused, preserves long selection offsets and has contiguous targets', () => {
  const {desk} = fixture()
  const panel = desk.draw(418)
  const state = desk.state
  const caret = (x:number) => editorLine(state.draft, state.end, editorBounds(panel).width).caretAt(x)
  const spec = specification({title:'The Vizier',body:'Hello',actions:[['A','a'],['B','b'],['C','c']]})
  Object.assign(state,{draft:'Nf3',focused:true,start:1,end:1,blinkAt:0})
  panel.paint(spec,state,0)
  const on = panel.bits.slice()
  assert.ok(on.slice(418*22,418*93).reduce((s,b)=>s+b,0)<418*71/4)
  assert.equal(caret(24),0)
  assert.equal(caret(34),1)
  for (let x=0;x<418;x++) {
    assert.ok(panel.hit(x,108))
    assert.ok(panel.hit(x,139))
  }
  panel.paint(spec,state,550)
  assert.notDeepEqual(on,panel.bits)
  Object.assign(state,{draft:'a'.repeat(400),start:400,end:400})
  panel.paint(spec,state,0)
  assert.equal(caret(editorBounds(panel).width-1),400)
  assert.ok(caret(24)>300)
  state.focused = false
  panel.paint(spec,state,0)
  const blurred = panel.bits.slice()
  panel.paint(spec,state,550)
  assert.deepEqual(blurred,panel.bits)
})

test('model downloads only start through the setup controls and Escape restores the prior actions', () => {
  const {desk,events} = fixture()
  desk.action('cpu-model')
  desk.voiceSetup(true)
  assert.ok(desk.draw(418).hits.some(h=>h.id==='gpu-model'))
  desk.key('escape')
  assert.equal(events.at(-1)?.type,'stop-mic')
  assert.equal(desk.draw(418).hit(24,108),'hint')
  assert.ok(!events.some(e=>e.type==='download'))
  desk.voiceSetup(false)
  desk.action('cpu-model')
  assert.deepEqual(events.at(-1),{type:'download',cpu:true})
})

test('The Vizier presses cancel on drag out and examples only fill the editor', () => {
  const {desk,events,g} = fixture()
  const panel = desk.draw(320,480)
  const sound = panel.hits.find(h => h.id === 'sound')!
  desk.pointer(sound.x+10, sound.y+10, 'press')
  assert.equal(desk.state.pressed,'sound')
  desk.pointer(-1, sound.y+10, 'move')
  desk.pointer(-1, sound.y+10, 'release')
  assert.equal(desk.state.sounds,true)
  assert.equal(desk.pressing,undefined)
  desk.pointer(sound.x+10, sound.y+10, 'press')
  desk.pointer(sound.x+10, sound.y+10, 'release')
  assert.equal(desk.state.sounds,false)
  const sample = panel.hits.find(h=>h.id === 'example:Flip board')!
  desk.click(sample.x+5,sample.y+5)
  assert.deepEqual(events.at(-1),{type:'compose',text:'Flip board'})
  assert.equal(g.flip,false)
  desk.click(12,10)
  assert.equal(desk.open,false)
})

test('review uses local mate evidence and supports transient, pinned and playable branches', () => {
  const {g,desk} = fixture()
  const played: Game[] = []
  desk.port.playFromHere = game => played.push(game)
  for (const move of ['f3','e5','g4','Qh4#']) desk.submit(move)
  desk.reviewAt(3)
  const study = desk.study!
  assert.match(study.caption,/Black has mate in one. Qh4#/)
  assert.equal(study.scores[3],-1000)
  assert.deepEqual(desk.arrows,[{from:31,to:4}])
  desk.action('why')
  const button = desk.draw(418).hits.find(h => h.id === 'ply:1')!
  desk.pointer(button.x+5,button.y+10,'press')
  assert.ok(desk.board.pos.isCheckmate())
  desk.pointer(-1,button.y+10,'release')
  assert.equal(desk.study,study)
  assert.ok(!desk.board.pos.isCheckmate())
  desk.key('preview')
  assert.ok(desk.board.pos.isCheckmate())
  desk.key('release')
  assert.equal(desk.study,study)
  desk.click(button.x+5,button.y+10)
  assert.ok(desk.board.pos.isCheckmate())
  desk.key('escape')
  assert.equal(desk.study,study)
  for (const move of ['try 2.e4','Qh4+','g3']) desk.submit(move)
  assert.deepEqual(desk.board.history.map(m=>m.san),['f3','e5','e4','Qh4+','g3'])
  desk.key('escape')
  assert.equal(desk.study,study)
  assert.equal(study.index,3)
  desk.action('play-from-here')
  assert.equal(desk.study,undefined)
  assert.notEqual(played[0],study.game)
  assert.equal(makeFen(played[0].pos.toSetup()),makeFen(study.game.pos.toSetup()))
  played[0].undo()
  played[0].play(resolveMove(played[0],'e4')![0].move)
  assert.notEqual(makeFen(played[0].pos.toSetup()),makeFen(study.game.pos.toSetup()))
  assert.equal(g.history[2].pos.turn,'white')
  assert.deepEqual(g.history.map(m=>m.san),['f3','e5','g4','Qh4#'])
})

test('The Vizier receives the review position and discards a late answer after navigation', async t => {
  const {desk} = fixture()
  desk.state.commentary = false
  desk.submit('e4')
  desk.submit('c5')
  desk.reviewAt(1)
  const replies: ((response:Response)=>void)[] = []
  const calls: {record:string[];fen:string;commentary:boolean}[] = []
  t.mock.method(globalThis,'fetch',(_:string, options: RequestInit) => {
    calls.push(JSON.parse(String(options.body)))
    return new Promise(resolve => replies.push(resolve))
  })
  const answer = () => Response.json({reply:'Try this.',panel:'none',san:'',line:['e5','Nf3']})
  const first = desk.askFromTool('Which reply?')
  assert.deepEqual(calls[0].record,['e4'])
  assert.equal(calls[0].commentary,false)
  assert.equal(calls[0].fen,makeFen(desk.board.pos.toSetup()))
  replies[0](answer())
  assert.deepEqual(await first,{answer:'Try this.'})
  desk.action('ply:2')
  assert.deepEqual(desk.board.history.map(m=>m.san),['e4','e5','Nf3'])
  desk.key('escape')
  const late = desk.askFromTool('And another?')
  desk.action('prev')
  replies[1](answer())
  assert.ok('error' in await late)
  assert.equal(desk.study!.index,0)
  assert.ok(!desk.draw(418).hits.some(h=>h.id.startsWith('ply:')))
})

test('all daily puzzles have mate, shared puzzles conceal the final ply and replay leaves the study intact', () => {
  const {desk,g,events} = fixture()
  for (let i=0; i<puzzles.length; i++) {
    const puzzle = new Study('Puzzle',g,i)
    if (puzzle.mateInTwo) assert.ok(!mateInOne(puzzle.game.pos))
    else assert.ok(mateInOne(puzzle.game.pos))
    assert.equal(puzzle.mate,undefined)
  }
  assert.equal(desk.openPuzzle(g),false)
  for (const move of ['f3','e5','g4','Qh4#']) desk.submit(move)
  assert.equal(desk.openPuzzle(g),true)
  assert.equal(desk.board.history.length,3)
  assert.deepEqual(desk.arrows,[])
  desk.puzzleSquare(59)
  desk.puzzleSquare(31)
  assert.ok(desk.study?.solved)
  desk.action('replay')
  assert.deepEqual(events.at(-1),{key:'replay'})
  assert.equal(desk.study?.record.history.length,4)
  assert.notEqual(desk.board,g)
})

test('history restores an unsent draft, Tab cycles commands and seek aliases stay local', () => {
  const {desk,events} = fixture()
  desk.submit('Vizier, flip board')
  assert.deepEqual(events.at(-1),{key:'f'})
  desk.state.draft = 'seek'
  desk.key('up')
  assert.equal(desk.state.draft,'Vizier, flip board')
  desk.key('down')
  assert.equal(desk.state.draft,'seek')
  desk.key('tab')
  assert.equal(desk.state.draft,'seek 2+1')
  desk.key('tab')
  assert.equal(desk.state.draft,'seek 3+0')
  desk.submit('seek 3 2')
  assert.deepEqual(events.at(-1),{mode:'fics',time:'3+2'})
  desk.submit('play The Vizier')
  assert.deepEqual(events.at(-1),{key:'player'})
  desk.submit('open games')
  assert.deepEqual(events.at(-1),{key:'offers'})
})

test('no coaching while observing, and no moves on behalf of a white computer', async t => {
  const fetch = t.mock.method(globalThis,'fetch',()=>{ throw new Error('Unexpected request') })
  const observing = new FicsGame()
  observing.phase = 'watching'
  const {desk} = fixture(observing)
  desk.reviewAt(0)
  desk.daily()
  desk.submit('Is this good?')
  assert.equal(desk.study,undefined)
  assert.ok('error' in await desk.tool('chess_ask',{question:'Why?'}))
  assert.equal(fetch.mock.callCount(),0)
  const local = fixture()
  local.g.mode = 'CPU'
  local.g.cpuSide = 'white'
  local.desk.submit('e4')
  assert.ok('error' in await local.desk.tool('chess_move',{move:'e4',position:INITIAL_FEN}))
  assert.equal(local.g.history.length,0)
})

test("Scholar's mate shows the bishop protecting f7 and allows a different third move", () => {
  const {g,desk} = fixture()
  for (const move of ['e4','e5','Bc4','Nc6','Qh5','Nf6','Qxf7#']) desk.submit(move)
  desk.reviewAt(6)
  assert.deepEqual(desk.arrows,[{from:39,to:53},{from:26,to:53}])
  assert.match(desk.study!.mate!.reason,/bishop on c4 guards f7/)
  desk.submit('try 3...g6')
  assert.equal(desk.board.history.at(-1)?.san,'g6')
  assert.equal(g.history.at(-1)?.san,'Qxf7#')
})

test('The Vizier offers a control for a free-form request without running it', async t => {
  let snapshot:any
  t.mock.method(globalThis,'fetch',async (_:string, options:RequestInit)=>{
    snapshot=JSON.parse(String(options.body))
    return Response.json({reply:'Quiet mode turns them off together.',panel:'preferences',san:'',line:[]})
  })
  const {desk,events}=fixture()
  // A question mentioning a command is a question, not permission to run it.
  const question='Can we lose the bleeping and the puns in one go?'
  desk.submit(question)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(snapshot.question,question)
  assert.equal(snapshot.startFen,INITIAL_FEN)
  assert.equal(events.some(e=>e.key),false)
  const hit=desk.draw(640).hits.find(h=>h.id==='offer:preferences')!
  desk.click(hit.x+1,hit.y+1)
  assert.deepEqual(events.at(-1),{key:'prefs'})
  desk.action('offer:resign')
  assert.deepEqual(events.at(-1),{key:'prefs'})
})

test('an Eve review of a finished game forks at the earlier decision and leaves the record intact',async t=>{
  let snapshot:any
  t.mock.method(globalThis,'fetch',async (_:string,options:RequestInit)=>{
    snapshot=JSON.parse(String(options.body))
    return Response.json({reply:'Try blocking the diagonal.',panel:'review',index:5,san:'',line:['d5']})
  })
  const {desk,g}=fixture()
  for(const move of ['e4','e5','Bc4','Nc6','Qh5','Nf6','Qxf7#'])desk.submit(move)
  const end=makeFen(g.pos.toSetup())
  await desk.askFromTool('Rewind me to where I messed up.')
  assert.equal(snapshot.result,'White wins')
  assert.equal(snapshot.record.length,7)
  const hit=desk.draw(640).hits.find(h=>h.id==='ply:1')!
  desk.click(hit.x+1,hit.y+1)
  assert.deepEqual(desk.board.history.slice(-2).map(m=>m.san),['Qh5','d5'])
  assert.equal(makeFen(g.pos.toSetup()),end)
  desk.key('escape')
  desk.action('review:5')
  assert.equal(desk.board.history.at(-1)?.san,'Qh5')
  assert.equal(g.history.length,7)
})

test('independent candidate moves must be canonical and need a click',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({reply:'Take the centre.',panel:'move',san:'d4',
    candidates:['e4','Qh7#','Nf3'],line:[]}))
  const {desk,g}=fixture()
  await desk.askFromTool('Show me 3 decent moves.')
  const hits=desk.draw(640).hits.filter(h=>h.id.startsWith('choice:'))
  assert.equal(hits.length,3)
  assert.equal(g.history.length,0)
  desk.click(hits[0].x+1,hits[0].y+1)
  assert.equal(g.history[0].san,'d4')
})

test('the position tool reports blocked castling, en passant and actual mate',()=>{
  const run=inspect.execute as unknown as (args:{fen:string;line:string[]})=>{
    castling:{short:{rights:boolean;blocked:string[];legal:boolean}},enPassant:string[],mate:boolean,legal:string[]
  }
  const start=run({fen:INITIAL_FEN,line:[]})
  assert.equal(start.castling.short.rights,true)
  assert.equal(start.castling.short.legal,false)
  assert.deepEqual(start.castling.short.blocked,['f1','g1'])
  const ep=run({fen:INITIAL_FEN,line:['e4','a6','e5','d5']})
  assert.deepEqual(ep.enPassant,['exd6'])
  const mate=run({fen:INITIAL_FEN,line:['f3','e5','g4','Qh4#']})
  assert.equal(mate.mate,true)
  assert.deepEqual(mate.legal,[])
})

test('the Vizier opens account controls without putting login commands in chat or history', async () => {
  const { desk, events } = fixture()
  const text = 'login Baron sample-only'
  desk.submit(text)
  assert.deepEqual(events.at(-1), { key:'account' })
  desk.key('up')
  assert.equal(desk.state.draft,'')
  assert.ok('error' in await desk.askFromTool(text))
  assert.ok(!JSON.stringify(events).includes('sample-only'))
  desk.submit('ratings')
  assert.deepEqual(events.at(-1), { key:'account' })
})
