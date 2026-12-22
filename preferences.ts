import { isBlitzControl, type BlitzControl } from './fics-profile.ts'

export type Preferences = {
  mode: 'otb' | 'fics'
  control: BlitzControl
  desk: boolean
  flat: boolean
  battle: boolean
  flip: boolean
  depth: number
  localMode: 'CPU' | '2P'
  cpuSide: 'white' | 'black'
  intro: boolean
  music: boolean
  motion: boolean
  ticks: boolean
  commentary: boolean
  record: boolean
  both: boolean
  info: boolean
  markers: boolean
}
export const defaults: Preferences = {
  mode: 'otb',
  control: '3+2',
  desk: false,
  flat: false,
  battle: true,
  flip: false,
  depth: 2,
  localMode: '2P',
  cpuSide: 'black',
  intro: true,
  music: true,
  motion: true,
  ticks: true,
  commentary: true,
  record: true,
  both: false,
  info: false,
  markers: true,
}

export function readPreferences(cookie: string): Preferences {
  const encoded = cookie
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('rook-crown='))
  if (!encoded) return { ...defaults }
  try {
    const v = JSON.parse(decodeURIComponent(encoded.slice(11)))
    const prefs = { ...defaults }
    for (const key of Object.keys(defaults) as (keyof Preferences)[]) {
      if (typeof defaults[key] === 'boolean' && typeof v[key] === 'boolean') Object.assign(prefs, { [key]: v[key] })
    }
    prefs.mode = v.mode === 'fics' ? 'fics' : 'otb'
    prefs.control = isBlitzControl(v.control) ? v.control : defaults.control
    prefs.depth = [1, 2, 3].includes(v.depth) ? v.depth : defaults.depth
    prefs.localMode = v.localMode === 'CPU' ? 'CPU' : '2P'
    prefs.cpuSide = v.cpuSide === 'white' ? 'white' : 'black'
    return prefs
  } catch {
    return { ...defaults }
  }
}

// Keep the original storage key so upgrades preserve the player's choices.
export function preferenceCookie(value: Preferences) {
  return 'rook-crown=' + encodeURIComponent(JSON.stringify(value)) + '; Path=/; Max-Age=31536000; SameSite=Lax'
}
