import { eveVite } from "eve/vite"
import { defineConfig } from 'vite'
import { label, width } from './font.ts'
import { engraving } from './gif.ts'
import { Surface, P } from './ink.ts'
import { box } from './mac.ts'
import { stamp } from './staunton.ts'

// The first frame must be visible before WTerm or its WASM has loaded.
function opening() {
  const text = 'Opening ChessDuel 64…'
  const s = new Surface(width(text) + 86, 66)
  s.bits.fill(P)
  box(s, 1, 1, s.width - 2, s.height - 2, false)
  box(s, 4, 4, s.width - 8, s.height - 8, false)
  stamp(s, { color: 'black', role: 'knight' }, 33, 33)
  label(s, 63, 27, text)
  const gif = engraving(s.width, s.height)
  gif.frame(s, 0)
  return `<img id="opening" alt="${text}" src="data:image/gif;base64,${Buffer.from(gif.finish()).toString('base64')}">`
}

export default defineConfig({
  plugins: [
    eveVite(),
    { name: 'opening', transformIndexHtml: html => html.replace('<!--opening-->', opening) },
  ],
  worker: { format: "es" },
  build: { rolldownOptions: { input: ['index.html', 'study.html'] } },
  // Vite replaces process.env in browser bundles. Tell tui which TTY it has.
  define: { 'process.env': { TERM: 'xterm-ghostty', COLORTERM: 'truecolor' } },
})
