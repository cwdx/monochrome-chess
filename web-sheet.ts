import { label, mono, prose, textWidth } from './font.ts'
import { Surface } from './ink.ts'
import { box, button, checkbox, sheetFrame } from './mac.ts'

// Use the game's ink for everything around the text fields. The browser
// keeps focus, hit targets, autofill and selection. Never read a password here.
export function sheet(selector: string, worker: Worker) {
  const dialog = document.querySelector<HTMLDialogElement>(selector)!
  dialog.addEventListener('toggle', () => worker.postMessage({ type: 'form', open: dialog.open }))
  const form = dialog.querySelector('form')!
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  form.prepend(canvas)
  const title = form.querySelector<HTMLElement>('.caption')!

  function paint() {
    if (!dialog.open) return
    const paragraphs = new Map<HTMLElement, string[]>()
    for (const p of form.querySelectorAll('p')) {
      if (!p.offsetWidth) continue
      const lines: string[] = []
      let line = ''
      for (const word of p.textContent.trim().split(/\s+/)) {
        if (line && textWidth(line + ' ' + word) > p.offsetWidth) {
          lines.push(line)
          line = ''
        }
        line += (line ? ' ' : '') + word
      }
      lines.push(line)
      p.style.height = lines.length * 16 + 'px'
      paragraphs.set(p, lines)
    }
    // Show the command in the same fixed pitch as the Vizier. Focusing it
    // exposes the real field so a failed clipboard write still allows copying.
    const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      '#install-info:not([hidden]) textarea, #transfer-text[readonly]:not([hidden])'
    )
    const cols = Math.max(1, Math.floor(((field?.offsetWidth ?? 0) - 14) / 7))
    if (field instanceof HTMLTextAreaElement) field.rows = Math.ceil(field.value.length / cols)
    const w = (canvas.width = form.offsetWidth)
    const h = (canvas.height = form.offsetHeight)
    const s = new Surface(w, h)
    sheetFrame(s, 0, 0, w, h, title.textContent.trim())
    if (field?.offsetWidth) {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height, value } = field
      box(s, x, y, width, height, false)
      if (field instanceof HTMLInputElement)
        mono(s, x + 7, y + 13, value.length <= cols ? value : value.slice(0, cols - 1) + '…')
      else {
        for (let i = 0; i < field.rows; i++)
          mono(s, x + 7, y + 9 + i * 16, value.slice(i * cols, (i + 1) * cols))
      }
    }
    for (const [p, lines] of paragraphs)
      lines.forEach((line, i) => prose(s, p.offsetLeft, p.offsetTop + i * 16, line))
    for (const el of form.querySelectorAll<HTMLElement>('fieldset label, button:not(.close-box), a')) {
      const { offsetLeft: x, offsetTop: y, offsetWidth: width, offsetHeight: height } = el
      if (!width) continue
      const text = el.textContent.trim()
      const mid = y + (height >> 1)
      if (el.matches('.remember')) checkbox(s, x, mid - 6, text, el.querySelector('input')!.checked)
      else if (el.matches('label')) label(s, x, mid - 5, text)
      else button(s, x + 6, mid - 10, width - 12, text, el.matches('[value=ok]'))
    }
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(w, h)
    s.rgba(image.data)
    ctx.putImageData(image, 0, 0)
  }
  new ResizeObserver(paint).observe(form)
  new MutationObserver(paint).observe(dialog, { childList: true, subtree: true, attributeFilter: ['open', 'hidden'] })
  form.onchange = paint
  return dialog
}
