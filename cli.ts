import { start } from './app.ts'
await start(process.argv.includes('--2d')).done()
