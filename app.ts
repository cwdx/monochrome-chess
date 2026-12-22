import { playerSkill } from './engine.ts'
import { type Table, canChangeAccount } from './table.ts'
import { notesFor, exportPGN, finishLink, loadGame } from './library.ts'
import { skipIntroAt, introDuration, introTick, paintIntroRGBA, splashDuration } from './intro.ts'
import { Replay } from './replay.ts'
import { markings, notice } from './overlays.ts'
import { drawFlat } from './flat.ts'
import { titleBar, zoomBox } from './mac.ts'
import { isLive } from './companion/commands.ts'
import type { Desk } from './companion/desk.ts'
import { arrange, paired, contains, fitImage, logical, type Layout } from './layout.ts'
import { DeskWindow } from './desktop.ts'
import { RecordPanel } from './record.ts'
import { createImage, drawImage, updateImage, runApp, type AppOptions, type Frame } from 'tui'
import { Game, computer, promotions } from './game.ts'
import { sequence, type Sequence } from './animation.ts'
import { H, W, classic, type Extent, center, flatHit, hit, orient } from './projection.ts'
import { Surface, CLEAR } from './ink.ts'
import { Scene } from './scene.ts'
import { MenuBar } from './menu.ts'
import { FicsGame, blitzControls, isBlitzControl } from './fics-game.ts'
import type { DragPreview } from './board-input.ts'

type Host = {
  desk: Desk
  table: Table
  onChanges: () => void
  initialView?: Extent
  onLayout?: (frame: Layout) => void
}

function viewport(f: Frame, { width, height }: Extent = classic) {
  const { columns, rows } = f.rect
  const aspect = f.graphics && f.cellSize ? f.cellSize.height / f.cellSize.width : 2
  const w = Math.min(297, columns, Math.round((rows * aspect * width) / height))
  const h = Math.min(297, rows, Math.round((w * height) / width / aspect))
  return { x: (columns - w) >> 1, y: (rows - h) >> 1, columns: w, rows: h }
}

export function options({ desk, table, onChanges, onLayout, initialView = classic }: Host) {
  const g = desk.port.game()
  const onMode = desk.port.mode
  const fics = g instanceof FicsGame ? g : undefined
  if (fics) fics.rivals = table.rivals
  let scene = new Scene()
  let screen = initialView
  let frame: Layout = { ...classic, board: classic, scale: 1 }
  let record: RecordPanel | undefined
  let overlay: Surface | undefined
  let windowFrame: DeskWindow | undefined
  const compose = (s: Surface, x = 0, y = 0) => {
    if (frame.scale === 2) s.doubleInto(rgba, frame.width, x, y)
    else s.rgba(rgba, frame.width, x, y)
  }
  let sizeChanged = true,
    flat = g.flat
  const terminal = table.native
  const menu = terminal?.menu ?? new MenuBar(table)
  let textMode = false
  let heldSquare: { square: number; again: boolean } | undefined
  let replay: Replay | undefined
  let introStart: number | undefined
  let introFrame: number | undefined
  let second: Surface | undefined
  let modal: boolean | undefined
  let quipEnd = 0
  let lastQuip = ''
  let transition = false
  let transient = 0
  let secondPress = false
  let diagramButton: '2' | '3' | undefined
  let livePhase: FicsGame['phase'] | undefined
  if (fics && !fics.interrupted && fics.phase !== 'playing' && fics.phase !== 'watching') {
    menu.sheet = table.invitation ? 'incoming' : (table.onConnect ?? 'lobby')
    table.onConnect = undefined
  }
  let seenResult: ReturnType<Game['result']>
  let resultShown = false
  let rgba = new Uint8Array(W * H * 4)
  const image = createImage(rgba, W, H)
  let cursor = false,
    dirty = true,
    minute = -1
  let redraw = () => {},
    quit = () => {}
  let press: { from: number; x: number; y: number; tapAgain: boolean } | undefined
  let drag: DragPreview | undefined
  // A drop has already travelled to its destination. Keep a display-only
  // position while choosing a promotion or waiting for the server to echo it.
  let dropped: Game | undefined
  function previewDrop(move: Game['history'][number]['move']) {
    const copy = new Game()
    copy.pos = g.pos.clone()
    copy.pos.play(move)
    if (g.promotion) copy.pos.board.set(move.to, { role: 'pawn', color: g.pos.turn })
    dropped = copy
  }
  const cancelDrag = () => {
    press = drag = undefined
    secondPress = false
    diagramButton = undefined
  }
  function redrawInput() {
    dirty = true
    redraw()
  }
  let motion: Sequence | undefined,
    startAt: number | undefined,
    lastFrame = -1
  let shownClocks: string | undefined
  let shownPanel = 0
  let cpuAt: number | undefined
  let thinking: AbortController | undefined

  function openingInput(k: string) {
    if (table.opening === 'off') return false
    if (table.opening === 'wait' && k !== 'escape') {
      table.opening = 'play'
      introStart = undefined
    } else {
      table.opening = 'off'
      table.post({ type: 'intro', event: 'skip' })
    }
    redrawInput()
    return true
  }

  function command(k: string) {
    if (!k || openingInput(k)) return
    cancelDrag()
    if (replay) {
      if (replay.key(k)) return
      replay = undefined
      lastFrame = -1
      if (g.result() && !desk.study) menu.sheet = 'result'
      return
    }
    const p = table.prefs
    const study = desk.study
    const source = study?.record ?? g
    const locked = isLive(g)
    const listing = menu.sheet === 'offers' || menu.sheet === 'watch'
    if (listing && k === 'p') k = 'players'
    if (fics && (k === 'players' || k === 'stored')) {
      if (!fics.seeking && !fics.watchingPending && menu.directory.open(fics, k, listing ? menu.offers : undefined)) {
        menu.directoryBack = menu.sheet
        menu.sheet = k
      }
      return
    }
    if (fics && (menu.sheet === 'players' || menu.sheet === 'stored')) {
      if (['enter', 'escape', 'dismiss'].includes(k)) {
        const back = menu.directoryBack
        menu.close()
        menu.sheet = back
      } else if (menu.directory.command(fics, menu.sheet, k)) menu.sheet = 'lobby'
      return
    }
    if (fics?.phase === 'watching') {
      if (!menu.sheet && menu.open < 0) {
        if (k === 'left') k = 'rewind'
        if (k === 'right') k = 'forward'
        if (k === 'end' || (k === 'escape' && fics.paused)) k = 'jump-live'
      }
      if (k === 'rewind' || k === 'forward' || k === 'jump-live' || k.startsWith('ply:')) {
        const target =
          k === 'jump-live'
            ? fics.history.length
            : k.startsWith('ply:')
              ? Number(k.slice(4))
              : fics.watchIndex + (k === 'rewind' ? -1 : 1)
        fics.jump(target)
        menu.close()
        return
      }
    }
    if (fics && (menu.sheet === 'offers' || menu.sheet === 'watch')) {
      const next = menu.offers.command(fics, k, menu.sheet === 'watch')
      if (next === 'lobby') menu.sheet = 'lobby'
      else if (next === 'dismiss') menu.close()
      return
    }
    if (menu.sheet === 'incoming' && fics) {
      if (!['accept', 'decline', 'escape', 'enter'].includes(k)) return
      const invitation = table.invitation
      table.invitation = undefined
      if (invitation) {
        if (k === 'accept') fics.challenge(invitation.name, invitation.control)
      } else fics.answerChallenge(k === 'accept')
      menu.sheet = 'lobby'
      return
    }
    if (k === 'escape') {
      if (menu.open < 0 && !menu.sheet && study) {
        desk.key('escape')
        return
      }
      if (!menu.sheet || menu.sheet === 'lobby') fics?.cancelSeek()
      g.clearInput()
      if (!fics?.awaitingMove) dropped = undefined
      menu.close()
      cursor = false
      motion = undefined
      table.notice = ''
      return
    }
    if (g.promotion) {
      if (k === 'left' || k === 'right') {
        menu.role = (menu.role + (k === 'left' ? 3 : 1)) % promotions.length
        return
      }
      const promotion = promotions[k === 'enter' ? menu.role : k.length === 1 ? 'qrbn'.indexOf(k) : -1]
      if (promotion) {
        const previous = g.history.at(-1)
        const move = { ...g.promotion, promotion }
        g.promote(promotion)
        menu.close()
        if (dropped) {
          if (fics?.awaitingMove) previewDrop(move)
          else dropped = undefined
        } else if (previous !== g.history.at(-1)) begin()
      }
      return
    }
    if (k === 'dismiss') {
      menu.close()
      return
    }
    if (menu.sheet === 'result' && fics?.interrupted) {
      // Never relax the live guard to inspect a disconnected position. Transfer
      // a checked copy into the local study and keep the local game intact.
      if (k === 'review') {
        table.reviewAfterDisconnect = loadGame(table.itemFor(g))
        onMode('otb')
        return
      }
      if (k === 'export') {
        table.post({ type: 'pgn', text: exportPGN(table.itemFor(g)) })
        return
      }
      if (k === 'replay' && g.history.length) {
        menu.close()
        replay = new Replay(g, table)
        return
      }
    }
    if (menu.sheet === 'prefs') {
      if (k === 'enter') {
        menu.close()
        return
      }
      if (k === 'quiet') {
        p.intro = p.music = p.motion = p.ticks = p.commentary = g.battle = false
        if (desk.state.sounds) desk.action('sound')
        if (desk.state.speech) desk.action('speech')
        desk.state.commentary = false
        table.notice = ''
        motion = undefined
        return
      }
      if (k === 'sound' || k === 'speech') {
        desk.action(k)
        return
      }
      if (k === 'intro-pref') {
        p.intro = !p.intro
        return
      }
      if (k === 'info-pref') {
        p.info = !p.info
        return
      }
      if (k === 'audio-settings') {
        menu.close()
        desk.toggle(true)
        desk.action(k)
        return
      }
      if (k === 'b') {
        g.battle = !g.battle
        return
      }
      if (!['intro', 'music', 'ticks', 'motion', 'markers', 'commentary'].includes(k)) return
    }
    if (k === 'music' || k === 'ticks' || k === 'motion' || k === 'markers' || k === 'commentary') {
      p[k] = !p[k]
      if (!p.motion) motion = undefined
      desk.state.commentary = p.commentary
      table.notice = ''
      return
    }
    if (k === 'intro' && !locked) {
      menu.close()
      motion = undefined
      table.opening = 'play'
      introStart = undefined
      return
    }
    if (k === 'honours' && p.commentary) {
      menu.sheet = 'honours'
      return
    }
    if (k === 'prefs' || k === '?' || k === 'info' || k === 'opponent') {
      menu.sheet = k === '?' ? 'help' : k
      return
    }
    if (k === 'debrief' && !locked && desk.canAsk && g.result()) {
      menu.close()
      void desk.askFromTool(
        'Review this game. Show one decision that mattered and a better alternative if there is one.'
      )
      return
    }
    if (k === 'desk' || k === '/') {
      menu.close()
      desk.toggle()
      return
    }
    if ((k === 'leave' || k === 'resign') && fics && (menu.sheet === 'leave' || menu.sheet === 'resign')) {
      fics.resign()
      menu.close()
      if (k === 'leave') onMode('otb')
      return
    }
    if (menu.sheet === 'leave' || menu.sheet === 'resign') {
      if (k === 'enter') menu.close()
      return
    }
    if (k === 'a' || k === 'account') {
      if (study) desk.action('home')
      menu.close()
      if (fics) menu.sheet = 'account'
      else {
        table.onConnect = 'account'
        onMode('fics')
      }
      return
    }
    if (fics && (menu.sheet === 'account' || (menu.sheet === 'lobby' && k === 'login'))) {
      const change = canChangeAccount(fics)
      if (k === 'enter') k = !fics.registered && change ? 'login' : 'g'
      if (k === 'g' && !fics.needsLogin) menu.sheet = 'lobby'
      if (change && (k === 'register' || k === 'login' || k === 'logout')) table.post({ type: 'account', action: k })
      return
    }
    if (k === 'local' && fics) {
      menu.close()
      if (fics.phase === 'playing') menu.sheet = 'leave'
      else {
        fics.cancelSeek()
        onMode('otb')
      }
      return
    }
    if (k === 'r' && fics?.phase === 'playing') {
      menu.sheet = 'resign'
      return
    }
    if (k === 'draw' && fics) {
      fics.offerDraw()
      menu.close()
      return
    }
    if (k === 'stop-watch' && fics) {
      fics.stopWatching()
      menu.sheet = 'lobby'
      return
    }
    if (k === 'rematch' && fics) {
      if (fics.rematch()) menu.sheet = 'lobby'
      return
    }
    if (k === 'invite-link' && fics?.guest) {
      table.post({ type: 'share', hash: '#challenge=' + fics.guest + ',' + encodeURIComponent(fics.control) })
      menu.sheet = 'lobby'
      return
    }
    if (k === 'g' || k === 'offers' || k === 'watch' || k === 'invite') {
      if (study) desk.action('home')
      menu.close()
      if (fics) {
        menu.sheet = k === 'g' || fics.phase === 'playing' || fics.phase === 'watching' ? 'lobby' : k
        if (fics.needsLogin) menu.sheet = 'account'
        if (menu.sheet === 'watch') fics.listGames()
      } else {
        table.onConnect = k === 'g' ? undefined : k
        onMode('fics')
      }
      return
    }
    if (fics && (menu.sheet === 'lobby' || k === 'o')) {
      if (fics.needsLogin) {
        menu.sheet = 'account'
        return
      }
      if (k === 'rated' && fics.registered && canChangeAccount(fics)) fics.rated = !fics.rated
      if (k === 'left' || k === 'right')
        k = blitzControls[(blitzControls.indexOf(fics.control) + (k === 'left' ? 3 : 1)) % 4]
      if (isBlitzControl(k) && !fics.seeking && fics.phase !== 'playing' && fics.phase !== 'watching') fics.control = k
      if (k === 'o' || k === 'enter') {
        if (fics.seeking) fics.cancelSeek()
        else if (fics.phase === 'playing' || fics.phase === 'watching') menu.close()
        else fics.seek()
      }
      return
    }
    if (menu.sheet === 'result' && (k === 'again' || k === 'enter')) {
      menu.close()
      if (fics) {
        menu.sheet = 'lobby'
        if (fics.needsLogin) menu.sheet = 'account'
        else if (fics.side && !fics.interrupted) fics.seek()
      } else {
        g.reset()
        motion = cpuAt = undefined
      }
      return
    }
    if (menu.sheet === 'player') {
      if (k === 'white' || k === 'black' || k === 'random') {
        menu.side = k
        return
      }
      if (['p', 's', 'k'].includes(k)) {
        menu.strength = 'psk'.indexOf(k) + 1
        return
      }
      if (k !== 'enter' && k !== 'start-cpu') return
      if (g.history.length) table.save(g)
      motion = cpuAt = undefined
      menu.close()
      if (study) desk.action('home')
      g.reset()
      g.mode = 'CPU'
      g.depth = menu.strength
      g.cpuSide = (menu.side === 'random' ? Math.random() < 0.5 : menu.side === 'black') ? 'white' : 'black'
      g.flip = g.cpuSide === 'white'
      return
    }
    if (k === 'two' && !fics) {
      if (study) desk.action('home')
      g.mode = '2P'
      g.clearInput()
      menu.close()
      return
    }
    if (k === 'player' && !fics) {
      menu.side = g.cpuSide === 'white' ? 'black' : 'white'
      menu.strength = g.depth
      menu.sheet = 'player'
      return
    }
    if (k === 'h') {
      p.record = true
      menu.sheet = 'record'
      return
    }
    if (k === 'hide-record') {
      p.record = false
      return
    }
    if (k === 'earlier' || k === 'later') {
      menu.scrollRecord(k === 'earlier', source.history.length)
      return
    }
    if (k === 'both') {
      p.both = !p.both
      sizeChanged = true
      motion = undefined
      menu.close()
      return
    }
    if (!locked) {
      if (k === 'claim' && !fics && !study) {
        menu.close()
        g.claimDraw()
        return
      }
      if (k === 'practice' || k === 'turn' || k === 'clock') {
        menu.close()
        desk.toggle(true)
        desk.action(k)
        return
      }
      if (k === 'library') {
        menu.sheet = 'library'
        return
      }
      if (k === 'export' || k === 'save' || k === 'note' || k === 'share' || k === 'import') {
        menu.close()
        if (k === 'save') {
          table.save(source)
          menu.sheet = 'library'
        }
        if (k === 'note')
          table.post({
            type: 'note',
            text: notesFor(table.itemFor(source))[study?.index ?? source.history.length] ?? '',
          })
        if (k === 'export') table.post({ type: 'pgn', text: exportPGN(table.itemFor(source)) })
        if (k === 'import') table.post({ type: 'import' })
        if (k === 'share') {
          const hash = finishLink(source)
          if (hash) table.post({ type: 'share', hash })
        }
        return
      }
      if (k === 'gallery' || (k === 'replay' && source.history.length)) {
        menu.close()
        motion = undefined
        replay = new Replay(source, table, g.battle, k === 'gallery')
        return
      }
      if (k === 'daily') {
        menu.close()
        desk.daily()
        return
      }
      if (k === 'play-here') {
        menu.close()
        desk.action('play-from-here')
        return
      }
      if (k === 'home') {
        menu.close()
        desk.action('home')
        return
      }
      if (k === 'review' || k.startsWith('ply:')) {
        const ply =
          k === 'review' ? Math.max(0, source.history.length - (source.pos.isCheckmate() ? 1 : 0)) : Number(k.slice(4))
        menu.close()
        motion = undefined
        desk.reviewAt(ply, source)
        return
      }
      if (menu.sheet === 'library') {
        const item = table.entries[table.selected]
        if (!item) return
        if (k === 'older' || k === 'newer' || k === 'left' || k === 'right')
          table.selected = Math.max(
            0,
            Math.min(table.entries.length - 1, table.selected + (['older', 'right'].includes(k) ? 1 : -1))
          )
        if (k === 'star') {
          item.star = !item.star
          table.entries.sort((a, b) => +b.star - +a.star)
          table.selected = table.entries.indexOf(item)
          table.persist()
        }
        if (k === 'export-saved') table.post({ type: 'pgn', text: exportPGN(item) })
        if (['open-record', 'replay-saved', 'enter'].includes(k)) {
          const saved = loadGame(item)
          menu.close()
          if (saved) {
            if (k === 'replay-saved') replay = new Replay(saved, table, g.battle)
            else desk.reviewAt(item.ply, saved)
          }
        }
        return
      }
    }
    if (menu.sheet === 'new' && k === 'enter') k = 'confirm'
    if (menu.sheet && k !== 'confirm') {
      if (k === 'enter') menu.close()
      return
    }
    menu.close()
    if (k === 'q' && (terminal || typeof self === 'undefined')) {
      quit()
      return
    }
    if (fics && ['u', 'n', 'confirm', 'm', 'l', 'p', 's', 'k'].includes(k)) return
    if (study && (k === 'left' || k === 'right')) {
      desk.action(k === 'left' ? 'prev' : 'next')
      return
    }
    if (study && !['f', 'v', '2', '3', 'b', 'n', 'confirm'].includes(k)) return
    if (k === 'u' || k === 'n' || k === 'confirm') {
      if (k === 'n' && g.history.length) {
        menu.sheet = 'new'
        return
      }
      if (k === 'u') g.undo()
      else {
        if (study) desk.action('home')
        g.reset()
      }
      motion = cpuAt = undefined
      cursor = false
    } else if (k === '?') menu.sheet = 'help'
    else if (k === 'h') menu.sheet = 'record'
    else if (k === 'm') {
      g.mode = g.mode === 'CPU' ? '2P' : 'CPU'
      g.selected = undefined
    } else if (k === 'l') g.depth = (g.depth % 3) + 1
    else if (k === '2' || k === '3' || k === 'v') {
      const flat = k === 'v' ? !g.flat : k === '2'
      // The move is already committed. A change of board finishes its playback.
      if (table.prefs.both) {
        table.prefs.both = false
        sizeChanged = true
      }
      if (g.flat !== flat) {
        g.flat = flat
        motion = undefined
      }
    } else if (['p', 's', 'k'].includes(k)) g.depth = 'psk'.indexOf(k) + 1
    else if (k === 'b') g.battle = !g.battle
    else if (k === 'f') g.flip = !g.flip
    else if ((!motion || g.flat || fics) && !cpuTurn() && g.canSelect()) {
      if (k === 'enter' || k === 'space') {
        cursor = true
        select(g.cursor)
      } else if (['up', 'down', 'left', 'right'].includes(k)) {
        const s = orient(g.cursor, g.flip)
        const u = (s % 8) + (k === 'right' ? 1 : k === 'left' ? -1 : 0)
        const v = (s >> 3) + (k === 'up' ? 1 : k === 'down' ? -1 : 0)
        if (u >= 0 && u < 8 && v >= 0 && v < 8) g.cursor = orient(8 * v + u, g.flip)
        cursor = true
      }
    }
  }

  function cpuTurn() {
    return g.mode === 'CPU' && g.pos.turn === g.cpuSide && !g.status()
  }

  function begin() {
    motion =
      !textMode && table.prefs.motion && !table.prefs.both && !fics && !g.timeControl
        ? sequence(g.history.at(-1)!, g.battle, g.flat)
        : undefined
    startAt = cpuAt = undefined
    lastFrame = -1
    cursor = false
  }

  function select(square: number, snap = false) {
    if (g.flat || fics) motion = undefined
    const before = g.history.length
    const from = g.selected
    g.choose(square)
    if (g.promotion) {
      menu.sheet = 'promote'
      menu.role = 0
    }
    if (
      snap &&
      from !== undefined &&
      (fics?.awaitingMove || (g.promotion && g.pos.turn === g.pos.board.get(from)?.color))
    ) {
      previewDrop({ from, to: square, promotion: g.promotion ? 'queen' : undefined })
    }
    if (before !== g.history.length) {
      if (!snap) begin()
      else if (table.prefs.motion && !g.flat && g.battle && !g.timeControl && g.history.at(-1)?.san.includes('x'))
        transient = 1
    }
  }

  function squaresAt(x: number, y: number) {
    const cell = g.flat && !second ? flatHit(x, y, scene.width, scene.height) : hit(x, y, scene)
    const floor = cell === undefined ? undefined : orient(cell, g.flip)
    const id = g.flat && !second ? -1 : scene.ids[y * scene.width + x]
    return { cell, floor, piece: id >= 0 ? id : undefined }
  }

  function dropTarget(x: number, y: number, from: number) {
    const { floor, piece } = squaresAt(x, y)
    const options = g.destinations(from)
    if (floor !== undefined && options.includes(floor)) return floor
    if (piece !== undefined && options.includes(piece) && g.isCapture(from, piece)) return piece
  }

  function pointer(x: number, y: number, action: 'press' | 'release' | 'move') {
    const px = Math.floor(x / frame.scale),
      py = Math.floor(y / frame.scale)
    if (replay) {
      const update = replay.pointer(x, y, action)
      if (update === 'exit') command('escape')
      if (update) redrawInput()
      return
    }
    if (table.opening !== 'off') {
      if (action === 'press') {
        command(table.opening === 'wait' && skipIntroAt(x, y, frame.width, frame.height) ? 'escape' : 'tap')
        transition = true
        redrawInput()
      }
      return
    }
    if (transition && action === 'release') {
      transition = false
      return
    }
    if (action === 'press') transition = false
    if (press && !contains({ x: 0, y: 0, ...frame.board }, x, y) && !secondPress) {
      if (action === 'release') {
        cancelDrag()
        redrawInput()
      }
      return
    }
    if (!press && (menu.sheet || menu.open >= 0 || menu.captured)) {
      const prev = menu.open,
        hover = menu.hover
      const key = menu.pointer(g, px, py, action)
      if (key) command(key)
      if (key || action !== 'move' || menu.captured || prev !== menu.open || hover !== menu.hover) {
        if (action !== 'move') onChanges()
        redrawInput()
      }
      return
    }
    // On a small display the diagram itself is a shortcut. Close it to
    // keep the court or zoom it to play on the flat board alone.
    const diagram = frame.second
    if (diagram && !press && !desk.pressing && !record?.pressing) {
      const onBar = contains(diagram, x, y) && y - diagram.y < (table.touch ? 32 : 22)
      const button = onBar ? (x - diagram.x < Math.max(30, menu.touchSpan * frame.scale) ? '3' : '2') : undefined
      if (action === 'press') diagramButton = button
      if (diagramButton) {
        if (action === 'release') {
          if (button === diagramButton) {
            command(button)
            onChanges()
          }
          diagramButton = undefined
        }
        redrawInput()
        return
      }
    }
    // A held move keeps its pointer until release, even over another board.
    const pane = frame.desk
    if (windowFrame && !press && !record?.pressing && !desk.pressing && windowFrame.pointer(frame, x, y, action)) {
      onLayout?.(frame)
      redrawInput()
      return
    }
    if (pane && !press && (desk.pressing || (!record?.pressing && !secondPress && contains(pane, x, y)))) {
      desk.pointer(px - pane.x / frame.scale, py - pane.y / frame.scale, action)
      return
    }
    if (!press && !secondPress && record && frame.record && (record.pressing || contains(frame.record, x, y))) {
      if (action === 'move' && !record.pressing) return
      const key = record.pointer(px - frame.record.x / frame.scale, py - frame.record.y / frame.scale, action)
      if (key) {
        command(key)
        onChanges()
      }
      redrawInput()
      return
    }
    if (frame.second && (secondPress || contains(frame.second, x, y))) {
      const r = frame.second
      const sq = contains(r, x, y) ? flatHit(x - r.x, y - r.y, r.width, r.height) : undefined
      const square = sq === undefined ? undefined : orient(sq, g.flip)
      if (action === 'press' && square !== undefined) {
        if (desk.study) desk.puzzleSquare(square)
        else if (!cpuTurn() && g.canSelect()) {
          const tapAgain = g.selected === square
          if (!tapAgain) select(square)
          if (g.selected === square && g.canPick(square)) {
            press = { from: square, x, y, tapAgain }
            secondPress = true
          }
        }
      } else if (action === 'move') {
        if (!secondPress || !press) return
        const dx = x - press.x,
          dy = y - press.y
        if (!drag && Math.hypot(dx, dy) < 8) return
        drag = { from: press.from, dx, dy, target: square }
        redrawInput()
        return
      } else if (action === 'release' && secondPress && press) {
        const { from, tapAgain } = press
        const target = square !== from || (tapAgain && !drag) ? square : undefined
        cancelDrag()
        if (target !== undefined && g.selected === from) select(target, true)
      }
      onChanges()
      redrawInput()
      return
    }
    if (x < 0 || x >= scene.width || y < 0 || y >= scene.height) {
      if (action !== 'move' && press) {
        cancelDrag()
        redrawInput()
      }
      return
    }

    // A captured drag belongs to the board, even if it crosses a menu.
    if (press && action !== 'press') {
      const { x: sx, y: sy, from, tapAgain } = press
      const farEnough = Math.hypot(x - sx, y - sy) >= 8
      if (!g.canSelect() || !g.canPick(from) || g.selected !== from) {
        cancelDrag()
        redrawInput()
        return
      }
      if (action === 'move') {
        if (!drag && !farEnough) return
        drag = { from, dx: x - sx, dy: y - sy, target: dropTarget(x, y, from) }
        redrawInput()
        return
      }
      const target = farEnough || drag ? dropTarget(x, y, from) : tapAgain ? from : undefined
      const snap = farEnough || !!drag
      cancelDrag()
      if (target !== undefined) select(target, snap)
      onChanges()
      redrawInput()
      return
    }
    if (desk.study && py >= 20) {
      if (action === 'press') {
        const { floor, piece } = squaresAt(x, y)
        const square = piece ?? floor
        if (square !== undefined) desk.puzzleSquare(square)
      }
      return
    }
    const prev = menu.open,
      hover = menu.hover
    // Never let the extra touch area below the menu steal a back-rank piece.
    const overPiece = py >= 20 && (!g.flat || !!second) && scene.ids[y * scene.width + x] >= 0
    const result = overPiece ? undefined : menu.pointer(g, px, py, action)
    if (result !== undefined) {
      if (!result && prev === menu.open && hover === menu.hover && action === 'move') return
      command(result)
    } else {
      if (action !== 'press' || (motion && !g.flat && !fics) || cpuTurn() || !g.canSelect()) return
      const { cell, floor, piece } = squaresAt(x, y)
      const options = g.selected === undefined ? [] : g.destinations(g.selected)
      let square = floor
      if (piece !== undefined && (floor === undefined || !options.includes(floor))) {
        const p = cell === undefined ? undefined : center(cell, scene)
        if (!p || floor === undefined || !g.pos.board.occupied.has(floor) || Math.hypot(x - p.x, y - p.y) > 10)
          square = piece
      }
      cursor = false
      if (square === undefined) g.clearInput()
      else if (square === g.selected) press = { from: square, x, y, tapAgain: true }
      else {
        select(square)
        if (g.selected === square && g.canPick(square)) press = { from: square, x, y, tapAgain: false }
      }
    }
    onChanges()
    redrawInput()
  }

  function view(f: Frame) {
    redraw = f.redraw
    const plain = terminal?.useText(f) ?? false
    if (plain !== textMode) {
      textMode = plain
      heldSquare = undefined
      motion = undefined
      cancelDrag()
      sizeChanged = dirty = true
    }
    if (terminal && !plain) {
      const width = f.rect.columns * (f.cellSize?.width || 8)
      const height = f.rect.rows * (f.cellSize?.height || 16)
      if (width && height && (screen.width !== width || screen.height !== height)) {
        screen = { width, height }
        sizeChanged = true
      }
    }
    if (
      !plain &&
      (sizeChanged || flat !== g.flat || !!frame.desk !== desk.open || !!frame.second !== table.prefs.both)
    ) {
      frame = table.prefs.both ? paired(screen, desk.open) : arrange(screen, g.flat, desk.open)
      second = frame.second && new Surface(frame.second.width, frame.second.height)
      desk.cancelPress()
      flat = g.flat
      sizeChanged = false
      cancelDrag()
      menu.open = menu.hover = -1
      if (scene.width !== frame.board.width || scene.height !== frame.board.height)
        scene = new Scene(frame.board.width, frame.board.height)
      const scale = frame.scale
      windowFrame = frame.desk && !table.touch && scale === 1 ? new DeskWindow(frame.desk) : undefined
      desk.state.windowTools = !!windowFrame
      // Measure targets in screen pixels, independently of the bitmap pitch.
      menu.touchSpan = table.touch
        ? Math.min(64, Math.ceil((44 * frame.width) / (fitImage(screen, frame).width * scale)))
        : 0
      // On short stacked courts a menu can extend over the diagram.
      // Only painted controls cover the board beneath the transparent layer.
      overlay =
        scale === 2
          ? new Surface(scene.width / scale, Math.max(scene.height / scale, second ? 310 : 0))
          : windowFrame
            ? new Surface(scene.width, scene.height)
            : undefined
      record = frame.record && new RecordPanel(frame.record.width / scale, frame.record.height / scale, menu.touchSpan)
      rgba = new Uint8Array(frame.width * frame.height * 4)
      onLayout?.(frame)
      dirty = true
    }
    const now = new Date()
    table.follow(g)
    if (table.notice !== lastQuip) {
      lastQuip = table.notice
      quipEnd = f.time + 3050
    }
    if (table.notice && f.time > quipEnd) {
      table.notice = lastQuip = ''
      dirty = true
    }
    if (transient === 1) transient = f.time + 155
    if (transient && f.time >= transient) {
      transient = 0
      dirty = true
    }
    if (table.opening === 'wait') {
      if (introStart === undefined) {
        introStart = f.time + splashDuration
        table.post({ type: 'intro', event: 'ready' })
      } else if (f.time >= introStart) {
        table.opening = 'play'
        introStart = undefined
      }
    }
    if (table.opening === 'play' && introStart === undefined) {
      introStart = f.time
      table.post({ type: 'intro', event: 'play' })
    }
    if (table.opening === 'play' && introStart !== undefined && f.time - introStart >= introDuration) {
      table.opening = 'off'
      table.post({ type: 'intro', event: 'done' })
      dirty = true
    }
    const opening = table.opening !== 'off'
    const since = f.time - (introStart ?? f.time)
    const splashTick = opening ? Math.floor(since / introTick) : undefined
    if (introFrame !== splashTick) {
      dirty = true
      introFrame = splashTick
    }
    if (replay && !replay.done && lastFrame !== Math.floor(f.time / 40)) dirty = true
    if (motion) {
      startAt ??= f.time
      if (f.time - startAt >= motion.duration) {
        motion = undefined
        dirty = true
      }
    }
    if (!desk.study && !opening && !replay && !motion && !menu.sheet && menu.open === -1 && cpuTurn()) {
      cpuAt ??= f.time + 250
      if (f.time >= cpuAt && !thinking) {
        const engine = desk.port.engine
        if (engine && g.depth > 1) {
          const request = (thinking = new AbortController())
          const previous = g.history.at(-1),
            position = g.pos,
            depth = g.depth
          const player = g.cpuSide === 'white' ? 'black' : 'white'
          const results = table.entries.filter(
            (e) => e[player] === 'You' && e[g.cpuSide] === 'The Vizier' && e.score !== '*'
          )
          const skill = playerSkill(
            depth,
            results.map((e) => e.score),
            player
          )
          void engine
            .search(position, { skill, nodes: depth === 2 ? 3500 : 18000, signal: request.signal })
            .then((answer) => {
              if (thinking !== request) return
              thinking = undefined
              if (g.pos !== position || previous !== g.history.at(-1) || !cpuTurn() || desk.study || depth !== g.depth)
                return
              const reply = answer?.move ?? computer(g.pos, 2)
              if (reply && g.play(reply)) {
                begin()
                onChanges()
                redrawInput()
              }
            })
        } else {
          const reply = computer(g.pos, g.depth)
          if (reply && g.play(reply)) {
            begin()
            startAt = f.time
            onChanges()
          }
        }
      }
    } else {
      cpuAt = undefined
      thinking?.abort()
      thinking = undefined
    }
    const result = g.result()
    if (result?.title !== seenResult?.title || result?.detail !== seenResult?.detail) {
      resultShown = false
      seenResult = result
      if (g.timeControl && result) onChanges()
      dirty = true
    }
    if (!result && menu.sheet === 'result') menu.close()
    if (
      !desk.study &&
      !replay &&
      result &&
      !resultShown &&
      !motion &&
      (!menu.sheet || menu.sheet === 'lobby' || menu.sheet === 'resign' || menu.sheet === 'leave')
    ) {
      menu.close()
      menu.sheet = 'result'
      resultShown = dirty = true
    }
    const blocked = !!menu.sheet || !!replay
    if (modal !== blocked) {
      modal = blocked
      table.post({ type: 'modal', active: modal })
    }
    desk.state.front = !menu.sheet
    desk.state.hideRecord = !!frame.record && frame.record.height >= 120 && table.prefs.record
    if (plain && terminal) {
      terminal.draw(f, cursor, opening ? since : undefined, replay)
      if (opening || (replay && !replay.done) || cpuAt !== undefined || table.notice) f.animate()
      return
    }
    const elapsed = f.time - (startAt ?? f.time)
    const tick = replay ? Math.floor(f.time / 40) : Math.floor(elapsed / (g.flat ? 24 : 40))
    const clocks = g.clocks()
    const clockKey = clocks && clocks.white + '/' + clocks.black + '/' + clocks.turn
    const panelTick = desk.tick(Date.now())
    const repaint = dirty || clockKey !== shownClocks || minute !== now.getMinutes() || (motion && lastFrame !== tick)
    if (repaint) {
      const board = fics?.rewound ?? desk.board
      if (dropped && !g.promotion && !fics?.awaitingMove) dropped = undefined
      if (second && frame.second) {
        const court = Object.create(board) as Game
        court.flat = false
        scene.paint(court, !desk.study && cursor, undefined, 0, secondPress ? undefined : drag)
        second.bits.fill(1)
        drawFlat(second, board, cursor, undefined, 0, secondPress ? drag : undefined)
        titleBar(second, 0, 0, second.width, desk.study ? 'Analysis Board' : 'Flat Board', true, !menu.sheet)
        if (!menu.sheet) zoomBox(second, second.width - 21, diagramButton === '2')
        if (diagramButton === '3') second.rect(11, 7, 8, 8)
        const flatBoard = Object.create(board) as Game
        flatBoard.flat = true
        markings(second, flatBoard, table.prefs.markers, desk.arrows)
        // The diagram has its own pixel grid. Only the controls use the
        // larger text scale on narrow screens.
        second.rgba(rgba, frame.width, frame.second.x, frame.second.y)
        markings(scene, court, table.prefs.markers, desk.arrows)
      } else if (dropped && !desk.study) {
        dropped.flat = g.flat
        dropped.flip = g.flip
        scene.paint(dropped)
      } else
        scene.paint(
          board,
          !desk.study && cursor,
          desk.study ? undefined : motion,
          elapsed,
          desk.study ? undefined : drag
        )
      if (!second && !motion && !dropped && !drag) markings(scene, board, table.prefs.markers, desk.arrows)
      if (transient && g.history.length) {
        const pt = center(orient(g.history.at(-1)!.move.to, g.flip), scene)
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * i) / 4,
            x = Math.cos(a),
            y = Math.sin(a)
          scene.line(1, pt.x + 20 * x, pt.y - 40 + 20 * y, pt.x + 29 * x, pt.y - 40 + 29 * y)
          scene.line(0, pt.x + 1 + 20 * x, pt.y - 40 + 20 * y, pt.x + 1 + 29 * x, pt.y - 40 + 29 * y)
        }
      }
      overlay?.bits.fill(CLEAR)
      if (!menu.sheet && menu.open < 0 && !desk.study)
        notice(
          overlay ?? scene,
          fics?.drawOffered
            ? 'Draw offered · Network to accept'
            : fics?.awaitingMove
              ? 'Confirming move…'
              : fics?.paused
                ? fics.watchStatus
                : table.notice
        )
      menu.draw(
        overlay ?? scene,
        g,
        now,
        !desk.study && !!motion,
        clocks,
        {
          open: desk.open,
          canAsk: desk.canAsk,
          study: !!desk.study,
          sounds: desk.state.sounds,
          speech: desk.state.speech,
        },
        desk.study?.record
      )
      shownClocks = clockKey
      scene.rgba(rgba, frame.width)
      windowFrame?.uncover(frame, rgba)
      if (record && frame.record) {
        record.paint(board, table, desk.study?.record ?? g, !!desk.study, !menu.sheet && !desk.open)
        compose(record, frame.record.x, frame.record.y)
      }
    }
    if (repaint || panelTick !== shownPanel) {
      shownPanel = panelTick
      const r = frame.desk
      if (r) {
        const size = logical(r, frame.scale)
        const panel = desk.draw(size.width, size.height)
        if (!menu.sheet) windowFrame?.paint(panel, panel.titleWidth)
        compose(panel, r.x, r.y)
      }
      if (overlay) {
        if (frame.scale === 1) overlay.overlayInto(rgba, frame.width)
        else compose(overlay)
      }
      if (replay) replay.paint(rgba, frame.width, frame.height, f.time, screen)
      if (opening) paintIntroRGBA(rgba, frame.width, frame.height, since)
      updateImage(image, rgba, frame.width, frame.height)
      minute = now.getMinutes()
      lastFrame = tick
      dirty = false
    }
    drawImage(f, !table.native ? { x: 0, y: 0, columns: W / 8, rows: H / 16 } : viewport(f, frame), image)
    if (motion || transient || !!table.notice || opening || (replay && !replay.done) || cpuAt !== undefined) f.animate()
  }

  const opts: AppOptions = {
    view,
    mouse: true,
    keys(key, f) {
      const m = key.mouse
      if (m) {
        if (terminal && textMode) {
          if (m.action !== 'press' && m.action !== 'release') return true
          if (m.button !== 'left') return true
          const down = m.action === 'press'
          if (down) heldSquare = undefined
          if (table.opening !== 'off' || replay) {
            if (down) command('escape')
          } else {
            const hit = terminal.pointer(m.x, m.y, down)
            if (typeof hit === 'string') command(hit)
            else if (hit !== undefined) {
              if (desk.study) {
                if (down) desk.puzzleSquare(hit)
              } else if (!cpuTurn() && g.canSelect()) {
                if (down) {
                  const again = hit === g.selected
                  if (!again) select(hit)
                  if (g.selected === hit) heldSquare = { square: hit, again }
                } else if (
                  heldSquare &&
                  g.selected === heldSquare.square &&
                  (heldSquare.again || hit !== heldSquare.square)
                )
                  select(hit)
              }
            }
          }
          if (!down) heldSquare = undefined
          onChanges()
          redrawInput()
          return true
        }
        const rect = viewport(f, frame)
        if (m.button === 'left' || m.action === 'move') {
          const x = Math.floor(((m.x - rect.x + 0.5) * frame.width) / rect.columns)
          const y = Math.floor(((m.y - rect.y + 0.5) * frame.height) / rect.rows)
          pointer(x, y, m.action === 'release' ? 'release' : m.action === 'press' ? 'press' : 'move')
        }
        return true
      }
      if (key.ctrl && (key.base === 'c' || key.base === 'z')) return false
      const mapped = table.opening === 'off' && !replay ? terminal?.key(key, f) : undefined
      if (mapped === undefined && (key.ctrl || key.alt)) return false
      command(mapped ?? key.base)
      onChanges()
      dirty = true
      return true
    },
  }
  return {
    ...opts,
    invalidate() {
      dirty = true
      redraw()
    },
    invoke(key: string) {
      cancelDrag()
      if (!g.promotion && key !== 'escape') menu.close()
      command(key)
      onChanges()
      dirty = true
      redraw()
    },
    pointer,
    setViewport(view: Extent) {
      if (screen.width === view.width && screen.height === view.height) return
      screen = view
      sizeChanged = true
      redraw()
    },
    sync(previous: (typeof g.history)[number] | undefined, direct = false) {
      if (direct) {
        cancelDrag()
        menu.close()
      }
      if (fics?.phase === 'playing' || fics?.phase === 'watching') {
        if (livePhase !== fics.phase) {
          if (
            ['lobby', 'account', 'players', 'stored', 'watch', 'offers', 'incoming', 'invite', 'result'].includes(
              menu.sheet ?? ''
            )
          )
            menu.close()
          if (fics.phase === 'playing') g.flat = true
          livePhase = fics.phase
        }
        replay = undefined
      } else {
        livePhase = undefined
        if (fics?.needsLogin && !fics.interrupted && fics.phase === 'offline') menu.sheet = 'account'
        if (fics?.challenger && menu.sheet !== 'incoming') menu.sheet = 'incoming'
        if (menu.sheet === 'incoming' && !fics?.challenger && !table.invitation) menu.sheet = 'lobby'
      }
      if (!g.promotion && menu.sheet === 'promote') menu.close()
      if (press && (!g.canSelect() || g.selected !== press.from || !g.canPick(press.from))) cancelDrag()
      const last = g.history.at(-1)
      if (last && previous !== last) {
        if (!press && !(dropped && last.pos.turn === fics?.side)) begin()
      } else if (!g.history.length) motion = undefined
      if (!fics?.awaitingMove && !g.promotion) dropped = undefined
      dirty = true
      redraw()
    },
    dispose() {
      thinking?.abort()
      thinking = undefined
    },
    bindQuit(stop: () => void) {
      quit = stop
    },
  }
}

export function start(host: Host) {
  const { desk, table } = host
  const g = desk.port.game()
  const fics = g instanceof FicsGame ? g : undefined
  const opts = options(host)
  const app = runApp(opts)
  if (!fics && table.reviewAfterDisconnect) {
    const copy = table.reviewAfterDisconnect
    table.reviewAfterDisconnect = undefined
    desk.reviewAt(copy.history.length, copy)
  }
  // The board, caret and low-time cues share a single clock on both hosts.
  let lastSecond = ''
  let lastClock = ''
  let lastPanel = 0
  let minute = Math.floor(Date.now() / 60000)
  const timer = setInterval(() => {
    const now = Date.now()
    const panel = desk.tick(now)
    const c = g.clocks()
    const clock = c?.ticking ? c[c.turn] : ''
    if (clock !== lastClock) {
      const second = clock.split('.')[0]
      const mine = fics ? c?.turn === fics.side : g.mode !== 'CPU' || c?.turn !== g.cpuSide
      if (mine && table.prefs.ticks && second !== lastSecond && /^0:0[1-9]$/.test(second))
        table.post({ type: 'sound', name: 'tick' })
      lastSecond = second
    }
    const current = Math.floor(now / 60000)
    if (clock !== lastClock || panel !== lastPanel || current !== minute) app.redraw()
    lastClock = clock
    lastPanel = panel
    minute = current
  }, 100)
  opts.bindQuit(app.stop)
  void app.done().then(() => {
    opts.dispose()
    clearInterval(timer)
  })
  return {
    ...app,
    invalidate: opts.invalidate,
    invoke: opts.invoke,
    sync: opts.sync,
    pointer: opts.pointer,
    setViewport: opts.setViewport,
  }
}
