import { eveVite } from "eve/vite"
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [eveVite()],
  worker: { format: "es" },
  build: { rolldownOptions: { input: ['index.html', 'study.html'] } },
  // Vite replaces process.env in browser bundles. Tell tui which TTY it has.
  define: { 'process.env': { TERM: 'xterm-ghostty', COLORTERM: 'truecolor' } },
})
