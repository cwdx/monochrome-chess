// These are capabilities, never executable text. Eve selects one and the
// terminal paints a button using the same actions as the menus.
export const controls = {
  player: ['Play The Vizier', 'player'],
  preferences: ['Preferences', 'prefs'],
  voice: ['Voice settings', 'audio-settings'],
  offers: ['Open Games', 'offers'],
  account: ['FICS Account', 'account'],
  lobby: ['Live Blitz', 'g'],
  watch: ['Watch', 'watch'],
  invite: ['Invite a friend', 'invite'],
  library: ['Game Library', 'library'],
  record: ['Move Record', 'h'],
  replay: ['Replay', 'replay'],
  both: ['Both Boards', 'both'],
  flat: ['2D Board', '2'],
  court: ['3D Court', '3'],
  flip: ['Flip Board', 'f'],
  daily: ['Daily Puzzle', 'daily'],
  practice: ['Practice', 'practice'],
  turn: ['Turning Point', 'turn'],
  clock: ['Local clock', 'clock'],
} as const
export type Control = keyof typeof controls
export const panels = [
  'none',
  'move',
  'hint',
  'review',
  'opening',
  'puzzle',
  'lesson',
  'settings',
  ...(Object.keys(controls) as Control[]),
] as const

export function controlFor(key: string) {
  return Object.hasOwn(controls, key) ? controls[key as Control] : undefined
}
