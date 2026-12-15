// Keep ONNX and its model off both the UI thread and the chess worker.
import { env } from 'onnxruntime-web'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { fromHub, type ParakeetModel } from 'parakeet.js'

env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }
let model: ParakeetModel | undefined
let loading: Promise<ParakeetModel> | undefined
async function load(gpu: boolean) {
  let last = -1
  return fromHub('parakeet-tdt-0.6b-v3', {
    backend: gpu ? 'webgpu' : 'wasm', encoderQuant: gpu ? 'fp16' : 'int8', decoderQuant: 'int8',
    progress: ({loaded, total, file}: { loaded: number; total: number; file: string }) => {
      if (!file.startsWith('encoder') || !total) return
      const percent = Math.floor(loaded * 100 / total)
      if (percent !== last) self.postMessage({ progress: last = percent })
    },
  })
}

self.onmessage = async ({data}) => {
  const {id, samples, gpu, final} = data
  try {
    if (!samples) {
      loading ??= load(gpu)
      model = await loading
      self.postMessage({ id, ready: true })
    } else if (model) {
      const result = await model.transcribe(samples, 16000)
      self.postMessage({ id, final, text: result.utterance_text.trim() })
    }
  } catch (error) {
    console.warn('Speech recognition failed', error)
    self.postMessage({id, failed: true})
  }
}
