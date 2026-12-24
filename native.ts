// Native-only adapters. The web worker has its own audio, files and storage.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import {
  accessSync,
  constants,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir, tmpdir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { home, isSite } from './site.ts'
import { eveEndpoint } from './terminal-desk.ts'
import { isBlitzControl } from './fics-profile.ts'
import { effectNotes, introRate, prepareIntroAudio } from './intro-audio.ts'
import { importPGN, readEntries } from './library.ts'
import { preferenceCookie, readPreferences, type Preferences } from './preferences.ts'
import type { AudioSettings } from './companion/panel.ts'

export const dataFolder = join(process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'), 'chessduel64')
export const usage = `ChessDuel 64    A bit medieval.

bun run tui [options]
chessduel64 [options]
node chessduel64.mjs [options]
npm start -- [options]
  --web                 Open the web game or print its URL when connected over SSH
  --text                Use a character board even in a graphics terminal
  --2d, --3d            Choose a board
  --local, --fics       Play locally or open Live Blitz
  --login               Sign in to FICS at a private terminal prompt
  --remember            Sign in and save to the system keyring after success
  --forget              Remove saved FICS sign-in and exit
  --reset               Confirm a reset of local game data and saved sign-in
  --guest               Play as a guest without reading the keyring
  --watch               Browse public games (also works with --login)
  --control 3+2         Pick 2+1, 3+0, 3+2 or 5+0
  --desk                Open The Vizier
  --eve URL             Allow questions to this Eve server for this session
  --quiet               Mute music, effects, clock ticks and voice
  --speech              Read replies using a local system voice
  --no-intro            Skip the opening title
  --no-music            Silence the score
  --no-sound            Mute effects
  --no-ticks            Silence the clock
  --no-motion           Disable animation
  --no-commentary       Skip the jokes
  --import PATH         Open a PGN for review
  --film PATH           Render checkmate to stdout. Use > finish.gif
  --sheet PATH          Print a game sheet to stdout. Use > sheet.html
  --export PATH         Save a PGN on export or exit. Use a new file.
  --help                Show this page

Preferences and the game library live in ${dataFolder}.
Use --intro, --music, --sound, --ticks, --motion or --commentary to restore.
Use --no-desk or --no-speech to turn those features off.
Press Tab for menus, / for The Vizier and Esc to cancel.`

export function options(args: string[], cookie = '', audio: AudioSettings = { sounds: true, speech: false }) {
  const prefs = readPreferences(cookie)
  const settings = { ...audio }
  const remember = args.includes('--remember')
  const guest = args.includes('--guest')
  let login = remember
  let watch = false
  let text = false
  let eve: string | undefined
  let source: string | undefined, destination: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    const value = () => {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Missing value for ' + arg)
      return args[++i]
    }
    if (arg === '--remember' || arg === '--guest') continue
    if (arg === '--login') {
      if (args[i + 1] && !args[i + 1].startsWith('--')) throw new Error('Run --login without arguments.')
      login = true
    } else if (/^--(?:login=|password|handle)/.test(arg)) {
      throw new Error('Enter credentials only at the --login prompt.')
    } else if (arg === '--text') text = true
    else if (arg === '--eve') eve = eveEndpoint(value())
    else if (arg === '--watch') watch = true
    else if (arg === '--import') source = value()
    else if (arg === '--export') destination = value()
    else if (arg === '--control') {
      const time = value()
      if (!isBlitzControl(time)) throw new Error('Choose 2+1, 3+0, 3+2 or 5+0.')
      prefs.control = time
    } else if (arg === '--fics' || arg === '--local') prefs.mode = arg === '--fics' ? 'fics' : 'otb'
    else if (arg === '--2d' || arg === '--3d') prefs.flat = arg === '--2d'
    else if (arg === '--quiet') prefs.music = prefs.ticks = settings.sounds = settings.speech = false
    else {
      const key = arg.replace(/^--(no-)?/, '')
      const enabled = !arg.startsWith('--no-')
      if (!arg.startsWith('--')) throw new Error('Use --help for options.')
      if (key === 'sound') settings.sounds = enabled
      else if (key === 'speech') settings.speech = enabled
      else if (
        key === 'desk' ||
        key === 'intro' ||
        key === 'music' ||
        key === 'motion' ||
        key === 'ticks' ||
        key === 'commentary'
      )
        prefs[key] = enabled
      else throw new Error('Unknown option. Use --help for options.')
    }
  }
  if (guest && login) throw new Error('Use --guest without --login or --remember.')
  if ((login || watch || guest) && (source || args.includes('--local')))
    throw new Error('Use FICS without --local or --import.')
  if (login || watch || guest) prefs.mode = 'fics'
  if (source) prefs.mode = 'otb'
  return { prefs, settings, source, destination, login, watch, text, eve, remember, guest }
}

export class NativeStorage {
  dir: string
  private previous = ''
  constructor(dir = dataFolder) {
    this.dir = dir
  }

  private read(file: string) {
    try {
      return JSON.parse(readFileSync(join(this.dir, file), 'utf8'))
    } catch {
      return undefined
    }
  }

  reset() {
    for (const file of ['settings.json', 'games.json', 'rivals.json', 'signin.json'])
      rmSync(join(this.dir, file), { force: true })
    this.previous = ''
  }

  get rivals() {
    return this.read('rivals.json')
  }

  get remembered() {
    return this.read('signin.json') === true
  }

  set remembered(enabled: boolean) {
    this.write('signin.json', JSON.stringify(enabled))
  }

  load(args: string[]) {
    const saved = this.read('settings.json')
    const config = options(args, typeof saved?.cookie === 'string' ? saved.cookie : '', {
      sounds: saved?.sounds !== false,
      speech: saved?.speech === true,
    })
    return { ...config, entries: readEntries(this.read('games.json')) }
  }

  save(prefs: Preferences, audio: AudioSettings) {
    const text = JSON.stringify({ cookie: preferenceCookie(prefs), sounds: audio.sounds, speech: audio.speech })
    if (text === this.previous) return
    this.write('settings.json', text)
    this.previous = text
  }

  write(name: string, text: string) {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    const path = join(this.dir, name)
    const temp = path + '.' + randomUUID() + '.tmp'
    try {
      writeFileSync(temp, text, { mode: 0o600, flag: 'wx' })
      renameSync(temp, path)
    } finally {
      rmSync(temp, { force: true })
    }
    return path
  }

  export(text: string, path?: string) {
    if (!path) return this.write('game-' + Date.now() + '.pgn', text)
    writeFileSync(path, text, { mode: 0o600, flag: 'wx' })
    return path
  }
}

function executable(...names: string[]) {
  for (const name of names)
    for (const folder of (process.env.PATH || '').split(delimiter)) {
      if (!isAbsolute(folder)) continue
      const path = join(folder, name)
      try {
        accessSync(path, constants.X_OK)
        return path
      } catch {}
    }
}

const installedSite = process.env.CHESSDUEL64_SITE
export const website = installedSite && isSite(installedSite) ? installedSite : home

export function playOnWeb() {
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return website
  const mac = process.platform === 'darwin'
  if (!mac && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return website
  const opener = executable(mac ? 'open' : 'xdg-open')
  if (opener) {
    // A browser may outlive the game. Leave the URL visible if opening fails.
    const child = spawn(opener, [website], { detached: true, stdio: 'ignore' })
    child.on('error', () => {})
    child.unref()
  }
  return website
}

export function clipboard() {
  const bin = executable('pbpaste', 'wl-paste', 'xclip', 'xsel')
  if (!bin) throw new Error('Clipboard unavailable.')
  const args = bin.endsWith('xclip') ? ['-selection', 'clipboard', '-o'] : bin.endsWith('xsel') ? ['-b', '-o'] : []
  return execFileSync(bin, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 200000,
    timeout: 1000,
  })
}

export function copyLink(url: string) {
  const bin = executable('pbcopy', 'wl-copy', 'xclip', 'xsel')
  if (!bin) return false
  const args = bin.endsWith('xclip') ? ['-selection', 'clipboard', '-i'] : bin.endsWith('xsel') ? ['-b', '-i'] : []
  try {
    execFileSync(bin, args, { input: url, stdio: ['pipe', 'ignore', 'ignore'], timeout: 1000 })
    return true
  } catch {
    return false
  }
}

export function readGame(source?: string) {
  if (source) {
    const info = statSync(source)
    if (!info.isFile() || info.size > 200000) throw new Error('Choose a PGN file under 200 KB.')
  }
  const game = importPGN(source ? readFileSync(source, 'utf8') : clipboard())
  if (!game) throw new Error('Could not read a legal PGN game.')
  return game
}

// Mono, 16-bit PCM WAV. No audio package or network service is required.
export function wave(samples: Float32Array) {
  const bytes = Buffer.alloc(44 + samples.length * 2)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(introRate, 24)
  bytes.writeUInt32LE(introRate * 2, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  for (let i = 0; i < samples.length; i++)
    bytes.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, samples[i]))), 44 + i * 2)
  return bytes
}

export function effect(name: string) {
  const tune = effectNotes[name]
  if (!tune) return
  const tap = ['move', 'castle', 'capture', 'tick'].includes(name)
  const step = name === 'capture' ? 0.021 : 0.095
  const duration = name === 'tick' ? 0.04 : tap ? 0.115 : 0.32
  const samples = new Float32Array(Math.ceil((duration + (tune.length - 1) * step) * introRate))
  tune.forEach((hz, index) => {
    const start = Math.round(index * step * introRate)
    for (let i = 0; i < introRate * duration; i++) {
      const t = i / introRate
      const phase = Math.PI * 2 * hz * t * (tap ? 1 - (t / duration) * 0.25 : 1)
      const gain = Math.min(t / 0.003, 1) * Math.exp((-t / duration) * 6)
      samples[start + i] +=
        gain *
        (tap && name !== 'tick' ? 0.24 * Math.sin(phase) + 0.08 * Math.sin(2.76 * phase) : 0.08 * Math.sin(phase))
    }
  })
  return samples
}

export class NativeAudio {
  private player = executable('afplay', 'aplay', 'paplay', 'ffplay')
  private voice = executable('say', 'espeak-ng', 'espeak')
  private effects = new Set<ChildProcess>()
  private title?: ChildProcess
  private spoken?: ChildProcess

  private play(samples: Float32Array) {
    const bin = this.player
    if (!bin) return
    const wav = wave(samples)
    let folder: string | undefined
    const args = bin.endsWith('ffplay') ? ['-nodisp', '-autoexit', '-loglevel', 'quiet', '-i', 'pipe:0'] : []
    try {
      if (bin.endsWith('afplay')) {
        folder = mkdtempSync(join(tmpdir(), 'chessduel64-'))
        const path = join(folder, 'cue.wav')
        writeFileSync(path, wav)
        args.push(path)
      }
      const child = spawn(bin, args, { stdio: ['pipe', 'ignore', 'ignore'] })
      child.on('error', () => {})
      child.stdin.on('error', () => {})
      child.stdin.end(folder ? undefined : wav)
      child.on('close', () => {
        if (folder) rmSync(folder, { recursive: true, force: true })
        this.effects.delete(child)
        if (child === this.title) this.title = undefined
      })
      return child
    } catch {
      if (folder) rmSync(folder, { recursive: true, force: true })
    }
  }

  intro(sounds: boolean, music: boolean) {
    this.stopIntro()
    if (this.player && (sounds || music)) this.title = this.play(prepareIntroAudio({ sounds, music }))
  }

  sound(name: string) {
    if (!this.player || this.effects.size >= 4) return
    const data = effect(name)
    const child = data && this.play(data)
    if (child) this.effects.add(child)
  }

  say(text: string) {
    if (!this.voice) return false
    this.spoken?.kill()
    // Pass text as data only, never as a shell command or an option.
    const child = (this.spoken = spawn(this.voice, this.voice.endsWith('/say') ? [] : ['--stdin'], {
      stdio: ['pipe', 'ignore', 'ignore'],
    }))
    child.on('error', () => {})
    child.stdin.on('error', () => {})
    child.stdin.end(text.slice(0, 600))
    child.on('close', () => {
      if (child === this.spoken) this.spoken = undefined
    })
    return true
  }

  stopIntro() {
    this.title?.kill()
    this.title = undefined
  }
  mute({ sounds, speech }: AudioSettings) {
    if (!speech) this.spoken?.kill()
    if (!sounds) for (const child of this.effects) child.kill()
  }
  close() {
    this.stopIntro()
    this.mute({ sounds: false, speech: false })
  }
}
