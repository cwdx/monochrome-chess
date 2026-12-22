import { alternatives, loadGame, notesFor } from '../library.ts'
import { drill, firstMove, markAttempt } from './drills.ts'
import { lessonsByOpening } from './study.ts'
import { turningPoint, type Engine } from '../engine.ts'
import type { Table } from '../table.ts'
import { parseSan } from 'chessops/san'
import { makeFen } from 'chessops/fen'
import { makeSan } from 'chessops/san'
import { makeSquare } from 'chessops/util'
import { Game, computer, moves, promotions } from '../game.ts'
import { FicsGame, type BlitzControl } from '../fics-game.ts'
import { clean, completions, isLive, resolveMove, seekTime, type Choice } from './commands.ts'
import { controlFor } from './intents.ts'
import { askPath, receive, type Activity } from './stream.ts'
import { Study, checkArrows, copyBoard, mateInOne, moveNumber, opening } from './study.ts'
import { minDeskHeight } from '../layout.ts'
import { Panel, specification, type Action, type AudioSettings, type Line, type PanelState } from './panel.ts'

export type Port = {
  engine?: Engine
  table?: Table
  game: () => Game
  draw: () => void
  sync: (previous?: Game['history'][number]) => void
  command: (key: string) => void
  mode: (next: 'otb' | 'fics', seek?: BlitzControl) => void
  post: (event: Record<string, unknown>) => void
  native?: boolean
  eve?: string
  both?: () => boolean
  playFromHere?: (game: Game) => void
}
const studyActions: Action[] = [
  ['Review', 'review'],
  ['Opening', 'opening'],
  ['Lesson', 'lesson'],
  ['Daily', 'daily'],
]
const homeActions: Action[] = [
  ['Hint', 'hint'],
  ['Review', 'review'],
  ['Study', 'study'],
  ['History', 'history'],
]
const fen = (g: Game) => makeFen(g.pos.toSetup())
// Route attempted login commands away from the conversation and recall log.
const privateInput = (text: string) =>
  /^(?:\/?(?:fics +)?(?:log ?in|sign ?in|password|pass)\b|(?:my |fics )?password\s*[:=])/i.test(text.trim())

const revision = (g: Game) =>
  [
    g.mode,
    g instanceof FicsGame ? [g.phase, g.id, isLive(g)] : [g.cpuSide, g.result()?.detail],
    g.history.length,
    fen(g),
  ].join(':')
const line = (title: string, body: string, actions: Action[] = []): Line => ({ title, body, actions })

export class Desk {
  port: Port
  open = false
  panel = new Panel()
  state: PanelState = {
    sounds: true,
    speech: false,
    draft: '',
    mic: '',
    partial: '',
    listening: false,
    busy: false,
    page: 0,
    focus: -1,
    focused: false,
    start: 0,
    end: 0,
    backward: false,
    blinkAt: 0,
  }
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
  private current = line('The Vizier', 'Type a move or ask about the board.', homeActions)
  private typed: string[] = []
  private recall = 0
  private unsent = ''
  private completion?: { items: string[]; index: number }
  private held?: { source?: Study; line: Study; index: number; at: number }
  private forks: { study?: Study; proposed?: Study; line: Line; page: number; focus: number; choices: Choice[] }[] = []
  private pending?: { previous: Line; proposed?: Study }

  constructor(port: Port, settings?: AudioSettings) {
    this.port = port
    Object.assign(this.state, settings)
    this.version = revision(port.game())
  }

  get canAsk() {
    return (!this.port.native || !!this.port.eve) && !isLive(this.port.game())
  }

  get board() {
    const g = this.port.game()
    if (!this.study) return g
    this.study.game.flat = g.flat
    this.study.game.flip = g.flip
    return this.study.game
  }

  get arrows(): Array<{ from: number; to: number }> {
    const s = this.study
    if (!s || (this.held && this.held.source?.kind === 'Puzzle') || s.kind === 'Puzzle' || isLive(this.port.game()))
      return []
    if (s.mate) return s.mate.arrows
    const check = checkArrows(s.game.pos)
    if (check.length) return check
    const hint = this.proposed?.record.history[this.proposed.start]?.move
    if (hint) return [hint]
    const move = s.game.history.at(-1)?.move
    return s.kind === 'Variation' && move && s.index > s.start ? [move] : []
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
    const { body, actions, variation, title } = this.message
    const plies = (variation ?? []).map((san, i) => [san, 'ply:' + (i + 1)])
    const text = this.study && title !== 'The Vizier' ? title + '   ' + body : body
    this.port.post({
      type: 'announce',
      text,
      actions: [...actions, ...plies],
      speak: !this.setup && speak && this.state.speech,
    })
    this.port.draw()
  }

  voiceSetup(gpu?: boolean) {
    if (gpu === undefined && !this.setup) return
    this.setup =
      gpu === undefined
        ? undefined
        : line(
            'Voice setup',
            'Download Parakeet from Hugging Face? Audio stays on this device. Questions and positions go to Vercel.',
            gpu
              ? [
                  ['CPU 670 MB', 'cpu-model'],
                  ['GPU 1.26 GB', 'gpu-model'],
                  ['Cancel', 'stop-mic'],
                ]
              : [
                  ['Load 670 MB', 'cpu-model'],
                  ['Cancel', 'stop-mic'],
                ]
          )
    this.state.focus = -1
    this.state.page = 0
    this.announce()
  }

  private reply(body: string, actions: Action[] = [], title = 'The Vizier', extra: Partial<Line> = {}) {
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
      this.cancelPress()
      this.forks = []
      this.setup = undefined
      this.study = undefined
      this.proposed = undefined
      this.choices = []
      this.state.draft = ''
      this.port.post({ type: 'close-input' })
    } else this.home()
    this.port.draw()
  }

  private home() {
    this.cancelPress()
    this.study = undefined
    this.forks = []
    this.choices = []
    const g = this.port.game()
    this.show(
      isLive(g)
        ? line('Live Blitz', 'Moves and controls only. Advice resumes after the game.', [
            ['Flip', 'flip'],
            ['Moves', 'record'],
            ['Lobby', 'lobby'],
            ['Cancel', 'cancel'],
          ])
        : {
            ...line(
              'The Vizier',
              !g.history.length && this.state.commentary !== false
                ? 'Your army awaits, sire. Most of it is pawns.'
                : 'Type a move or ask about the position.',
              homeActions
            ),
            intro: g.pos.turn === 'white' ? 'White to move' : 'Black to move',
            footer: 'Tab completes. Up recalls a command.',
          }
    )
  }

  changed() {
    const g = this.port.game()
    const next = revision(g)
    if (this.version === next) return
    this.latest = undefined
    if (isLive(g)) this.port.engine?.close()
    this.version = next
    this.stop()
    this.cancelPress()
    this.forks = []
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
    const message = result ? result.title + '. ' + result.detail : (g.status() ?? g.pos.turn + ' to move.')
    this.show(
      line(
        moveNumber(g.history.at(-1)),
        message,
        isLive(g)
          ? [
              ['Moves', 'record'],
              ['Flip', 'flip'],
            ]
          : homeActions
      )
    )
  }

  tick(now: number) {
    if (!this.open) return 0
    if (this.state.preparing || this.state.busy) return Math.floor(now / 125)
    return this.state.focused && this.state.focus < 0 && this.state.start === this.state.end
      ? Math.floor((now - this.state.blinkAt) / 530)
      : 0
  }

  get message() {
    let current = this.setup ?? this.current
    if (this.state.commentary === false) {
      if (current.intro)
        current = {
          ...current,
          body: this.canAsk ? 'Type a move or ask about the position.' : 'Type a move or command.',
        }
      if (current.title === 'Puzzle' && !this.study?.exercise && this.study?.solved)
        current = { ...current, body: 'Checkmate.' }
    }
    return current
  }

  draw(width: number, height = minDeskHeight) {
    if (this.panel.width !== width || this.panel.height !== height) this.panel = new Panel(width, height)
    const current = this.message
    const end = this.log.length - Number(current === this.log.at(-1)) - Number(!!current.question || this.state.busy)
    const history = this.setup || this.study || this.cursor < this.log.length ? [] : this.log.slice(0, Math.max(0, end))
    const g = this.port.game()
    this.state.context = this.held
      ? 'Preview'
      : (this.study?.kind ??
        (g instanceof FicsGame && g.phase !== 'ended'
          ? g.phase === 'playing'
            ? 'Playing'
            : g.phase === 'watching'
              ? 'Watching'
              : 'Lobby'
          : 'Local'))
    this.state.native = this.port.native
    this.state.canAsk = this.canAsk
    this.state.record =
      this.setup || this.state.hideRecord || this.study?.kind === 'Puzzle'
        ? undefined
        : (this.study?.record ?? g).history
    this.state.ply = this.study?.index ?? g.history.length
    this.state.locked = isLive(g)
    this.panel.paint(
      specification(current),
      this.setup ? { ...this.state, busy: false } : this.state,
      Date.now(),
      history
    )
    return this.panel
  }

  stop() {
    if (this.pending) {
      this.current = this.pending.previous
      this.proposed = this.pending.proposed
    }
    this.pending = undefined
    this.request?.abort()
    this.request = undefined
    this.state.busy = false
  }

  key(key: string) {
    const actions = (this.setup ?? this.current).actions
    if (key === 'preview') return this.startHold(1)
    if (key === 'release') return this.endHold()
    if (key === 'escape') {
      if (this.held) return this.cancelPress()
      if (this.setup || (this.state.preparing && this.state.active)) return this.action('stop-mic')
      if (this.state.busy) {
        this.stop()
        this.announce()
      } else if (this.current.title === 'Voice' || this.current.title === 'Sound') this.action('resume')
      else if (this.port.game().premove) this.submit('cancel')
      else if (this.study || this.forks.length) this.back()
      else this.toggle(false)
    } else if (key === 'up' || key === 'down') {
      if (!this.typed.length) return
      if (this.recall === this.typed.length) this.unsent = this.state.draft
      this.recall = Math.max(0, Math.min(this.typed.length, this.recall + (key === 'up' ? -1 : 1)))
      this.compose(this.typed[this.recall] ?? this.unsent)
    } else if (key === 'tab' && this.state.draft) {
      if (this.completion?.items[this.completion.index] !== this.state.draft) {
        this.completion = { items: completions(this.state.draft, isLive(this.port.game())), index: -1 }
      }
      const c = this.completion
      if (c.items.length) this.compose(c.items[(c.index = (c.index + 1) % c.items.length)])
    } else if ((key === 'left' || key === 'right') && !this.state.draft && this.study && this.state.focus < 0) {
      this.action(key === 'left' ? 'prev' : 'next')
    } else if (key === 'tab' || key === 'left' || key === 'right') {
      const n = actions.length
      if (n) this.state.focus = ((this.state.focus + 1 + (key === 'left' ? n : 1)) % (n + 1)) - 1
      this.port.draw()
    } else if (key === 'enter') this.action(actions[this.state.focus]?.[1] ?? 'send')
    else if (key === 'pagedown') this.action('more')
  }

  private compose(text: string) {
    this.state.draft = text
    this.state.start = this.state.end = text.length
    this.state.focus = -1
    this.port.post({ type: 'compose', text })
    this.port.draw()
  }

  private history(delta: number) {
    if (isLive(this.port.game())) return this.home()
    if (!this.log.length) return this.show(line('History', 'No messages yet.', [['Back', 'home']]))
    this.stop()
    this.study = undefined
    this.cursor = Math.max(0, Math.min(this.log.length - 1, this.cursor + delta))
    const item = this.log[this.cursor]
    this.show(
      line(item.title + '  ' + (this.cursor + 1) + '/' + this.log.length, item.body, [
        ['Earlier', 'earlier'],
        ['Later', 'later'],
        ['Done', 'home'],
      ])
    )
  }

  reviewAt(ply?: number, source = this.port.game()) {
    if (isLive(this.port.game())) return
    this.toggle(true)
    this.stop()
    this.cancelPress()
    this.forks = []
    if (this.study?.kind !== 'Review' || source !== this.study.record) this.study = new Study('Review', source)
    this.study.go(ply ?? this.study.length - Number(source.pos.isCheckmate()))
    this.displayStudy()
  }

  daily() {
    if (isLive(this.port.game())) return
    this.toggle(true)
    this.preview('Puzzle', Math.floor(Date.now() / 86400000))
  }

  openPuzzle(source: Game): boolean {
    if (isLive(this.port.game()) || !source.pos.isCheckmate() || !source.history.length) return false
    const before = copyBoard(source, source.history.length - 1)
    if (!before.play(source.history.at(-1)!.move) || fen(before) !== fen(source)) return false
    this.toggle(true)
    this.preview('Puzzle', -1, copyBoard(source, source.history.length - 1))
    return true
  }

  private preview(kind: Study['kind'], n?: number, source = this.board) {
    if (isLive(this.port.game())) return this.home()
    this.stop()
    this.cancelPress()
    if (kind === 'Review') return this.reviewAt(undefined, this.study?.record ?? this.port.game())
    if (kind === 'Variation') return this.fork(new Study(kind, source))
    this.forks = []
    this.study = new Study(kind, source, n ?? (kind === 'Puzzle' ? this.puzzle++ : 0))
    this.displayStudy()
  }

  private displayStudy() {
    const s = this.study!
    this.proposed = undefined
    if (s.kind === 'Puzzle') {
      const body = !s.exercise && s.solved && this.state.commentary === false ? 'Checkmate.' : s.caption
      this.show(
        line(
          'Puzzle',
          body,
          s.solved
            ? [
                ['Replay', 'replay'],
                [s.exercise ? 'Practice' : 'Another', s.exercise ? 'practice' : 'puzzle'],
                ['Return', 'home'],
              ]
            : [
                ['Hint', 'hint'],
                ['Return', 'home'],
              ]
        )
      )
      return
    }
    const actions: Action[] = [
      ['Prev', 'prev'],
      ['Next', 'next'],
      ['Why?', 'why'],
    ]
    if (this.port.playFromHere && s.game.canSelect()) actions.push(['Play here', 'play-from-here'])
    const saved = this.port.table?.itemFor(s.record)
    const note = saved && notesFor(saved)[s.index]
    const branches = saved ? alternatives(saved, s.index) : []
    if (branches.length) actions.push(['Lines', 'branches'])
    else if (s.kind === 'Variation' && this.forks.some((f) => f.study?.kind === 'Review'))
      actions.push(['Save line', 'save-line'])
    else if (s.kind === 'Review' && this.port.engine) actions.push(['Analyse', 'analyse'])
    actions.push([this.forks.length ? 'Back' : 'Return', 'back'])
    this.show({
      title:
        s.kind === 'Sicilian'
          ? s.lesson.title + '  ' + moveNumber(s.game.history.at(-1))
          : moveNumber(s.game.history.at(-1)),
      body: note ? note + '   ' + s.caption : s.caption,
      graph: s.scores.length ? s.scores : undefined,
      index: s.index - s.start,
      variation: s.kind === 'Variation' ? s.line : undefined,
      actions,
    })
  }

  private fork(next: Study, index = next.index) {
    this.stop()
    this.cancelPress()
    this.forks.push({
      study: this.study,
      proposed: this.proposed,
      line: this.current,
      page: this.state.page,
      focus: this.state.focus,
      choices: this.choices,
    })
    if (this.forks.length > 16) this.forks.shift()
    this.study = next
    next.go(index)
    this.displayStudy()
  }

  private back() {
    this.stop()
    this.cancelPress()
    const previous = this.forks.pop()
    if (!previous) return this.home()
    this.study = previous.study
    this.proposed = previous.proposed
    this.choices = previous.choices
    this.show(previous.line)
    this.state.page = previous.page
    this.state.focus = previous.focus
    this.port.draw()
  }

  private tryMove(san: string) {
    const s = this.study
    if (s?.kind === 'Variation' && s.index === s.length && s.line.length < 6) {
      this.study = new Study('Variation', copyBoard(s.record, s.start), 0, [...s.line, san])
      this.study.go(this.study.length)
      this.displayStudy()
      return
    }
    this.fork(new Study('Variation', this.board, 0, [san]))
  }

  private startHold(index: number) {
    const variation = this.proposed ?? this.study
    if (
      this.held ||
      isLive(this.port.game()) ||
      variation?.kind !== 'Variation' ||
      index < 1 ||
      index > variation.line.length
    )
      return
    this.held = { source: this.study, line: variation, index: variation.index, at: Date.now() }
    this.study = variation
    variation.go(variation.start + index)
    this.port.draw()
  }

  private endHold() {
    if (!this.held) return
    const { source, line, index } = this.held
    this.held = undefined
    this.study = source
    line.go(index)
    this.port.draw()
  }

  puzzleSquare(square: number) {
    const s = this.study
    if (!s || this.held || isLive(this.port.game()) || !s.game.canSelect()) return
    const position = s.game,
      from = position.selected
    if (from !== undefined) {
      const choices = resolveMove(position, makeSquare(from) + makeSquare(square))
      if (choices?.length) {
        position.clearInput()
        this.stop()
        this.select(choices)
        return
      }
    }
    position.selected = position.canPick(square) && square !== from ? square : undefined
    position.cursor = square
    this.port.draw()
  }

  private select(choices: Choice[]) {
    if (!choices.length)
      return this.reply(
        'No matching move. Try a source and destination, like e2 e4.',
        this.study ? [['Back', 'resume']] : []
      )
    if (choices.length === 1) return this.play(choices[0])
    this.choices = choices
    return this.reply(
      'Which move?',
      choices.map((c, i) => [c.label, 'choice:' + i])
    )
  }

  private practice() {
    this.show(
      line('Practice', 'Study your own games or start a lesson.', [
        ['Repertoire', 'repertoire'],
        ['Retry', 'retry'],
        ['Lessons', 'lessons'],
        ['Daily', 'daily'],
      ])
    )
  }

  private trainingIndex = 0
  private practiceGame(retry: boolean, offset = 0) {
    const games = this.port.table?.entries.filter((e) => (retry ? e.exercise : e.star && e.board.moves.length)) ?? []
    if (!games.length) {
      return this.reply(
        retry
          ? 'Choose Turning Point after a game to save a missed line.'
          : 'Star a game in the library, then rehearse its opening here.',
        [
          [retry ? 'Turning point' : 'Library', retry ? 'turn' : 'offer:library'],
          ['Back', 'practice'],
        ]
      )
    }
    this.trainingIndex = (offset + games.length) % games.length
    const item = games[this.trainingIndex]
    const saved = loadGame(item)
    if (!saved) return
    const task = retry ? item.exercise : undefined
    const title = task ? 'Try the improvement.' : (opening(saved)?.[1] ?? 'Personal opening')
    this.show(
      line(
        title,
        item.white + ' – ' + item.black + '   ' + (this.trainingIndex + 1) + '/' + games.length,
        task
          ? [
              ['Retry', 'train:retry'],
              ['Next', 'next:retry'],
              ['Back', 'practice'],
            ]
          : [
              ['White', 'train:white'],
              ['Black', 'train:black'],
              ['Next', 'next:book'],
              ['Back', 'practice'],
            ]
      )
    )
  }

  private train(kind: string) {
    const game = this.port.table?.entries.filter((e) =>
      kind === 'retry' ? e.exercise : e.star && e.board.moves.length
    )[this.trainingIndex]
    if (!game) return this.practice()
    const record = loadGame(game)
    if (!record) return
    const task = kind === 'retry' ? game.exercise : undefined
    const start = task?.ply ?? (record.history[0]?.pos.turn === kind ? 0 : 1)
    const moves = task?.line ?? record.history.slice(start, 16).map((e) => e.san)
    const study = drill(record, start, moves, task ? 'Find the improvement.' : 'Recall your opening.')
    if (!study) return this.reply('No line for that side.', [['Back', 'practice']])
    this.fork(study)
  }

  private async analyse(whole: boolean) {
    const engine = this.port.engine
    const live = this.port.game()
    if (isLive(live)) return
    const source = whole ? (this.study?.record ?? live) : this.board
    if (!engine) return this.action('hint')
    if ((whole && !source.history.length) || (!whole && source.status()))
      return void this.reply(whole ? 'Play a few moves first.' : 'This position has ended.', [['Back', 'resume']])
    this.stop()
    const at = revision(source)
    const request = (this.request = new AbortController())
    this.pending = { previous: this.current, proposed: this.proposed }
    this.state.busy = true
    const pending = line('Stockfish', whole ? 'Checking the game for a turning point…' : 'Checking this position…')
    this.show(pending)
    const side =
      source instanceof FicsGame
        ? source.side
        : source.mode === 'CPU'
          ? source.cpuSide === 'white'
            ? 'black'
            : 'white'
          : undefined
    const point = whole ? await turningPoint(engine, source, request.signal, side) : undefined
    const analysis = whole ? point?.best : await engine.search(source.pos, { nodes: 30000, signal: request.signal })
    if (this.request !== request) return
    this.request = this.pending = undefined
    this.state.busy = false
    if (isLive(this.port.game()) || this.current !== pending || revision(source) !== at) return
    if (!analysis?.depth) {
      const move = !this.board.status() && computer(this.board.pos, 2)
      this.reply(
        move
          ? 'Stockfish unavailable. Try ' + makeSan(this.board.pos, move) + '.'
          : 'No engine line available. Select an earlier position.',
        [['Back', 'resume']]
      )
      return
    }
    const actions: Action[] = []
    const decision = point && source.history[point.index]
    const title = decision ? 'Before ' + moveNumber(decision) : 'Stockfish · depth ' + analysis.depth
    let body = 'Try ' + analysis.line[0] + '.'
    if (point && decision) {
      this.reviewAt(point.index, source)
      this.study!.scores = point.scores
      if (decision.san !== analysis.line[0] && point.loss > 50) {
        body = 'Try this position again. Reveal the line when ready.'
        this.port.table?.exercise(source, point.index, analysis.line)
        actions.push(['Retry', 'train:current'], ['Reveal', 'analyse'])
      } else body = 'A decision worth reviewing. No clear improvement found.'
    } else if (analysis.mate) {
      body = (analysis.mate > 0 ? 'Mate in ' : 'The opponent threatens mate in ') + Math.abs(analysis.mate) + '.'
    } else {
      const score = (analysis.score * (source.pos.turn === 'white' ? 1 : -1)) / 100
      body += ' White’s evaluation ' + (score > 0 ? '+' : '') + score.toFixed(2) + '.'
    }
    if (this.canAsk) actions.push(['Why?', 'explain-engine'])
    actions.push(['Back', 'resume'])
    if (actions[0]?.[1] === 'train:current') {
      this.latest = { game: source, index: point!.index, line: analysis.line }
      this.reply(body, actions, title, { graph: point!.scores, index: point!.index })
    } else {
      this.proposed = new Study('Variation', this.board, 0, analysis.line)
      this.reply(body, actions, title, { variation: analysis.line })
    }
  }

  private latest?: { game: Game; index: number; line: string[] }

  private puzzleResult() {
    const s = this.study!
    if (markAttempt(s)) {
      s.record = copyBoard(s.game)
      s.index = s.length
      this.displayStudy()
    } else {
      s.go(s.length)
      this.show(
        line(
          'Puzzle',
          s.exercise ? 'That differs from the line. Try again.' : 'That leaves an escape. Try another move.',
          [
            ['Hint', 'hint'],
            ['Return', 'home'],
          ]
        )
      )
    }
  }

  pressing?: string

  cancelPress() {
    this.pressing = this.state.pressed = undefined
    this.endHold()
  }

  pointer(x: number, y: number, action: 'press' | 'move' | 'release') {
    if (action !== 'press' && !this.pressing) return
    const id = this.panel.hit(x, y)
    if (action === 'press') {
      if (id === 'focus' || id === 'graph') return this.click(x, y)
      this.pressing = id
      if (id?.startsWith('ply:')) this.startHold(Number(id.slice(4)))
    }
    if (action === 'move' && this.held && id?.startsWith('ply:')) {
      const strip = this.held.line
      this.pressing = id
      strip.go(strip.start + Number(id.slice(4)))
    }
    const pressed = this.pressing === id ? id : undefined
    if (action === 'release') {
      const previewed = this.held && Date.now() - this.held.at >= 230
      this.cancelPress()
      if (pressed && !previewed) this.action(pressed)
    } else {
      if (pressed === this.state.pressed) return
      this.state.pressed = pressed
    }
    this.port.draw()
  }

  click(x: number, y: number) {
    const id = this.panel.hit(x, y)
    if (id === 'focus') {
      this.state.focus = -1
      this.port.post({ type: 'focus' })
    } else if (id === 'graph' && this.study?.kind === 'Review') {
      const hit = this.panel.hits.find((h) => h.id === id)!
      this.study.go(Math.floor(((x - hit.x) / hit.w) * this.study.scores.length))
      this.displayStudy()
    } else if (id) this.action(id)
  }

  private explain(question = 'Why?') {
    const s = this.study
    if (!s || isLive(this.port.game())) return
    const entry = s.game.history.at(-1)
    const actions: Action[] = entry
      ? [
          ['Try instead', 'alternative'],
          ['Back', 'resume'],
        ]
      : [['Back', 'resume']]
    if (s.mate) {
      this.proposed = new Study('Variation', s.game, 0, [s.mate.san])
      this.reply(s.mate.reason, actions, 'Mate in one', { variation: this.proposed.line, question })
    } else if (s.solved) {
      this.reply(
        'The king is in check and has no legal reply.',
        [
          ['One move back', 'prev'],
          ['Back', 'resume'],
        ],
        'Checkmate'
      )
    } else if (!this.canAsk) {
      this.action('hint')
    } else {
      void this.ask(question === 'Why?' && entry ? 'Why did ' + moveNumber(entry) + ' matter?' : question)
    }
  }

  action(id: string): void {
    if (id === 'close') return this.toggle(false)
    if (id.startsWith('example:')) {
      if (!this.state.draft) this.port.post({ type: 'compose', text: id.slice(8) })
      return
    }
    if (id === 'stop-mic' || id === 'cpu-model' || id === 'gpu-model') {
      if (!this.setup && id !== 'stop-mic') return
      this.voiceSetup()
      this.port.post(id === 'stop-mic' ? { type: 'stop-mic' } : { type: 'download', cpu: id === 'cpu-model' })
      return
    }
    if (this.setup && id === 'send' && this.state.draft.trim()) this.action('stop-mic')
    const g = this.port.game()
    if (this.state.busy && !['sound', 'speech', 'mic', 'listen', 'send', 'focus'].includes(id)) this.stop()
    if (id === 'send') {
      if (this.state.draft.trim()) this.submit(this.state.draft)
      else if (this.state.busy) {
        this.stop()
        this.announce()
      } else this.port.post({ type: 'focus' })
    } else if (id === 'focus') this.port.post({ type: 'focus' })
    else if (id === 'audio-settings') {
      this.toggle(true)
      if (this.port.native)
        return this.show(
          line('Sound', 'Spoken replies use a local voice.', [
            [this.state.sounds ? 'Mute effects' : 'Enable effects', 'sound'],
            [this.state.speech ? 'Mute voice' : 'Speak replies', 'speech'],
            ['Back', 'resume'],
          ])
        )
      this.show(
        line('Voice', 'Mic takes one turn. Listen stays on. Voice input uses a local model.', [
          ['Mic', 'mic'],
          ['Listen', 'listen'],
          [this.state.speech ? 'Mute' : 'Speak', 'speech'],
          ['Back', 'resume'],
        ])
      )
    } else if (id === 'mic' || id === 'listen') this.port.post({ type: 'microphone', continuous: id === 'listen' })
    else if (id === 'speech' || id === 'sound') {
      const key = id === 'speech' ? 'speech' : 'sounds'
      this.state[key] = !this.state[key]
      this.port.post({ type: 'audio', sounds: this.state.sounds, speech: this.state.speech })
      if (this.current.title === 'Voice' || this.current.title === 'Sound') return this.action('audio-settings')
      this.port.draw()
    } else if (id === 'more') {
      this.state.page = (this.state.page + 1) % this.panel.pages
      this.port.draw()
    } else if (id === 'home') this.home()
    else if (id === 'resume') this.study ? this.displayStudy() : this.home()
    else if (id === 'back') this.back()
    else if (id === 'details') {
      this.state.details = !this.state.details
      this.port.draw()
    } else if (id === 'history') {
      this.cursor = this.log.length
      this.history(-1)
    } else if (id === 'earlier' || id === 'later') this.history(id === 'earlier' ? -1 : 1)
    else if (id === 'record' || id === 'lobby') this.port.command(id === 'record' ? 'h' : 'g')
    else if (id === 'flip') this.port.command('f')
    else if (id === 'cancel') this.submit('cancel')
    else if (id.startsWith('choice:')) {
      const entry = this.choices[Number(id.slice(7))]
      if (entry && revision(this.board) === this.choiceBoard) this.play(entry)
    } else if (isLive(g)) this.home()
    else if (id.startsWith('offer:')) {
      const control = controlFor(id.slice(6))
      if (!control) return
      const key = control[1]
      if (key === 'audio-settings') this.action(key)
      else this.port.command(key)
    } else if (id === 'why') this.explain()
    else if (id.startsWith('review:')) this.reviewAt(Number(id.slice(7)), this.study?.record)
    else if (id === 'replay') this.port.command('replay')
    else if (id === 'play-from-here' && this.port.playFromHere && this.study && this.board.canSelect()) {
      const source = this.study
      this.port.playFromHere(copyBoard(this.board))
      if (this.study === source) this.home()
    } else if (id.startsWith('ply:')) {
      const study = this.proposed ?? this.study
      const index = Number(id.slice(4))
      if (study?.kind !== 'Variation' || !Number.isInteger(index) || index < 1 || index > study.line.length) return
      if (this.proposed) return this.fork(study, study.start + index)
      study.go(study.start + index)
      this.displayStudy()
    } else if (id === 'practice') this.practice()
    else if (id === 'analyse' || id === 'turn') void this.analyse(id === 'turn')
    else if (id === 'explain-engine')
      void this.ask('Explain the best checked line here in one sentence. Let me try it.')
    else if (id === 'save-line' && this.study?.kind === 'Variation') {
      const root = this.forks.findLast((f) => f.study?.kind === 'Review')?.study
      const saved = root && this.port.table?.variation(root.record, this.study.start, this.study.line)
      this.reply(saved ? 'Variation saved.' : 'Start a different line at a recorded move.', [['Back', 'resume']])
    } else if (id === 'branches' && this.study && this.port.table) {
      const lines = alternatives(this.port.table.itemFor(this.study.record), this.study.index)
      this.show(
        line(
          'Variations',
          'Choose a line to try.',
          lines.slice(0, 5).map((m, i) => [m[0], 'branch:' + i])
        )
      )
    } else if (id.startsWith('branch:') && this.study && this.port.table) {
      const branch = alternatives(this.port.table.itemFor(this.study.record), this.study.index)[+id.slice(7)]
      if (branch) this.fork(new Study('Variation', this.board, 0, branch.slice(0, 6)))
    } else if (id === 'lessons') {
      this.show(
        line(
          'Lessons',
          'Choose an opening.',
          lessonsByOpening.map((_, i) => [['Sicilian', 'Italian', 'Gambit', 'Caro-Kann', 'French'][i], 'lesson:' + i])
        )
      )
    } else if (id.startsWith('lesson:')) this.preview('Sicilian', +id.slice(7))
    else if (id === 'repertoire' || id === 'retry') this.practiceGame(id === 'retry')
    else if (id.startsWith('next:')) this.practiceGame(id === 'next:retry', this.trainingIndex + 1)
    else if (id === 'train:current' && this.latest) {
      const { game, index, line } = this.latest
      const next = drill(game, index, line, 'Find the improvement.')
      if (next) this.fork(next)
    } else if (id.startsWith('train:')) this.train(id.slice(6))
    else if (id === 'clock' && g.mode !== 'FICS') {
      this.show(
        line('Local clock', 'Starts after the first move. Choose a clock before play.', [
          ['2+1', 'clock:2+1'],
          ['3+2', 'clock:3+2'],
          ['5+0', 'clock:5+0'],
          ['Off', 'clock:off'],
        ])
      )
    } else if (id.startsWith('clock:') && g.mode !== 'FICS') {
      if (g.history.length || this.study) return void this.reply('Choose a clock at the start of a local game.')
      g.setClock(id === 'clock:off' ? undefined : id.slice(6))
      this.port.sync(g.history.at(-1))
      this.reply(g.timeControl ? 'Local clock set to ' + g.timeControl + '.' : 'Local clock off.', [['Back', 'home']])
    } else if (id === 'study') {
      this.study = undefined
      this.forks = []
      this.show(line('Study', 'Review a game, learn an opening or find mate.', studyActions))
    } else if (id === 'daily') this.daily()
    else if (id === 'puzzle') this.preview('Puzzle')
    else if (id === 'review') this.preview('Review')
    else if (id === 'lesson') this.preview('Sicilian')
    else if (id === 'variation' || id === 'alternative') {
      const last = this.board.history.at(-1)
      if (id === 'alternative' && last) {
        const before = copyBoard(this.board, this.board.history.length - 1)
        this.fork(new Study('Variation', before, 0, []))
        this.show(
          line('Instead of ' + moveNumber(last), 'Play a different move on the board or type it here.', [
            ['Hint', 'hint'],
            ['Back', 'back'],
          ])
        )
      } else this.preview('Variation')
    } else if (id === 'prev' || id === 'next') {
      if (!this.study || this.study.kind === 'Puzzle') return
      this.study.go(this.study.index + (id === 'prev' ? -1 : 1))
      this.displayStudy()
    } else if (id === 'hint') {
      const game = this.board
      const exercise = this.study?.exercise
      if (exercise || (this.study?.mateInTwo && game.history.length === 0)) {
        const move = exercise ? exercise.line[exercise.ply] : firstMove(game)
        this.reply(move ? 'Try ' + move + '.' : 'Line complete.', [['Back', 'resume']])
        return
      }
      const mate = !game.status() && mateInOne(game.pos)
      if (!mate && this.port.engine && !this.study?.solved && this.study?.kind !== 'Puzzle' && !game.status())
        return void this.analyse(false)
      const move = !mate && !game.status() && computer(game.pos, 2)
      const san = mate ? mate.san : move && makeSan(game.pos, move)
      const puzzle = this.study?.kind === 'Puzzle'
      this.proposed = san && !puzzle ? new Study('Variation', game, 0, [san]) : undefined
      this.reply(
        mate
          ? 'Mate in one. ' + mate.san
          : san
            ? 'Try ' + san + '. The local engine looked two plies ahead.'
            : 'No moves remain.',
        puzzle || !san
          ? [['Back', 'resume']]
          : [
              ['Show line', 'ply:1'],
              ['Back', 'resume'],
            ],
        'Hint',
        { variation: this.proposed?.line }
      )
    } else if (id === 'opening') {
      const entry = opening(this.board)
      this.reply(
        entry ? entry[1] + '   ' + entry[0] : 'No match in the pocket opening book.',
        [
          ['Lessons', 'lessons'],
          ['Back', 'home'],
        ],
        'Opening'
      )
    } else if (id === 'settings')
      this.show(
        line('Settings', 'Choose a board or opponent.', [
          ['2D', '2D'],
          ['3D', '3D'],
          ['CPU', 'CPU'],
          ['Local', '2P'],
        ])
      )
    else if (['2D', '3D', 'CPU', '2P'].includes(id)) this.submit(id)
  }

  private play(choice: Choice): string {
    const g = this.board
    if (!g.canSelect() || (g.mode === 'CPU' && g.pos.turn === g.cpuSide)) return this.reply('Wait for your turn.')
    if (this.study && this.study.kind !== 'Puzzle') {
      this.tryMove(choice.label)
      return choice.label
    }
    const { move } = choice
    const before = g.history.at(-1)
    this.choices = []
    if (g instanceof FicsGame && g.pos.turn !== g.side) {
      g.clearInput()
      g.choose(move.from)
      g.choose(move.to)
      if (move.promotion) g.promote(move.promotion as (typeof promotions)[number])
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
    this.cancelPress()
    this.completion = undefined
    if (privateInput(input)) {
      this.unsent = this.state.draft = ''
      this.state.start = this.state.end = 0
      this.port.post({ type: 'clear-input' })
      this.port.post({ type: 'stop-mic' })
      return this.port.command('account')
    }
    if (input !== this.typed.at(-1)) this.typed.push(input)
    if (this.typed.length > 40) this.typed.shift()
    this.recall = this.typed.length
    this.unsent = ''
    this.state.draft = ''
    this.state.start = this.state.end = 0
    this.port.post({ type: 'clear-input' })
    const value = clean(input)
    const byName = this.choices.filter((c) => c.move.promotion === value || c.label.toLowerCase() === value)
    if (byName.length === 1 && revision(this.board) === this.choiceBoard) return this.play(byName[0])
    this.choices = []
    this.log.push(line('You', input))
    if (this.log.length > 40) this.log.shift()
    const g = this.port.game()
    if (value === 'stop listening') {
      this.port.post({ type: 'stop-mic' })
      return
    }
    if (
      !isLive(g) &&
      ['practice', 'analyse', 'analyze', 'turning point', 'repertoire', 'clock', 'retry'].includes(value)
    ) {
      return this.action(value === 'turning point' ? 'turn' : value === 'analyze' ? 'analyse' : value)
    }
    if (g.mode !== 'FICS' && !this.study) {
      const clock = /^clock (off|[1-9]\d?\+\d{1,2})$/.exec(value)
      if (clock) return this.action('clock:' + clock[1])
      const claim = /^claim(?: draw)?(?: (.+))?$/i.exec(input)
      if (claim) {
        const move = claim[1] ? parseSan(g.pos, claim[1]) : undefined
        if (claim[1] && (!move || !('from' in move))) return this.reply('Enter a legal move to claim a draw.')
        if (!g.claimDraw(move && 'from' in move ? move : undefined)) return this.reply('A draw cannot be claimed here.')
        this.port.sync(g.history.at(-1))
        return this.reply('Draw claimed.')
      }
    }
    if (!isLive(g) && value === 'save line') return this.action('save-line')
    const time = seekTime(input)
    if (time) {
      if (g instanceof FicsGame && (g.phase === 'playing' || g.phase === 'watching' || g.watchingPending || g.seeking))
        return this.reply('A game or search is active.')
      this.port.mode('fics', time)
      return
    }
    if (/^(?:live blitz|online|lobby)$/.test(value)) return this.port.command('g')
    if (/^(?:fics )?(?:account|ratings?|register)$/.test(value)) return this.port.command('account')
    if (value === 'open games') return this.port.command('offers')
    if (value === 'watch' || value === 'watch a game') return this.port.command('watch')
    if (value === 'stop watching') return this.port.command('stop-watch')
    if (value === 'resign' && g instanceof FicsGame && g.phase === 'playing') return this.port.command('r')
    if (value === 'both boards') return this.port.command('both')
    if (value === 'preferences') return this.port.command('prefs')
    const cpu = /^(?:play against me|play computer|cpu|computer)$/.test(value) || /^play (the )?vizier$/i.test(input)
    if (cpu || /^(?:local|over the board|2 players|2p)$/.test(value)) {
      if (g instanceof FicsGame) return this.port.command('local')
      return this.port.command(cpu ? 'player' : 'two')
    }
    const control = /^(?:switch to |show |use )?(2 ?d|3 ?d|flat|perspective)(?: board)?$/.exec(value)
    if (control) return this.port.command(/2|flat/.test(control[1]) ? '2' : '3')
    if (/^flip(?: the)?(?: board)?$/.test(value)) return this.port.command('f')
    if (/^(moves|move record)$/.test(value)) return this.port.command('h')
    if (value === 'voice' || value === 'audio') return this.action('audio-settings')
    if (/^(?:sound|voice)s? (?:on|off)$/.test(value)) {
      const audio = value.startsWith('voice') ? 'speech' : 'sounds'
      if (this.state[audio] !== value.endsWith('on')) this.action(audio === 'speech' ? 'speech' : 'sound')
      return this.reply(value)
    }
    if (value === 'cancel' || value === 'cancel premove' || value === 'cancel search') {
      this.port.command('escape')
      return this.home()
    }
    if (g.promotion) {
      if (/^(queen|rook|bishop|knight|[qrbn])$/.test(value))
        return this.port.command(value === 'knight' ? 'n' : value[0])
      return this.reply('Choose queen, rook, bishop or knight, or cancel.')
    }
    const choices = resolveMove(this.board, input)
    if (choices) return this.select(choices)
    if (isLive(g))
      return this.reply('Moves and controls only during Live Blitz.', [
        ['Lobby', 'lobby'],
        ['Flip', 'flip'],
      ])
    if (value === 'library') return this.port.command('library')
    if (value === 'save game') return this.port.command('save')
    if (value === 'export pgn') return this.port.command('export')
    if (value === 'replay' || value === 'replay finish') return this.action('replay')
    if (value === 'undo' && this.study) return this.action(this.study.kind === 'Puzzle' ? 'resume' : 'prev')
    if (value === 'new game' && g.history.length) {
      this.toggle(false)
      return this.port.command('n')
    }
    if (value === 'new game' || value === 'undo') {
      this.home()
      return this.port.command(value === 'undo' ? 'u' : 'n')
    }
    if (value === 'next' || value === 'previous') return this.action(value === 'next' ? 'next' : 'prev')
    if (value === 'back') return this.back()
    if (value === 'return' || value === 'help') return this.home()
    if (value === 'play from here') return this.action('play-from-here')
    if (this.study && value === 'why') return this.explain(input)
    if (
      ['settings', 'opening', 'hint', 'review', 'puzzle', 'daily', 'study', 'history', 'lesson', 'variation'].includes(
        value
      )
    )
      return this.action(value)
    if (value === 'alternative') return this.action('alternative')
    const instead = input.match(
      /^(?:try |what if (?:I )?(?:play(?:ed)? )?)(?:\d+\.+\s*)?([a-hKQRBNO0-8x=+#-]{2,10})(?: instead)?\??$/i
    )
    if (this.study?.kind === 'Review' && this.study.index && instead) {
      const before = copyBoard(this.board, this.board.history.length - 1)
      const options = resolveMove(before, instead[1])
      if (options?.length === 1) return this.fork(new Study('Variation', before, 0, [options[0].label]))
      return this.reply('That move cannot replace ' + moveNumber(this.board.history.at(-1)) + '.', [['Back', 'resume']])
    }
    if (!this.canAsk)
      return this.reply('Try a move, hint, review or puzzle. Start with --eve URL for online questions.', homeActions)
    void this.ask(input)
  }

  private async ask(question: string) {
    this.stop()
    if (!this.canAsk) return
    const g = this.board
    const at = revision(g)
    const request = (this.request = new AbortController())
    this.state.busy = true
    this.pending = { previous: this.current, proposed: this.proposed }
    const pending: Line = {
      ...line('The Vizier', question),
      activity: { stage: 'connecting' },
      checking: moveNumber(g.history.at(-1)),
    }
    this.show(pending)
    let activity: Activity | undefined
    const history = g.history.slice(-80)
    const original = this.port.game()
    const previous = history.at(-1)
    const check =
      this.port.engine && this.study?.kind !== 'Puzzle'
        ? await this.port.engine.search(g.pos.isEnd() && previous ? previous.pos : g.pos, {
            nodes: 18000,
            signal: request.signal,
          })
        : undefined
    if (request.signal.aborted || this.current !== pending || isLive(this.port.game()) || revision(g) !== at) return
    const alternative = previous && computer(previous.pos, 2)
    const last =
      previous && alternative
        ? { fen: makeFen(previous.pos.toSetup()), move: previous.san, suggestion: makeSan(previous.pos, alternative) }
        : undefined
    try {
      const response = await fetch(this.port.eve ?? askPath, {
        method: 'POST',
        redirect: 'error',
        headers: { accept: 'application/x-ndjson', 'content-type': 'application/json', 'x-chessduel': '1' },
        body: JSON.stringify({
          thread: this.thread,
          question,
          fen: fen(g),
          mode: g.mode === 'FICS' ? 'finished' : g.mode,
          commentary: this.state.commentary !== false,
          analysis: check?.depth
            ? {
                at: g.pos.isEnd() ? 'beforeLast' : 'displayed',
                depth: check.depth,
                line: check.line,
                score: check.score,
                mate: check.mate,
              }
            : undefined,
          last,
          record: history.map((e) => e.san),
          startFen: makeFen((history[0]?.pos ?? g.pos).toSetup()),
          view: this.port.both?.() ? 'both' : g.flat ? '2D' : '3D',
          study: this.study?.kind === 'Sicilian' ? 'Lesson' : this.study?.kind,
          lesson: this.study?.kind === 'Sicilian' ? this.study.lesson.title : undefined,
          result: g.result()?.title,
          player:
            original instanceof FicsGame
              ? original.side
              : original.mode === 'CPU'
                ? original.cpuSide === 'white'
                  ? 'black'
                  : 'white'
                : undefined,
          level: original.mode === 'CPU' ? ['Page', 'Squire', 'Knight'][original.depth - 1] : undefined,
        }),
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]),
      })
      if (response.status === 429) throw new Error('busy')
      if (!response.ok) throw new Error()
      const {
        reply,
        panel,
        san,
        line: continuation,
        candidates,
        index,
      } = await receive(response, (event) => {
        if (request.signal.aborted || this.current !== pending) return
        if (event.stage === 'checked' || event.stage === 'failed') activity = event
        pending.activity = event.stage === 'thinking' && activity ? activity : event
        this.port.draw()
      })
      if (
        request.signal.aborted ||
        isLive(this.port.game()) ||
        this.board !== g ||
        revision(g) !== at ||
        this.current !== pending
      )
        return
      if (typeof reply !== 'string' || !reply) throw new Error()
      const actions: Action[] = []
      const control = controlFor(panel)
      const reviewAt =
        panel === 'review' && index !== undefined && Number.isInteger(index) && index >= 0 && index <= history.length
          ? g.history.length - history.length + index
          : undefined
      if (panel === 'move' && g.mode !== 'FICS' && g.canSelect() && !(g.mode === 'CPU' && g.pos.turn === g.cpuSide)) {
        const requested = new Set([san, ...(Array.isArray(candidates) ? candidates.slice(0, 3) : [])])
        this.choices = []
        // Resolve canonical SAN only. The assistant cannot make a move,
        // type an arbitrary command or silently choose an underpromotion.
        for (const move of moves(g.pos)) {
          const label = makeSan(g.pos, move)
          if (requested.has(label)) this.choices.push({ label, move })
        }
        this.choices.sort((a, b) => [...requested].indexOf(a.label) - [...requested].indexOf(b.label))
        this.choices = this.choices.slice(0, 3)
        this.choices.forEach(({ label }, i) => actions.push([(this.study ? 'Try ' : 'Play ') + label, 'choice:' + i]))
      } else if (reviewAt !== undefined) {
        actions.push([reviewAt ? 'After ' + moveNumber(g.history[reviewAt - 1]) : 'Start', 'review:' + reviewAt])
      } else if (control) actions.push([control[0], 'offer:' + panel])
      else if (['review', 'hint', 'puzzle', 'lesson', 'opening', 'settings'].includes(panel))
        actions.push([panel[0].toUpperCase() + panel.slice(1), panel])
      this.proposed = undefined
      const candidate = continuation?.length
        ? continuation
        : panel === 'move' && san && !candidates?.length
          ? [san]
          : []
      if (
        Array.isArray(candidate) &&
        candidate.length >= 1 &&
        candidate.length <= 6 &&
        candidate.every((m) => typeof m === 'string' && /^[a-hKQRBN0-8Ox=+#-]{2,10}$/.test(m))
      ) {
        const base = reviewAt === undefined ? g : copyBoard(g, reviewAt)
        try {
          const proposed = new Study('Variation', base, 0, candidate)
          if (proposed.line.every((san, i) => candidate[i] === san)) this.proposed = proposed
        } catch {
          /* Discard the whole strip on a single illegal ply. */
        }
        if (this.proposed) actions.push(['Step', 'ply:1'])
      }
      if (this.study?.kind === 'Review' && this.study.index) actions.push(['Try instead', 'alternative'])
      if (!actions.length && !this.study) actions.push(['Hint', 'hint'], ['Review', 'review'], ['History', 'history'])
      actions.push(['Back', 'resume'])
      const variation = this.proposed?.line
      const title = this.study ? moveNumber(g.history.at(-1)) : 'The Vizier'
      return this.reply(reply.slice(0, 400), actions, title, { question, activity, variation })
    } catch (error) {
      if (!request.signal.aborted && this.current === pending && this.board === g && revision(g) === at)
        this.reply(
          error instanceof Error && error.message === 'busy'
            ? 'Too many questions. Try again in a minute.'
            : 'The Vizier is unavailable. Moves and local study still work.',
          this.study
            ? [
                ['Hint', 'hint'],
                ['Back', 'resume'],
              ]
            : studyActions
        )
    } finally {
      if (this.request === request) {
        this.request = undefined
        this.pending = undefined
        this.state.busy = false
        this.port.draw()
      }
    }
  }

  async askFromTool(question: unknown) {
    if (isLive(this.port.game()) || typeof question !== 'string' || !question.trim() || question.length > 400)
      return { error: 'Ask a short question about the local game.' }
    if (privateInput(question)) return { error: 'Use FICS Account to sign in.' }
    this.toggle(true)
    this.log.push(line('You', question))
    const answer = await this.ask(question)
    return answer ? { answer } : { error: 'No answer available.' }
  }

  tool(name: string, args: Record<string, unknown>) {
    const g = this.port.game()
    if (isLive(g)) return { error: 'WebMCP is paused for Live Blitz.' }
    if (name === 'chess_ask') return this.askFromTool(args.question)
    if (name === 'chess_view' && ['2d', '3d', 'flip'].includes(String(args.view))) {
      this.port.command(args.view === 'flip' ? 'f' : args.view === '2d' ? '2' : '3')
    } else if (name === 'chess_move' && typeof args.move === 'string' && args.move.length <= 40) {
      if (
        this.study ||
        g.promotion ||
        g.mode === 'FICS' ||
        g.status() ||
        (g.mode === 'CPU' && g.pos.turn === g.cpuSide)
      )
        return { error: 'Cannot move now.' }
      if (args.position !== fen(g)) return { error: 'Read the current position first.' }
      const options = resolveMove(g, args.move)
      if (options?.length !== 1) return { error: 'Illegal or ambiguous move.', choices: options?.map((c) => c.label) }
      this.play(options[0])
      if (this.open) {
        this.current.tool = 'WebMCP   ·   Played ' + options[0].label
        this.port.draw()
      }
    } else if (
      name === 'chess_study' &&
      typeof args.topic === 'string' &&
      ['review', 'opening', 'hint', 'lesson', 'puzzle', 'home'].includes(args.topic)
    ) {
      this.toggle(true)
      this.action(args.topic)
      if (!this.current.graph) {
        this.current.footer = undefined
        this.current.tool = 'WebMCP   ·   Chess study'
      }
      this.port.draw()
      return { message: this.current.body, position: fen(this.board) }
    } else if (name !== 'chess_position') return { error: 'Unknown request.' }
    return {
      position: fen(g),
      mode: g.mode,
      turn: g.pos.turn,
      result: g.result(),
      view: g.flat ? '2d' : '3d',
      flipped: g.flip,
      moves: g.history.map((e) => e.san),
      legal: g.status() ? [] : moves(g.pos).map((m) => makeSan(g.pos, m)),
    }
  }
}
