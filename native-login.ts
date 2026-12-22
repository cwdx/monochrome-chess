import type { FicsLogin } from './fics-websocket.ts'

type TerminalInput = NodeJS.ReadableStream & {
  isTTY?: boolean
  isRaw: boolean
  setRawMode: (enabled: boolean) => unknown
}

// Run between TUI sessions. The board, Vizier and command history never
// receive the password, even while a player is editing it.
export async function promptFicsLogin(
  input: TerminalInput = process.stdin,
  output: NodeJS.WritableStream & { isTTY?: boolean } = process.stdout,
  choice?: { remember: boolean }
): Promise<FicsLogin | undefined> {
  if (!input.isTTY || !output.isTTY) throw new Error('FICS sign-in needs an interactive terminal.')
  const wasRaw = input.isRaw
  let handle: string | undefined
  let field = ''
  const { promise, resolve } = Promise.withResolvers<FicsLogin | undefined>()
  const cancel = () => resolve(undefined)
  function read(chunk: string | Buffer) {
    for (const key of chunk.toString().replaceAll('\r\n', '\n')) {
      if (key === '\x03' || key === '\x04' || key === '\x1b') return cancel()
      if (key === '\x12' && choice) {
        choice.remember = !choice.remember
        output.write(
          '\r\n' +
            (choice.remember ? 'Remember on this device.' : 'This session only.') +
            '\r\n' +
            (handle ? 'Password: ' + '*'.repeat(field.length) : 'Handle: ' + field)
        )
        continue
      }
      if (key === '\r' || key === '\n') {
        if (!field) return cancel()
        if (handle !== undefined) return resolve({ handle, password: field })
        handle = field
        field = ''
        output.write('\r\nPassword: ')
      } else if (key === '\x7f' || key === '\b' || key === '\x15') {
        const count = key === '\x15' ? field.length : Math.min(1, field.length)
        field = field.slice(0, field.length - count)
        output.write('\b \b'.repeat(count))
      } else {
        if (!/^[ -~]$/.test(key) || field.length === (handle ? 128 : 17)) return cancel()
        field += key
        output.write(handle ? '*' : key)
      }
    }
  }
  try {
    input.setRawMode(true)
    if (!input.isRaw) throw new Error('Could not mask the password. Sign-in cancelled.')
    if (choice)
      output.write(
        (choice.remember ? 'Remember on this device.' : 'This session only.') +
          ' Ctrl+R toggles saving in the system keyring.\r\n'
      )
    output.write(
      'Sign in at www.freechess.org. Esc cancels.\r\nThis sets board style 12 and enables game offers on FICS.\r\nHandle: '
    )
    input.once('end', cancel).once('error', cancel).on('data', read)
    input.resume()
    return await promise
  } finally {
    field = ''
    input.pause()
    input.off('data', read).off('end', cancel).off('error', cancel)
    input.setRawMode(wasRaw)
    output.write('\r\n')
  }
}
