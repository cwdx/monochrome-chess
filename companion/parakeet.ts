// Keep ONNX and its model off both the UI thread and the chess worker.
import { env } from 'onnxruntime-web'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { fromUrls, getModelFile, type ParakeetModel } from 'parakeet.js'

const repo = 'ysdede/parakeet-tdt-0.6b-v3-onnx'
const runtime = new URL(wasm, self.location.href).href
env.wasm.wasmPaths = { wasm: runtime }
let model: ParakeetModel | undefined
let loading: Promise<ParakeetModel | undefined> | undefined

// Read the same cache as parakeet.js 1.4.4. Background warmup must never
// fall through to a model download, even if only one file has been evicted.
function cached(files: string[]): Promise<Blob[] | undefined> {
  return new Promise((resolve) => {
    const open = indexedDB.open('parakeet-cache-db', 1)
    open.onupgradeneeded = () => open.transaction?.abort()
    open.onblocked = open.onerror = () => resolve(undefined)
    open.onsuccess = () => {
      const db = open.result
      if (!db.objectStoreNames.contains('file-store')) { db.close(); return resolve(undefined) }
      const tx = db.transaction('file-store')
      const requests = files.map(name => tx.objectStore('file-store').get('hf-' + repo + '-main--' + name))
      tx.oncomplete = () => {
        const values = requests.map(r => r.result)
        resolve(values.every(blob => blob instanceof Blob && blob.size) ? values : undefined)
      }
      tx.onabort = () => resolve(undefined)
      db.close()
    }
  })
}

async function load(gpu: boolean, authorized: boolean) {
  const encoder = gpu ? 'encoder-model.fp16.onnx' : 'encoder-model.int8.onnx'
  const decoder = 'decoder_joint-model.int8.onnx'
  const files = [encoder, decoder, 'vocab.txt']
  const blobs = await cached(files).catch(() => undefined)
  if (!blobs && !authorized) return
  let last = -1
  function progress({ loaded, total, file }: { loaded: number; total: number; file: string }) {
    if (file !== encoder || !total) return
    const percent = Math.min(99, Math.floor(loaded * 100 / total))
    if (percent !== last) self.postMessage({ progress: last = percent })
  }
  self.postMessage({ stage: blobs ? 'Loading cached Parakeet' : 'Downloading Parakeet' })
  // These exports are self-contained. Fetch them and our fingerprinted WASM
  // concurrently, without listing the Hub repository on every page load.
  const [urls, binary] = await Promise.all([
    blobs ? blobs.map(b => URL.createObjectURL(b)) :
      Promise.all(files.map(name => getModelFile(repo, name, { progress }))),
    fetch(runtime).then(r => r.ok ? r.arrayBuffer() : undefined).catch(() => undefined),
  ])
  if (binary) env.wasm.wasmBinary = binary
  self.postMessage({ stage: 'Starting Parakeet' })
  const [encoderUrl, decoderUrl, tokenizerUrl] = urls
  try {
    return await fromUrls({
      encoderUrl, decoderUrl, tokenizerUrl, backend: gpu ? 'webgpu' : 'wasm',
      filenames: { encoder, decoder }, preprocessorBackend: 'js',
    })
  } finally {
    for (const url of urls) URL.revokeObjectURL(url)
    env.wasm.wasmBinary = undefined
  }
}

self.onmessage = async ({data}) => {
  const {id, samples, gpu, final, warm} = data
  try {
    if (!samples) {
      loading ??= load(gpu, data.authorized === true)
      model = await loading
      if (!model) {
        loading = undefined
        return self.postMessage({ id, miss: true, warm })
      }
      self.postMessage({ id, ready: true, warm })
    } else if (model) {
      const result = await model.transcribe(samples, 16000)
      self.postMessage({ id, final, text: result.utterance_text.trim() })
    }
  } catch (error) {
    console.warn('Speech recognition failed', error)
    self.postMessage({id, failed: true})
  }
}
