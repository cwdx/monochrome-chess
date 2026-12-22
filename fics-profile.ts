export const handle = /^[a-zA-Z][a-zA-Z0-9_]{0,16}$/

export const blitzControls = ['2+1', '3+0', '3+2', '5+0'] as const
export type BlitzControl = (typeof blitzControls)[number]
export function isBlitzControl(value: string): value is BlitzControl {
  return blitzControls.some((control) => control === value)
}

export function isMemberHandle(name: string) {
  return typeof name === 'string' && /^[a-z]{3,17}$/i.test(name) && !/^guest$/i.test(name)
}

export function isFicsHandle(name: string) {
  return isMemberHandle(name) || /^Guest[a-z0-9]{4}$/i.test(name)
}

export type FicsLogin = { handle: string; password: string }

export function validLogin(login: FicsLogin) {
  // FICS handles are letters only. Timeseal carries seven-bit text and
  // treats line endings and control bytes as protocol delimiters.
  return (
    !!login &&
    isMemberHandle(login.handle) &&
    typeof login.password === 'string' &&
    /^[ -~]{1,128}$/.test(login.password) &&
    login.password.trim().length > 0
  )
}

export type Rating = { category: string; rating: string; wins: number; losses: number; draws: number }
export type MatchInfo = {
  id?: number
  white?: string
  black?: string
  whiteRating?: string
  blackRating?: string
  control: string
  rated?: boolean
  category?: string
}
export type WatchGame = MatchInfo & { id: number; white: string; black: string }

// FICS estimates game length with 40 moves per side, in seconds.
export function category(control: string) {
  const [minutes, increment] = control.split('+').map(Number)
  const seconds = 60 * minutes + 40 * increment
  return seconds < 180 ? 'Lightning' : seconds < 900 ? 'Blitz' : 'Standard'
}

export function rating(value?: string, guest = false) {
  if (guest || value === '++++') return 'Guest'
  if (value === '----' || value === '0') return '----'
  return value && /^\d{1,4}[EP]?$/.test(value) ? value : undefined
}

export function parseRating(line: string): Rating | undefined {
  const m =
    /^(Blitz|Lightning|Standard)\s+(\d{1,4}[EP]?|----)\s+\d+(?:\.\d+)?\s+(\d{1,8})\s+(\d{1,8})\s+(\d{1,8})\s+\d+\b/.exec(
      line
    )
  if (m) return { category: m[1], rating: rating(m[2])!, wins: +m[3], losses: +m[4], draws: +m[5] }
}

const categories = { b: 'Blitz', l: 'Lightning', s: 'Standard' }

export function parseWatchGame(line: string): WatchGame | undefined {
  // Public, orthodox games only. Private matches use a leading p in [].
  const m =
    /^(\d{1,7})\s+(\d{1,4}[EP]?|\+{4}|-{4})\s+(\w+)\s+(\d{1,4}[EP]?|\+{4}|-{4})\s+(\w+)\s+\[\s*([bls])([ur])\s+(\d{1,3})\s+(\d{1,3})\s*\]/.exec(
      line
    )
  if (!m || !handle.test(m[3]) || !handle.test(m[5])) return
  return {
    id: +m[1],
    white: m[3],
    whiteRating: rating(m[2]),
    black: m[5],
    blackRating: rating(m[4]),
    category: categories[m[6] as keyof typeof categories],
    rated: m[7] === 'r',
    control: m[8] + '+' + m[9],
  }
}

export function parseMatchInfo(line: string): MatchInfo | undefined {
  // iset gameinfo includes spaces on either side of the comma for
  // established ratings. New fields may follow the ratings.
  const info =
    /^<g1> (\d{1,7}) p=[01] t=(blitz|lightning|standard) r=([01]) u=([01]),([01]) it=(\d{1,3}),\d+ i=(\d{1,3}),\d+ pt=\d+ rt=\s*(\d{1,4}[EP]?|\+{4}|-{4})\s*,\s*(\d{1,4}[EP]?|\+{4}|-{4})(?:\s|$)/.exec(
      line
    )
  if (info)
    return {
      id: +info[1],
      category: categories[info[2][0] as keyof typeof categories],
      rated: info[3] === '1',
      whiteRating: rating(info[8], info[4] === '0'),
      blackRating: rating(info[9], info[5] === '0'),
      control: info[6] + '+' + info[7],
    }
  // Some servers only announce the ratings in the game header.
  const m =
    /^(?:Creating|Game (\d{1,7})):\s+(\w+)\s+\(\s*(\d{1,4}[EP]?|\+{4}|-{4})\s*\)\s+(?:vs\. )?(\w+)\s+\(\s*(\d{1,4}[EP]?|\+{4}|-{4})\s*\)\s+(unrated|rated)\s+(blitz|lightning|standard)\s+(\d{1,3})\s+(\d{1,3})$/.exec(
      line
    )
  if (!m || !handle.test(m[2]) || !handle.test(m[4])) return
  return {
    id: m[1] ? +m[1] : undefined,
    white: m[2],
    whiteRating: rating(m[3]),
    black: m[4],
    blackRating: rating(m[5]),
    rated: m[6] === 'rated',
    category: categories[m[7][0] as keyof typeof categories],
    control: m[8] + '+' + m[9],
  }
}
