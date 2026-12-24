import { installCommand } from './site.ts'
import { sheet } from './web-sheet.ts'

export const rivalsKey = 'chessduel64-rivals-v1'

// The browser owns the file picker, clipboard and IME. Keep those permissions
// out of the game worker, and never send a game or invitation automatically.
function download(filename: string, data: Blob) {
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(data)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}

export function gameFiles(worker: Worker) {
  const library = 'chessduel64-library-v1'
  const notice = (text: string) => worker.postMessage({ type: 'notice', text })
  const dialog = sheet('#transfer', worker)
  const form = dialog.querySelector('form')!
  for (const button of form.querySelectorAll<HTMLButtonElement>('.close-box, [value=cancel]'))
    button.onclick = () => dialog.close('cancel')
  const label = dialog.querySelector('label')!
  const input = dialog.querySelector('input')!
  const install = dialog.querySelector<HTMLElement>('#install-info')!
  const command = install.querySelector('textarea')!
  const submit = dialog.querySelector<HTMLButtonElement>('button[value="ok"]')!
  const extras = dialog.querySelector<HTMLElement>('#finish-files')!
  const status = extras.querySelector('p')!
  const hint = status.textContent
  const buttons = extras.querySelectorAll('button')
  let job: Worker | undefined
  function stop() {
    job?.terminate()
    job = undefined
    for (const button of buttons) button.disabled = false
  }
  buttons.forEach((button, i) => {
    button.onclick = () => {
      if (job || extras.hidden || !dialog.open) return
      for (const item of buttons) item.disabled = true
      status.textContent = i ? 'Drawing the finish…' : 'Preparing the game sheet…'
      const fail = () => {
        stop()
        status.textContent = 'Could not prepare this file. You can still copy the link.'
      }
      try {
        job = new Worker(new URL('./finish-worker.ts', import.meta.url), { type: 'module' })
        job.onerror = fail
        job.onmessage = ({ data }) => {
          stop()
          if (!dialog.open) return
          download(i ? 'ChessDuel-64.gif' : 'ChessDuel-64.html', data)
          status.textContent = hint
        }
        job.postMessage({ url: input.value, gif: Boolean(i) })
      } catch {
        fail()
      }
    }
  })
  const open = (type: 'note' | 'share' | 'install', value: string) => {
    dialog.returnValue = ''
    const installing = type === 'install'
    const note = type === 'note'
    const field = installing ? command : input
    const finish = type === 'share' && value.includes('#finish=')
    input.hidden = installing
    install.hidden = !installing
    extras.hidden = !finish
    status.textContent = hint
    label.htmlFor = field.id
    if (installing) label.textContent = 'Install in Terminal'
    else if (note) label.textContent = 'Note for this position'
    else label.textContent = finish ? 'Share this puzzle' : 'Invite a Friend'
    dialog.querySelector<HTMLElement>('#invite-info')!.hidden = type !== 'share' || finish
    field.value = value
    field.readOnly = !note
    input.maxLength = note ? 100 : 8192
    submit.textContent = note ? 'Save' : installing ? 'Copy command' : 'Copy link'
    dialog.onclose = stop
    form.onsubmit = async (event) => {
      if (note) return worker.postMessage({ type: 'note', text: field.value })
      // Clipboard access on mobile needs the original tap.
      event.preventDefault()
      try {
        await navigator.clipboard.writeText(value)
        dialog.close()
        notice(installing ? 'Install command copied.' : 'Link copied.')
      } catch {
        label.textContent = installing ? 'Copy the selected command' : 'Select and copy the link below.'
        field.focus()
        field.select()
      }
    }
    dialog.showModal()
    if (note) field.select()
    else submit.focus()
  }
  return {
    dialog,
    reset() {
      localStorage.removeItem(library)
      localStorage.removeItem(rivalsKey)
    },
    read(key = library) {
      try {
        return JSON.parse(localStorage.getItem(key) ?? '[]')
      } catch {
        return []
      }
    },
    save(entries: unknown, key = library) {
      try {
        localStorage.setItem(key, JSON.stringify(entries))
      } catch {
        notice(key === library ? 'Browser storage unavailable. Export a PGN to keep this game.' : 'Could not save your FICS list.')
      }
    },
    install() {
      const value = installCommand(window.location.origin)
      if (!value) return notice('Open the HTTPS site to install.')
      open('install', value)
    },
    share(hash: string) {
      const url = new URL(location.pathname, location.origin)
      url.hash = hash
      open('share', url.href)
    },
    note: (text: string) => open('note', text),
    export(text: string) {
      download('ChessDuel-64.pgn', new Blob([text], { type: 'application/x-chess-pgn' }))
    },
    import() {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = '.pgn,.txt,application/x-chess-pgn,text/plain'
      input.onchange = async () => {
        const file = input.files?.[0]
        if (!file) return
        if (file.size > 200000) return notice('Choose a PGN smaller than 200 KB.')
        try {
          worker.postMessage({ type: 'import', text: await file.text() })
        } catch {
          notice('Could not read that file.')
        }
      }
      input.click()
    },
  }
}
