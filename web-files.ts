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
  const dialog = document.querySelector<HTMLDialogElement>('#transfer')!
  dialog.querySelector<HTMLButtonElement>('.close-box')!.onclick = () => dialog.close('cancel')
  const label = dialog.querySelector('label')!
  const field = dialog.querySelector('input')!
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
        job.postMessage({ url: field.value, gif: Boolean(i) })
      } catch {
        fail()
      }
    }
  })
  const open = (type: 'note' | 'share', value: string) => {
    dialog.returnValue = ''
    const share = type === 'share'
    extras.hidden = !share || !value.includes('#finish=')
    status.textContent = hint
    label.textContent = share
      ? value.includes('#finish=')
        ? 'Share this puzzle'
        : 'Invite a friend · Keep this game open'
      : 'Note for this position'
    field.value = value
    field.readOnly = share
    field.maxLength = share ? 8192 : 100
    submit.textContent = share ? 'Copy link' : 'Save'
    dialog.onclose = () => {
      stop()
      if (dialog.returnValue !== 'ok') return
      if (!share) worker.postMessage({ type: 'note', text: field.value })
      else
        void Promise.resolve()
          .then(() => navigator.clipboard.writeText(value))
          .then(() => notice('Link copied.'))
          .catch(() => {
            dialog.returnValue = ''
            label.textContent = 'Select and copy the link below.'
            dialog.showModal()
            field.select()
          })
    }
    dialog.showModal()
    field.select()
  }
  return {
    dialog,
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
