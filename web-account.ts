import { validLogin } from './fics-browser.ts'

// Only this form accepts credentials. Never use the terminal, chat input,
// clipboard, URL or saved preferences as a password channel.
export function accountDialog(worker: Worker, restoreFocus: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#fics-account')!
  const form = dialog.querySelector('form')!
  const handle = form.querySelector<HTMLInputElement>('#fics-handle')!
  const password = form.querySelector<HTMLInputElement>('#fics-password')!
  const register = form.querySelector<HTMLAnchorElement>('#fics-register')!
  const error = form.querySelector<HTMLElement>('[role=alert]')!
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
      error.textContent = /^guest$/i.test(login.handle)
        ? 'Use your registered FICS handle.'
        : 'Use a FICS password with printable English characters.'
      return
    }
    close()
    worker.postMessage({ type: 'login', login })
  }
  for (const button of form.querySelectorAll<HTMLButtonElement>('button[type=button]')) button.onclick = close
  dialog.onclose = () => {
    reset()
    restoreFocus()
  }
  window.addEventListener('pagehide', close)
  return {
    dialog,
    open(registering: boolean) {
      if (dialog.open) return
      reset()
      form.querySelector('fieldset')!.disabled = !window.isSecureContext
      form.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = !window.isSecureContext
      form.querySelector<HTMLElement>('.registration')!.hidden = !registering
      if (!window.isSecureContext) error.textContent = 'Open ChessDuel over HTTPS to sign in.'
      dialog.showModal()
      if (registering || !window.isSecureContext) register.focus()
      else handle.focus()
    },
  }
}
