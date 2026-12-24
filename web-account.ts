import { isMemberHandle, validLogin, type FicsLogin } from './fics-profile.ts'
import { sheet } from './web-sheet.ts'

// PasswordCredential isn't present in all browsers or the standard DOM types.
// Only the opted-in public handle lives in app storage. The browser owns the
// password and may require the player to use its regular autofill UI instead.
type BrowserPassword = Credential & { password: string }
type PasswordConstructor = new (data: { id: string; password: string }) => BrowserPassword
const key = 'chessduel64:fics-auto-sign-in'
export type LoginAttempt = { id: number; login: FicsLogin }

function remembered() {
  try {
    const handle = localStorage.getItem(key)
    if (handle && isMemberHandle(handle)) return handle.toLowerCase()
  } catch {}
}

// Only this form accepts credentials. Never use the terminal, chat input,
// clipboard, URL or saved preferences as a password channel.
export function accountDialog(worker: Worker, restoreFocus: () => void) {
  const dialog = sheet('#fics-account', worker)
  const form = dialog.querySelector('form')!
  const handle = form.querySelector<HTMLInputElement>('#fics-handle')!
  const password = form.querySelector<HTMLInputElement>('#fics-password')!
  const remember = form.querySelector<HTMLInputElement>('#fics-remember')!
  const register = form.querySelector<HTMLAnchorElement>('#fics-register')!
  const error = form.querySelector<HTMLElement>('[role=alert]')!
  const Password = (window as Window & { PasswordCredential?: PasswordConstructor }).PasswordCredential
  const supported = !!(window.isSecureContext && window.top === window && Password && navigator.credentials)
  form.querySelector<HTMLElement>('.remember')!.hidden = !supported
  let sequence = 0
  let pending: { handle: string; credential?: BrowserPassword } | undefined
  function cancel() {
    sequence++
    pending = undefined
  }
  function forget() {
    cancel()
    try {
      localStorage.removeItem(key)
    } catch {}
    if (supported) void navigator.credentials.preventSilentAccess?.().catch(() => {})
  }
  function unavailable() {
    worker.postMessage({ type: 'notice', text: 'Automatic sign-in unavailable. Use browser autofill.' })
  }
  const reset = () => {
    form.reset()
    password.value = ''
    error.textContent = ''
  }
  const close = () => {
    reset()
    dialog.close()
  }
  form.onsubmit = (event) => {
    event.preventDefault()
    if (!window.isSecureContext) return
    const login = { handle: handle.value.trim(), password: password.value }
    if (!validLogin(login)) {
      const invalidHandle = !isMemberHandle(login.handle)
      error.textContent = invalidHandle
        ? 'Enter a registered handle of 3 to 17 letters.'
        : 'Use a FICS password with printable English characters.'
      if (invalidHandle) handle.focus()
      else password.focus()
      return
    }
    if (remembered()) forget()
    else cancel()
    if (supported && Password && remember.checked) {
      try {
        pending = {
          handle: login.handle.toLowerCase(),
          credential: new Password({ id: login.handle, password: login.password }),
        }
      } catch {
        unavailable()
      }
    }
    close()
    worker.postMessage({ type: 'login', id: sequence, login })
  }
  for (const button of form.querySelectorAll<HTMLButtonElement>('button[type=button]')) button.onclick = close
  dialog.onclose = () => {
    reset()
    restoreFocus()
  }
  window.addEventListener('pagehide', () => {
    cancel()
    close()
  })
  window.addEventListener('storage', (event) => {
    if (event.key === key || event.key === null) cancel()
  })
  return {
    dialog,
    forget,
    // undefined means a guest may connect. null keeps the account sheet open
    // without silently downgrading to a guest if a saved login is unavailable.
    async restore(): Promise<LoginAttempt | null | undefined> {
      const name = remembered()
      if (!name) return
      if (!supported || document.hidden || !navigator.onLine) return null
      const id = ++sequence
      try {
        const request = { password: true, mediation: 'silent', signal: AbortSignal.timeout(1500) } as const
        const credential = (await navigator.credentials.get(request)) as BrowserPassword | null
        if (id !== sequence || document.hidden || credential?.type !== 'password') return null
        const login = { handle: credential.id, password: credential.password }
        if (!validLogin(login) || login.handle.toLowerCase() !== name || name !== remembered()) return null
        pending = { handle: name }
        return { id, login }
      } catch {
        return null
      }
    },
    async result(id: number, verified?: string, rejected = false) {
      if (sequence !== id || !pending) return
      const attempt = pending
      pending = undefined
      if (verified?.toLowerCase() !== attempt.handle) {
        if (rejected && !attempt.credential) forget()
        return
      }
      if (!attempt.credential) return
      try {
        await navigator.credentials.store(attempt.credential)
        if (id === sequence) localStorage.setItem(key, attempt.handle)
      } catch {
        if (id === sequence) unavailable()
      }
    },
    open(registering: boolean) {
      if (dialog.open) return
      reset()
      const name = remembered()
      if (name && !registering) handle.value = name
      // A different handle must receive a fresh opt-in.
      remember.checked = false
      form.querySelector('fieldset')!.disabled = !window.isSecureContext
      form.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = !window.isSecureContext
      form.querySelector<HTMLElement>('.caption')!.textContent = registering ? 'Register at FICS' : 'Sign in to FICS'
      form.querySelector<HTMLElement>('.registration')!.hidden = !registering
      if (!window.isSecureContext) error.textContent = 'Open ChessDuel over HTTPS to sign in.'
      dialog.showModal()
      if (registering || !window.isSecureContext) register.focus()
      else handle.focus()
    },
  }
}
