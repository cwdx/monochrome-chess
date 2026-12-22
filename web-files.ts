// The browser owns the file picker, clipboard and IME. Keep those permissions
// out of the game worker, and never send a game or invitation automatically.
export function gameFiles(worker: Worker) {
  const library = 'chessduel64-library-v1'
  const notice = (text: string) => worker.postMessage({ type: 'notice', text })
  const dialog = document.querySelector<HTMLDialogElement>('#transfer')!
  dialog.querySelector<HTMLButtonElement>('.close-box')!.onclick = () => dialog.close('cancel')
  const label = dialog.querySelector('label')!
  const field = dialog.querySelector('input')!
  const submit = dialog.querySelector<HTMLButtonElement>('button[value="ok"]')!
  const open = (type: 'note' | 'share', value: string) => {
    dialog.returnValue = ''
    const share = type === 'share'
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
    read() {
      try {
        return JSON.parse(localStorage.getItem(library) ?? '[]')
      } catch {
        return []
      }
    },
    save(entries: unknown) {
      try {
        localStorage.setItem(library, JSON.stringify(entries))
      } catch {
        notice('Browser storage unavailable. Export a PGN to keep this game.')
      }
    },
    share(hash: string) {
      const url = new URL(location.pathname, location.origin)
      url.hash = hash
      open('share', url.href)
    },
    note: (text: string) => open('note', text),
    export(text: string) {
      const a = document.createElement('a')
      a.download = 'ChessDuel-64.pgn'
      a.href = URL.createObjectURL(new Blob([text], { type: 'application/x-chess-pgn' }))
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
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
