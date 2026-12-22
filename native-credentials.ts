import { execFile } from 'node:child_process'
import { validLogin, type FicsLogin } from './fics-websocket.ts'

export class CredentialError extends Error {
  readonly code: 'unavailable' | 'failed'
  constructor(code: CredentialError['code']) {
    super(
      code === 'unavailable'
        ? 'No system keyring is available.'
        : 'Could not access the FICS login in the system keyring.'
    )
    this.code = code
  }
}

type Result = { code: string | number | null; stdout: string; diagnostic: boolean }

function execute(file: string, args: string[], input?: string): Promise<Result> {
  // Only pass the environment needed to reach the user's desktop session.
  const { HOME, USER, LOGNAME, TMPDIR, DBUS_SESSION_BUS_ADDRESS, XDG_RUNTIME_DIR, DISPLAY, XAUTHORITY } = process.env
  const env = { HOME, USER, LOGNAME, TMPDIR, DBUS_SESSION_BUS_ADDRESS, XDG_RUNTIME_DIR, DISPLAY, XAUTHORITY }
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { env, encoding: 'utf8', maxBuffer: 4096, timeout: 30000 },
      (error, stdout, stderr) => {
        // Discard all diagnostics. They can contain the item or its contents.
        resolve({ code: error ? (error.code ?? null) : 0, stdout, diagnostic: !!stderr })
      }
    )
    child.stdin?.once('error', reject).end(input)
  })
}

// One app-specific item. Its account and service attributes are public,
// so the handle travels with the password inside the protected value.
const apple = ['-s', 'ChessDuel64.FICS', '-a', 'www.freechess.org']
const linux = ['application', 'ChessDuel64', 'service', 'www.freechess.org']

export function credentialStore(platform: NodeJS.Platform, run = execute) {
  const mac = platform === 'darwin'
  async function call(action: 'read' | 'save' | 'forget', input?: string) {
    if (!mac && platform !== 'linux') throw new CredentialError('unavailable')
    let result: Result
    try {
      if (mac) {
        // security -i accepts a single command on its pipe. -X keeps all
        // password punctuation out of the parser. -T "" removes implicit
        // access for the shared security executable.
        const args =
          action === 'save'
            ? ['-i']
            : action === 'read'
              ? ['find-generic-password', ...apple, '-w']
              : ['delete-generic-password', ...apple]
        const command =
          input &&
          'add-generic-password -U -T "" ' + apple.join(' ') + ' -X ' + Buffer.from(input).toString('hex') + '\n'
        result = await run('/usr/bin/security', args, command)
      } else {
        const args =
          action === 'save' ? ['store', '--label=ChessDuel 64 - FICS'] : [action === 'read' ? 'lookup' : 'clear']
        result = await run('/usr/bin/secret-tool', [...args, ...linux], input)
      }
    } catch {
      throw new CredentialError('failed')
    }
    const { code, stdout, diagnostic } = result
    if (code === 0) return stdout
    if (code === 'ENOENT' || code === 'EACCES') throw new CredentialError('unavailable')
    // errSecItemNotFound is -25300 (exit 44). secret-tool uses a silent
    // exit 1 for a miss and prints a diagnostic for service failures.
    if (action !== 'save' && (mac ? code === 44 : code === 1 && !diagnostic && !stdout)) return undefined
    throw new CredentialError('failed')
  }

  return {
    async read(): Promise<FicsLogin | undefined> {
      const value = await call('read')
      if (value === undefined) return
      try {
        const login = JSON.parse(value)
        if (validLogin(login)) return { handle: login.handle, password: login.password }
      } catch {
        // JSON syntax errors can quote part of the secret.
      }
      throw new CredentialError('failed')
    },
    async save(login: FicsLogin) {
      if (!validLogin(login)) throw new CredentialError('failed')
      await call('save', JSON.stringify({ handle: login.handle, password: login.password }))
    },
    async forget() {
      const deleted = await call('forget')
      // A locked Linux item may be skipped by clear. Do not claim it was deleted.
      if (!mac && deleted === undefined && (await call('read')) !== undefined) throw new CredentialError('failed')
    },
  }
}

export const nativeCredentials = credentialStore(process.platform)
