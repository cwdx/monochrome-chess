import { defineConfig } from 'vite'

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'study.html'] } },
  // Vite replaces process.env in browser bundles. Tell tui which TTY it has.
  define: { 'process.env': { TERM: 'xterm-ghostty', COLORTERM: 'truecolor' } },
})
