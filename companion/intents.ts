// Eve can offer only these buttons. Exact menu names and their keyboard
// aliases reach the same handlers offline. Free-form requests stay with Eve.
export const controls = {
  player: ['Play The Vizier', 'play against me', 'play computer', 'cpu', 'computer'],
  preferences: ['Preferences'],
  voice: ['Voice settings', 'voice', 'audio'],
  offers: ['Open Games'],
  account: ['FICS Account', 'account', 'rating', 'ratings', 'register', 'fics rating', 'fics ratings', 'fics register'],
  lobby: ['Live Blitz', 'lobby', 'online'],
  watch: ['Watch', 'watch a game'],
  invite: ['Invite a friend'],
  library: ['Game Library', 'library'],
  record: ['Move Record', 'moves'],
  replay: ['Replay', 'replay finish'],
  both: ['Both Boards'],
  flat: ['2D Board', '2D'],
  court: ['3D Court', '3D'],
  flip: ['Flip Board', 'flip', 'flip the board'],
  daily: ['Daily Puzzle', 'daily'],
  practice: ['Practice'],
  turn: ['Turning Point'],
  clock: ['Local clock', 'clock'],
  hint: ['Hint'],
  review: ['Review'],
  opening: ['Opening'],
  puzzle: ['Puzzle'],
  lesson: ['Lesson'],
  lessons: ['Lessons'],
  retry: ['Retry'],
  repertoire: ['Repertoire'],
  analyse: ['Analyse', 'analyze'],
  settings: ['Settings'],
}
export type Control = keyof typeof controls
export const panels = ['none', 'move', ...(Object.keys(controls) as Control[])] as const

export function controlFor(key: string) {
  return Object.hasOwn(controls, key) ? controls[key as Control][0] : undefined
}

// Keep sign-in commands out of recall, the conversation and the model.
export const privateInput = (text: string) =>
  /^(?:\/?(?:fics\s+)?(?:log\s*in|sign\s*in|pass)\b)|\b(?:password|activation code)\b/i.test(
    text.trim().replace(/^(?:please|(?:hey )?(?:the )?vizier)[,\s]+/i, '')
  )
