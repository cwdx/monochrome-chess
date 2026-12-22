import type { Launch } from './engine.ts'
import script from 'stockfish/bin/stockfish-19-lite-single.js?url'
import binary from 'stockfish/bin/stockfish-19-lite-single.wasm?url'

export const webEngine: Launch = (line, fail) => {
  const worker = new Worker(script + '#' + encodeURIComponent(new URL(binary, location.href).href))
  worker.onmessage = (e) => {
    if (typeof e.data === 'string') line(e.data)
  }
  worker.onerror = fail
  return { send: (command) => worker.postMessage(command), close: () => worker.terminate() }
}
