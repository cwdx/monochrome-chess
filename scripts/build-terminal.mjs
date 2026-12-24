import { createHash } from 'node:crypto'
import { home } from '../site.ts'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { build } from 'vite'

// Use Vite's Node resolver without the website's Eve plugin, browser
// environment substitutions or public assets. Keep the real terminal's env.
const { output } = await build({
  configFile: false,
  define: {
    __STOCKFISH__: JSON.stringify(
      Object.fromEntries(
        ['js', 'wasm'].map((ext) => [
          ext,
          readFileSync('node_modules/stockfish/bin/stockfish-19-lite-single.' + ext, 'base64'),
        ])
      )
    ),
  },
  envDir: false,
  ssr: { noExternal: true },
  build: {
    ssr: 'cli.ts',
    target: 'node24',
    write: false,
    license: true,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const cli = output.find((item) => item.type === 'chunk' && item.isEntry)
const notices = output.find((item) => item.type === 'asset' && item.fileName === '.vite/license.md')
if (!cli || !notices || output.length !== 2 || ![...cli.imports, ...cli.dynamicImports].every(isBuiltin))
  throw new Error('Expected one standalone Node entry and its licence notices.')

const path = 'bin/chessduel64.mjs'
const licenses = readFileSync('LICENSE', 'utf8') + '\n' + notices.source
mkdirSync('bin', { recursive: true })
writeFileSync(
  path,
  `#!/usr/bin/env node
// ChessDuel 64 · GPL-3.0-or-later
// Stockfish.js 19 Lite © Chess.com, LLC, distributed under GPLv3
// Corresponding source https://github.com/nmrugg/stockfish.js/tree/v19.0.2
// Source and build instructions at https://github.com/cwdx/monochrome-chess
${cli.code}
/*!
${licenses.replaceAll('*/', '* /')}
*/
`
)
chmodSync(path, 0o755)
console.log('Built ' + path)

if (process.argv.includes('--web')) {
  const bundle = readFileSync(path)
  const digest = createHash('sha256').update(bundle).digest('hex')
  const installer = readFileSync('scripts/install.sh', 'utf8').replace('__SITE__', home).replace('__DIGEST__', digest)
  writeFileSync('public/chessduel64.mjs', bundle)
  writeFileSync('public/install.sh', installer)
}
