import { isBlitzControl, type BlitzControl } from './fics-game.ts'

export type Preferences = {
  mode: 'otb' | 'fics'
  control: BlitzControl
  desk: boolean
  flat: boolean
  battle: boolean
  flip: boolean
  depth: number
  localMode: 'CPU' | '2P'
}

export const defaults: Preferences = {
  mode: 'otb', control: '3+2', desk: false, flat: false, battle: true, flip: false, depth: 2, localMode: '2P',
}

export function readPreferences(cookie: string): Preferences {
  const encoded = cookie.split(';').map(s => s.trim()).find(s => s.startsWith('rook-crown='))
  if (!encoded) return { ...defaults }
  try {
    const value = JSON.parse(decodeURIComponent(encoded.slice(11)))
    return {
      mode: value.mode === 'fics' ? 'fics' : 'otb',
      control: isBlitzControl(value.control) ? value.control : defaults.control,
      desk: value.desk === true,
      flat: value.flat === true,
      battle: value.battle !== false,
      flip: value.flip === true,
      depth: [1, 2, 3].includes(value.depth) ? value.depth : defaults.depth,
      localMode: value.localMode === 'CPU' ? 'CPU' : '2P',
    }
  } catch { return { ...defaults } }
}

export function preferenceCookie(value: Preferences) {
  return 'rook-crown=' + encodeURIComponent(JSON.stringify(value)) + '; Path=/; Max-Age=31536000; SameSite=Lax'
}
