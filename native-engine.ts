import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import type { Launch } from './engine.ts'

// The portable builds carry exactly the same GPL engine as the browser.
// Stockfish locates its sibling wasm file relative to the CommonJS entry.
declare const __STOCKFISH__: { js: string; wasm: string } | undefined
export const nativeEngine: Launch = (line, fail) => {
  const dir = mkdtempSync(join(tmpdir(), 'chessduel-'))
  const cleanup = () => rmSync(dir, { recursive: true, force: true })
  try {
    let engine = fileURLToPath(new URL('./node_modules/stockfish/bin/stockfish-19-lite-single.js', import.meta.url))
    if (typeof __STOCKFISH__ !== 'undefined') {
      engine = join(dir, 'engine.cjs')
      writeFileSync(engine, Buffer.from(__STOCKFISH__.js, 'base64'))
      writeFileSync(join(dir, 'engine.wasm'), Buffer.from(__STOCKFISH__.wasm, 'base64'))
    }
    const entry = join(dir, 'worker.cjs')
    writeFileSync(
      entry,
      `
      const { parentPort, workerData } = require('node:worker_threads')
      process.argv.length = 2
      const engine = require(workerData)()
      engine.listener = msg => parentPort.postMessage(msg)
      parentPort.on('message', command => engine.processCommand(command))
    `
    )
    const worker = new Worker(entry, { workerData: engine })
    process.once('exit', cleanup)
    worker.on('message', line)
    worker.on('error', fail)
    worker.on('exit', () => {
      process.off('exit', cleanup)
      cleanup()
      fail()
    })
    worker.unref()
    return {
      send: (msg) => worker.postMessage(msg),
      close: () => {
        void worker.terminate()
      },
    }
  } catch (error) {
    cleanup()
    throw error
  }
}
