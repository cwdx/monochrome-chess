import { clusterAt, clusterEnd, clusterWidth, createTextEditing, truncate, widthOf, wrap, type Key } from 'tui'
import type { Desk } from './companion/desk.ts'
import { stages } from './companion/panel.ts'
import { askPath } from './companion/stream.ts'

// Only an explicit, session-scoped --eve may send questions off the machine.
export function eveEndpoint(value: string) {
  const url = URL.parse(value)
  if (
    !url ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.pathname !== '/' && url.pathname !== askPath) ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Use --eve with an HTTPS site or a local development server.')
  return url.origin + askPath
}

const editor = createTextEditing()
// Replies and pasted text are data. No terminal escapes or cursor movement.
const plain = (text: string) => text.replace(/\s/gu, ' ').replace(/[\p{Cc}\p{Bidi_Control}]/gu, '')

export function terminalDeskKey(desk: Desk, key: Key) {
  const s = desk.state
  if (key.base === 'escape' && !s.busy && !desk.study && desk.message.title !== 'Sound') {
    s.focused = false
    s.focus = -1
    return
  }
  if (key.base === 'pageup') {
    s.page = (s.page + desk.panel.pages - 1) % desk.panel.pages
    return
  }
  // Empty-field arrows step through a study or select a reply action.
  if (s.draft || !['left', 'right'].includes(key.base)) {
    const input = key.name === 'paste' ? { ...key, text: plain(key.text).slice(0, 400 - s.draft.length) } : key
    const edit = editor.edit({ value: s.draft, cursor: s.end }, input)
    if (edit) {
      if (edit.value.length > 400) return
      s.draft = edit.value.toWellFormed()
      s.start = s.end = edit.cursor
      s.focus = -1
      s.blinkAt = Date.now()
      return
    }
  }
  if (!key.ctrl && !key.alt) desk.key(key.base)
}

function inputLine(desk: Desk, columns: number) {
  const s = desk.state
  if (!s.focused) return desk.canAsk ? '/ Move or ask' : '/ Move or command'
  if (s.focus >= 0) return 'Enter chooses. Tab moves on.'
  const left = s.draft.slice(0, s.end)
  let overflow = widthOf(left) + 3 - columns
  let first = 0
  while (overflow > 0 && first < left.length) {
    const cluster = clusterAt(left, first)
    overflow -= clusterWidth(cluster)
    first = clusterEnd(cluster)
  }
  return '> ' + left.slice(first) + '|' + s.draft.slice(s.end)
}

// This is a second view of the same reply, choices and study cursor as the
// bitmap panel. Only the number of lines on a page belongs to the terminal.
export function terminalDesk(desk: Desk, columns: number, rows: number): string[] {
  if (columns < 1 || rows < 1 || !desk.open) return []
  const message = desk.message
  const s = desk.state
  const actions = message.actions.map(([name], i) => (i === s.focus ? '[' + name + ']' : name))
  while (actions.length > 1 && s.focus >= 0 && widthOf('Tab  ' + actions.join('  ')) > columns) {
    if (actions.at(-1)?.startsWith('[')) actions.shift()
    else actions.pop()
  }
  const controls = s.busy ? 'Esc cancels' : actions.length ? 'Tab  ' + actions.join('  ') : ''
  const footer = [controls, inputLine(desk, columns)].filter(Boolean)
  const capacity = Math.max(1, rows - footer.length - 1)
  const lines = wrap(plain(message.body), columns)
  if (message.variation?.length) lines.push(...wrap('Line  ' + message.variation.join(' '), columns))
  const pages = (desk.panel.pages = Math.max(1, Math.ceil(lines.length / capacity)))
  const page = (s.page = Math.min(s.page, pages - 1))
  const study = desk.study
  const context = study ? study.kind + ' ' + (study.index - study.start) + '/' + (study.length - study.start) : ''
  const status = s.busy ? stages[message.activity?.stage ?? 'connecting'] : message.intro || message.title
  const title = [context || 'The Vizier', status === 'The Vizier' ? '' : status].filter(Boolean).join('  ')
  const more = pages > 1 ? '  PgDn ' + (page + 1) + '/' + pages : ''
  const header = truncate(title, Math.max(0, columns - more.length)) + more
  return [header, ...lines.slice(page * capacity, (page + 1) * capacity), ...footer]
    .slice(-rows)
    .map((line) => truncate(plain(line), columns, ''))
}
