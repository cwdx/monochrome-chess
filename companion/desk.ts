import { makeFen } from 'chessops/fen'
import { makeSan } from 'chessops/san'
import { Game, computer, moves, promotions } from '../game.ts'
import { FicsGame, type BlitzControl } from '../fics-game.ts'
import { clean, isLive, resolveMove, seekTime, type Choice } from './commands.ts'
import { receive, type Activity } from './stream.ts'
import { Study, opening } from './study.ts'
import { minDeskHeight } from '../layout.ts'
import { Panel, specification, type Action, type AudioSettings, type Line, type PanelState } from './panel.ts'

export type Port = {
  game: () => Game
  draw: () => void
  sync: (previous?: Game['history'][number]) => void
  command: (key: string) => void
  mode: (next: 'otb' | 'fics', seek?: BlitzControl) => void
  post: (event: Record<string, unknown>) => void
}
const studyActions: Action[] = [['Review','review'],['Opening','opening'],['Lesson','lesson'],['Puzzle','puzzle']]
const fen = (g: Game) => makeFen(g.pos.toSetup())
const revision = (g: Game) => [g.mode, g instanceof FicsGame ? g.phase + '/' + g.id : '', g.history.length, fen(g)].join(':')
const line = (title: string, body: string, actions: Action[] = []): Line => ({title, body, actions})

export class Desk {
  port: Port
  open = false
  panel = new Panel()
  state: PanelState = { sounds: true, speech: false, draft: '', mic: '', partial: '', listening: false, busy: false, page: 0, focus: -1, focused: false, start: 0, end: 0, backward: false, blinkAt: 0 }
  study?: Study
  private log: Line[] = []
  private cursor = 0
  private puzzle = 0
  private choices: Choice[] = []
  private choiceBoard?: string
  private proposed?: Study
  private version = ''
  private thread = crypto.randomUUID()
  private request?: AbortController
  private setup?: Line
  private current = line('Chess companion', 'Type a move or ask about the board. Mic takes one turn. Listen stays on.', studyActions)

  constructor(port: Port, settings?: AudioSettings) {
    this.port = port
    Object.assign(this.state, settings)
    this.version = revision(port.game())
  }

  get board() {
    const g = this.port.game()
    if (!this.study) return g
    this.study.game.flat = g.flat
    this.study.game.flip = g.flip
    return this.study.game
  }

  private show(next: Line, speak = false) {
    if (!next.actions.some(([, action]) => action.startsWith('choice:'))) this.choices = []
    else this.choiceBoard = revision(this.board)
    if (!next.variation) this.proposed = undefined
    this.cancelPress()
    this.current = next
    this.state.focus = -1
    this.state.page = 0
    this.announce(speak)
  }

  private announce(speak = false) {
    const {body, actions} = this.setup ?? this.current
    this.port.post({ type: 'announce', text: body, actions, speak: !this.setup && speak && this.state.speech })
    this.port.draw()
  }

  voiceSetup(gpu?: boolean) {
    if (gpu === undefined && !this.setup) return
    this.setup = gpu === undefined ? undefined : line('Voice setup',
      'Download Parakeet from Hugging Face? Audio stays on this device. Questions and positions go to Vercel.',
      gpu ? [['CPU 670 MB','cpu-model'],['GPU 1.26 GB','gpu-model'],['Cancel','stop-mic']] :
        [['Load 670 MB','cpu-model'],['Cancel','stop-mic']])
    this.state.focus = -1
    this.state.page = 0
    this.announce()
  }

  private reply(body: string, actions: Action[] = [], title = 'Chess Desk', extra: Partial<Line> = {}) {
    const answer = { ...line(title, body, actions), ...extra }
    this.log.push(answer)
    if (this.log.length > 40) this.log.splice(0, this.log.length - 40)
    this.cursor = this.log.length
    this.show(answer, true)
    return body
  }

  toggle(visible = !this.open) {
    if (this.open === visible) return
    this.open = visible
    if (!visible) {
      this.stop()
      this.setup = undefined
      this.study = undefined
      this.choices = []
      this.state.draft = ''
      this.port.post({ type: 'close-input' })
    } else this.home()
    this.port.draw()
  }

  private home() {
    this.study = undefined
    this.choices = []
    const live = isLive(this.port.game())
    this.show(live ? line('Live Blitz', 'Moves and controls only. Coaching resumes after the game.',
      [['Flip','flip'], ['Moves','record'], ['Lobby','lobby'], ['Cancel','cancel']]) :
      { ...line('Chess companion', 'Type a move or ask about the position.',
        [['Hint','hint'],['Review','review'],['Study','study'],['History','history']]),
        intro: this.port.game().pos.turn === 'white' ? 'White to move' : 'Black to move',
        footer: 'Mic for one move  ·  Listen hands-free' })
  }

  changed() {
    const g = this.port.game()
    const next = revision(g)
    if (this.version === next) return
    this.version = next
    this.stop()
    this.study = undefined
    this.choices = []
    if (!g.history.length || isLive(g)) {
      this.log = []
      this.thread = crypto.randomUUID()
    }
    if (!this.open) return
    const move = g.history.at(-1)?.san
    if (!move) return this.home()
    const result = g.result()
    const message = result ? result.title + '. ' + result.detail : g.status() ?? g.pos.turn + ' to move.'
    this.reply(move + '   ' + message, isLive(g) ? [['Moves','record'],['Flip','flip']] :
      [['Hint','hint'],['Review','review'],['Study','study'],['History','history']], 'Board')
  }

  tick(now: number) {
    if (!this.open) return 0
    if (this.state.preparing || this.state.busy) return Math.floor(now/125)
    return this.state.focused && this.state.focus < 0 && this.state.start === this.state.end
      ? Math.floor((now - this.state.blinkAt)/530) : 0
  }

  draw(width: number, height = minDeskHeight) {
    if (this.panel.width !== width || this.panel.height !== height) this.panel = new Panel(width, height)
    const current = this.setup ?? this.current
    const end = this.log.length - Number(current === this.log.at(-1)) - Number(!!current.question || this.state.busy)
    const history = this.setup || this.study || this.cursor < this.log.length ? [] : this.log.slice(0, Math.max(0, end))
    this.panel.paint(specification(current), this.setup ? { ...this.state, busy:false } : this.state, Date.now(), history)
    return this.panel
  }

  stop() {
    if (this.state.busy) this.current.activity = undefined
    this.request?.abort()
    this.request = undefined
    this.state.busy = false
  }

  key(key: string) {
    const actions = (this.setup ?? this.current).actions
    if (key === 'escape') {
      if (this.setup || this.state.preparing && this.state.active) return this.action('stop-mic')
      if (this.state.busy) { this.stop(); this.home() }
      else if (this.port.game().premove) this.submit('cancel')
      else if (this.study) this.home()
      else this.toggle(false)
    } else if (key === 'up' || key === 'down') this.history(key === 'up' ? -1 : 1)
    else if (key === 'tab' || key === 'left' || key === 'right') {
      const n = actions.length
      if (n) this.state.focus = (this.state.focus + 1 + (key === 'left' ? n : 1)) % (n + 1) - 1
      this.port.draw()
    } else if (key === 'enter') this.action(actions[this.state.focus]?.[1] ?? 'send')
    else if (key === 'pagedown') this.action('more')
  }

  private history(delta: number) {
    if (isLive(this.port.game())) return this.home()
    if (!this.log.length) return this.show(line('History', 'No messages yet.', [['Back','home']]))
    this.stop()
    this.study = undefined
    this.cursor = Math.max(0, Math.min(this.log.length - 1, this.cursor + delta))
    const item = this.log[this.cursor]
    this.show(line(item.title + '  ' + (this.cursor + 1) + '/' + this.log.length, item.body,
      [['Earlier','earlier'],['Later','later'],['Done','home']]))
  }

  private preview(kind: Study['kind']) {
    const g = this.port.game()
    if (isLive(g)) return this.home()
    if (kind === 'Review' && !g.history.length) return this.reply('Play a move first.', [['Back','home']])
    const source = kind === 'Review' ? g : this.board
    this.proposed = undefined
    this.study = new Study(kind, source, kind === 'Puzzle' ? this.puzzle++ : 0)
    this.displayStudy()
  }

  private displayStudy() {
    const s = this.study!
    this.show({
      title: s.kind + (s.kind === 'Puzzle' ? '' : '   ' + s.index + '/' + s.length),
      body: s.caption,
      graph: s.scores.length ? s.scores : undefined, index: s.index,
      variation: s.kind === 'Variation' ? s.line : undefined,
      actions: s.kind === 'Puzzle' ? [[s.solved ? 'Another' : 'Hint', s.solved ? 'puzzle' : 'hint'],['Return','home']] :
        [['Previous','prev'], ['Next','next'], ['Alternative','alternative'], ['Return','home']],
    })
  }

  puzzleSquare(square: number) {
    const s = this.study
    if (s?.kind !== 'Puzzle' || s.solved) return
    const n = s.game.history.length
    s.game.choose(square)
    if (s.game.history.length > n) this.puzzleResult()
    this.port.draw()
  }

  private puzzleResult() {
    const s = this.study!
    if (s.solved) this.displayStudy()
    else {
      s.go(s.length)
      this.show(line('Puzzle', 'That leaves an escape. Try another move.', [['Hint','hint'],['Return','home']]))
    }
  }

  pressing?: string

  cancelPress() {
    this.pressing = this.state.pressed = undefined
  }

  pointer(x: number, y: number, action: 'press' | 'move' | 'release') {
    if (action !== 'press' && !this.pressing) return
    const id = this.panel.hit(x,y)
    if (action === 'press') {
      if (id === 'focus' || id === 'graph') return this.click(x,y)
      this.pressing = id
    }
    const pressed = this.pressing === id ? id : undefined
    if (action === 'release') {
      this.cancelPress()
      if (pressed) this.action(pressed)
    } else {
      if (pressed === this.state.pressed) return
      this.state.pressed = pressed
    }
    this.port.draw()
  }

  click(x: number, y: number) {
    const id = this.panel.hit(x,y)
    if (id === 'focus') {
      this.state.focus = -1
      this.port.post({ type:'focus' })
    } else if (id === 'graph' && this.study?.kind === 'Review') {
      const hit = this.panel.hits.find(h => h.id === id)!
      this.study.go(Math.floor((x-hit.x)/hit.w*this.study.scores.length))
      this.displayStudy()
    } else if (id) this.action(id)
  }

  action(id: string) {
    if (id === 'close') return this.toggle(false)
    if (id.startsWith('example:')) {
      if (!this.state.draft) this.port.post({type:'compose', text:id.slice(8)})
      return
    }
    if (id === 'stop-mic' || id === 'cpu-model' || id === 'gpu-model') {
      if (!this.setup && id !== 'stop-mic') return
      this.voiceSetup()
      this.port.post(id === 'stop-mic' ? {type:'stop-mic'} : {type:'download', cpu:id === 'cpu-model'})
      return
    }
    if (this.setup && id === 'send' && this.state.draft.trim()) this.action('stop-mic')
    const g = this.port.game()
    if (this.state.busy && !['sound','speech','mic','listen','send','focus'].includes(id)) this.stop()
    if (id === 'send') {
      if (this.state.draft.trim()) this.submit(this.state.draft)
      else if (this.state.busy) { this.stop(); this.home() }
      else this.port.post({ type: 'focus' })
    } else if (id === 'focus') this.port.post({ type: 'focus' })
    else if (id === 'mic' || id === 'listen') this.port.post({ type: 'microphone', continuous: id === 'listen' })
    else if (id === 'speech' || id === 'sound') {
      const key = id === 'speech' ? 'speech' : 'sounds'
      this.state[key] = !this.state[key]
      this.port.post({ type: 'audio', sounds: this.state.sounds, speech: this.state.speech })
      this.port.draw()
    } else if (id === 'more') { this.state.page = (this.state.page + 1) % this.panel.pages; this.port.draw() }
    else if (id === 'home') this.home()
    else if (id === 'history') { this.cursor = this.log.length; this.history(-1) }
    else if (id === 'earlier' || id === 'later') this.history(id === 'earlier' ? -1 : 1)
    else if (id === 'record' || id === 'lobby') this.port.command(id === 'record' ? 'h' : 'g')
    else if (id === 'flip') this.port.command('f')
    else if (id === 'cancel') this.submit('cancel')
    else if (id.startsWith('choice:')) {
      const entry = this.choices[Number(id.slice(7))]
      if (entry && revision(this.board) === this.choiceBoard) this.play(entry)
    } else if (isLive(g)) this.home()
    else if (id.startsWith('ply:')) {
      const study = this.proposed ?? this.study
      const index = Number(id.slice(4))
      if (study?.kind !== 'Variation' || !Number.isInteger(index) || index < 1 || index > study.length) return
      this.proposed = undefined
      this.study = study
      study.go(index)
      this.displayStudy()
    }
    else if (id === 'study') { this.study = undefined; this.show(line('Study', 'Try a lesson, a puzzle or review your game.', studyActions)) }
    else if (id === 'puzzle') this.preview('Puzzle')
    else if (id === 'review') this.preview('Review')
    else if (id === 'lesson') this.preview('Sicilian')
    else if (id === 'variation' || id === 'alternative') {
      const last = this.board.history.at(-1)
      if (id === 'alternative' && last) {
        const before = new Game()
        before.pos = last.pos.clone()
        this.proposed = undefined
        this.study = new Study('Variation', before)
        this.displayStudy()
      } else this.preview('Variation')
    }
    else if (id === 'prev' || id === 'next') {
      if (!this.study || this.study.kind === 'Puzzle') return
      this.study.go(this.study.index + (id === 'prev' ? -1 : 1))
      this.displayStudy()
    } else if (id === 'hint') {
      const move = computer(this.board.pos, 2)
      const san = move && makeSan(this.board.pos, move)
      this.reply(san ? 'Try ' + san + '. A two-ply suggestion from the local engine.' : 'No moves remain.',
        this.study?.kind === 'Puzzle' ? [['Return','home']] : [['Show line','variation'], ['Back','home']], 'Hint')
    } else if (id === 'opening') {
      const entry = opening(this.board)
      this.reply(entry ? entry[1] + '   ' + entry[0] : 'No match in the pocket opening book.',
        [['Sicilian lesson','lesson'],['Back','home']], 'Opening')
    } else if (id === 'settings') this.show(line('Settings', 'Choose a board or opponent.',
      [['2D','2D'],['3D','3D'],['CPU','CPU'],['Local','2P']]))
    else if (['2D','3D','CPU','2P'].includes(id)) this.submit(id)
  }

  private play(choice: Choice): string {
    const g = this.board
    if (this.study && this.study.kind !== 'Puzzle') return this.reply('Return to the game to move.', [['Return','home']])
    if (!g.canSelect() || (g.mode === 'CPU' && g.pos.turn === 'black')) return this.reply('Wait for your turn.')
    const {move} = choice
    const before = g.history.at(-1)
    this.choices = []
    if (g instanceof FicsGame && g.pos.turn !== g.side) {
      g.clearInput()
      g.choose(move.from)
      g.choose(move.to)
      if (move.promotion) g.promote(move.promotion as typeof promotions[number])
      this.port.sync(before)
      return this.reply(g.premove ? 'Queued ' + choice.label : 'Premove unavailable.')
    }
    if (!g.play(move)) return this.reply('That move is no longer legal.')
    g.premove = undefined
    if (this.study) this.puzzleResult()
    else this.port.sync(before)
    if (g instanceof FicsGame) return this.reply('Sent ' + choice.label + '. Waiting for FICS.')
    return choice.label
  }

  submit(raw: string) {
    const input = raw.trim().slice(0, 400)
    if (!input) return
    this.stop()
    this.state.draft = ''
    this.state.start = this.state.end = 0
    this.port.post({ type: 'clear-input' })
    const value = clean(input)
    const byName = this.choices.filter(c => c.move.promotion === value || c.label.toLowerCase() === value)
    if (byName.length === 1 && revision(this.board) === this.choiceBoard) return this.play(byName[0])
    this.choices = []
    this.log.push(line('You', input))
    if (this.log.length > 40) this.log.shift()
    const g = this.port.game()
    if (value === 'stop listening') { this.port.post({type:'stop-mic'}); return }
    const time = seekTime(input)
    if (time) {
      if (g instanceof FicsGame && (g.phase === 'playing' || g.phase === 'seeking')) return this.reply('A game or search is active.')
      this.port.mode('fics', time)
      return
    }
    if (/^(?:live blitz|online|lobby)$/.test(value)) return this.port.command('g')
    if (/^(?:local|over the board|2 players|2p|play against me|play computer|cpu|computer)$/.test(value)) {
      if (g instanceof FicsGame) return this.port.command('local')
      this.home()
      const cpu = /computer|cpu|against/.test(value)
      if (cpu !== (g.mode === 'CPU')) this.port.command('m')
      return this.reply(cpu ? 'You play White. I play Black.' : 'Two players on this board.', [['Settings','settings'],['Back','home']])
    }
    const control = /^(?:switch to |show |use )?(2 ?d|3 ?d|flat|perspective)(?: board)?$/.exec(value)
    if (control) return this.port.command(/2|flat/.test(control[1]) ? '2' : '3')
    if (/^flip(?: the)?(?: board)?$/.test(value)) return this.port.command('f')
    if (/^(moves|move record)$/.test(value)) return this.port.command('h')
    if (/^(?:sound|voice)s? (?:on|off)$/.test(value)) {
      const audio = value.startsWith('voice') ? 'speech' : 'sounds'
      if (this.state[audio] !== value.endsWith('on')) this.action(audio === 'speech' ? 'speech' : 'sound')
      return this.reply(value)
    }
    if (value === 'cancel' || value === 'cancel premove' || value === 'cancel search') { this.port.command('escape'); return this.home() }
    if (g.promotion) {
      if (/^(queen|rook|bishop|knight|[qrbn])$/.test(value)) return this.port.command(value === 'knight' ? 'n' : value[0])
      return this.reply('Choose queen, rook, bishop or knight, or cancel.')
    }
    const choices = resolveMove(this.board, input)
    if (choices) {
      if (!choices.length) return this.reply('No matching move. Try a source and destination, like e2 e4.')
      if (choices.length === 1) return this.play(choices[0])
      this.choices = choices
      return this.reply('Which move?', choices.map((c, i) => [c.label, 'choice:' + i]))
    }
    if (isLive(g)) return this.reply('Moves and controls only during Live Blitz.', [['Lobby','lobby'],['Flip','flip']])
    if (value === 'new game' && g.history.length) {
      this.toggle(false)
      return this.port.command('n')
    }
    if (value === 'new game' || value === 'undo') { this.home(); return this.port.command(value === 'undo' ? 'u' : 'n') }
    if (value === 'next' || value === 'previous') return this.action(value === 'next' ? 'next' : 'prev')
    if (value === 'return' || value === 'back' || value === 'help') return this.home()
    if (['settings','opening','hint','review','puzzle','study','history','lesson','variation'].includes(value)) return this.action(value)
    if (/^teach me (?:the )?sicilian/.test(value)) return this.action('lesson')
    if (/^(show me )?(an |the )?alternative/.test(value)) return this.action('alternative')
    if (/^(?:analyse|analyze|review) (?:my |our |the |last )*game$/.test(value)) return this.action('review')
    void this.ask(input)
  }

  private async ask(question: string) {
    this.stop()
    const g = this.board
    const at = revision(g)
    const request = this.request = new AbortController()
    this.state.busy = true
    const pending: Line = { ...line('Chess companion', 'You   ' + question), activity: {stage:'connecting'} }
    this.show(pending)
    let activity: Activity | undefined
    const previous = g.history.at(-1)
    const alternative = previous && computer(previous.pos, 2)
    const last = previous && alternative ? { fen: makeFen(previous.pos.toSetup()), move: previous.san, suggestion: makeSan(previous.pos, alternative) } : undefined
    try {
      const response = await fetch('/eve/v1/chess/ask', {
        method: 'POST', headers: { accept:'application/x-ndjson', 'content-type':'application/json', 'x-rook-crown':'1' },
        body: JSON.stringify({ thread: this.thread, question, fen: fen(g), mode: g.mode === 'FICS' ? 'finished' : g.mode,
          last, record: g.history.slice(-80).map(e => e.san) }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
      })
      if (response.status === 429) throw new Error('busy')
      if (!response.ok) throw new Error()
      const {reply, panel, san, line: continuation} = await receive(response, event => {
        if (request.signal.aborted || this.current !== pending) return
        if (event.stage === 'checked' || event.stage === 'failed') activity = event
        pending.activity = event.stage === 'thinking' && activity ? activity : event
        this.port.draw()
      })
      if (request.signal.aborted || isLive(this.port.game()) || this.board !== g || revision(g) !== at) return
      if (typeof reply !== 'string' || !reply) throw new Error()
      const actions: Action[] = []
      if (panel === 'move' && typeof san === 'string' && !this.study && g.mode !== 'FICS' && g.canSelect() && !(g.mode === 'CPU' && g.pos.turn === 'black')) {
        const possible = resolveMove(g, san)
        if (possible?.length === 1) {
          this.choices = possible
          actions.push(['Play ' + possible[0].label, 'choice:0'])
        }
      } else if (['review','hint','puzzle','lesson','opening','settings'].includes(panel)) actions.push([panel[0].toUpperCase() + panel.slice(1), panel])
      this.proposed = undefined
      if (!this.study && Array.isArray(continuation) && continuation.length >= 1 && continuation.length <= 6 &&
          continuation.every(m => typeof m === 'string' && /^[a-hKQRBN0-8Ox=+#-]{2,10}$/.test(m))) {
        // Replay every ply on an isolated board. Discard the entire strip on
        // a single illegal SAN, leaving the prose and valid buttons intact.
        try { this.proposed = new Study('Variation', g, 0, continuation) } catch {}
        if (this.proposed) actions.push(['Step through', 'ply:1'])
      }
      if (!actions.length && !this.study) actions.push(['Hint','hint'], ['Review','review'], ['History','history'])
      actions.push(['Back','home'])
      const variation = this.proposed?.line
      return this.reply(reply.slice(0,400), actions, 'Chess Desk', {
        question, activity, variation,
        title: variation && activity?.stage === 'checked' ? 'study_position  ✓' : 'Chess Desk',
      })
    } catch (error) {
      if (!request.signal.aborted) this.reply(error instanceof Error && error.message === 'busy' ?
        'Too many questions. Try again in a minute.' : 'Chess Desk is unavailable. Moves and local study still work.', studyActions)
    } finally {
      if (this.request === request) {
        this.request = undefined
        this.state.busy = false
        this.port.draw()
      }
    }
  }

  async askFromTool(question: unknown) {
    if (isLive(this.port.game()) || this.study || typeof question !== 'string' || !question.trim() || question.length > 400)
      return { error: 'Ask a short question about the local game.' }
    this.toggle(true)
    this.log.push(line('You', question))
    const answer = await this.ask(question)
    return answer ? { answer } : { error: 'No answer available.' }
  }

  tool(name: string, args: Record<string, unknown>) {
    const g = this.port.game()
    if (isLive(g)) return { error: 'WebMCP is paused for Live Blitz.' }
    if (name === 'chess_ask') return this.askFromTool(args.question)
    if (name === 'chess_view' && ['2d','3d','flip'].includes(String(args.view))) {
      this.port.command(args.view === 'flip' ? 'f' : args.view === '2d' ? '2' : '3')
    } else if (name === 'chess_move' && typeof args.move === 'string' && args.move.length <= 40) {
      if (this.study || g.promotion || g.mode === 'FICS' || g.status() || (g.mode === 'CPU' && g.pos.turn === 'black')) return {error:'Cannot move now.'}
      if (args.position !== fen(g)) return { error: 'Read the current position first.' }
      const options = resolveMove(g, args.move)
      if (options?.length !== 1) return { error: 'Illegal or ambiguous move.', choices: options?.map(c => c.label) }
      this.play(options[0])
      if (this.open) {
        this.current.tool = 'WebMCP   ·   Played ' + options[0].label
        this.port.draw()
      }
    } else if (name === 'chess_study' && typeof args.topic === 'string' && ['review','opening','hint','lesson','puzzle','home'].includes(args.topic)) {
      this.toggle(true)
      this.action(args.topic)
      if (!this.current.graph) {
        this.current.footer = undefined
        this.current.tool = 'WebMCP   ·   Chess study'
      }
      this.port.draw()
      return { message: this.current.body, position: fen(this.board) }
    } else if (name !== 'chess_position') return { error: 'Unknown request.' }
    return { position: fen(g), mode: g.mode, turn: g.pos.turn, result: g.result(), view: g.flat ? '2d' : '3d', flipped: g.flip,
      moves: g.history.map(e => e.san), legal: g.status() ? [] : moves(g.pos).map(m => makeSan(g.pos, m)) }
  }
}
