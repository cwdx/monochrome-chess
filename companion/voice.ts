import type { GameAudio } from './audio.ts'

export class Voice {
  private engine?: Worker
  private input?: MediaStream
  private context?: AudioContext
  private id = 0
  private gpu = false
  private channel: Worker
  private audio: GameAudio
  private chunks: Float32Array[] = []
  private silent = 0
  private talking = false
  private decoding = false
  private finishing = false
  private continuous = false
  private held = false
  private timeout?: number
  private stale = false

  constructor(worker: Worker, audio: GameAudio) {
    this.channel = worker
    this.audio = audio
  }
  get active() { return !!this.context }
  private status(mic: string, partial = '') {
    this.channel.postMessage({type:'voice', mic, partial, listening: this.active && this.continuous})
  }
  changed() { if (this.talking || this.finishing) this.stale = true }

  stop(reason = '') {
    ++this.id
    clearTimeout(this.timeout)
    this.input?.getTracks().forEach(track => track.stop())
    this.input = undefined
    void this.context?.close()
    this.context = undefined
    this.reset()
    this.status(reason)
  }
  private reset() {
    this.chunks = []
    this.silent = 0
    this.talking = this.decoding = this.finishing = this.stale = false
  }
  release() {
    if (!this.active || !this.held) return
    this.held = false
    if (this.talking) this.finish()
    else this.stop()
  }

  async start(continuous: boolean, held = false) {
    if (this.active) return this.stop()
    if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode)
      return this.status('Mic unavailable here')
    this.audio.interrupt()
    this.continuous = continuous
    this.held = held
    const id = ++this.id
    this.context = new AudioContext()
    void this.context.resume()
    this.status('Preparing Parakeet…')
    try {
      if (!this.engine) {
        const adapter = await navigator.gpu?.requestAdapter().catch(() => null)
        if (this.id !== id) return
        this.gpu = !this.cpuOnly && !!adapter?.features.has('shader-f16') && !/Android|iPhone|iPad/i.test(navigator.userAgent)
        const size = this.gpu ? '1.26 GB' : '670 MB'
        let allowed = false
        try { allowed = localStorage.getItem('rook-parakeet') === size } catch {}
        if (!allowed && !window.confirm('Load NVIDIA Parakeet from Hugging Face (' + size + ', cached when possible)? Speech is recognised on this device. Questions and board positions go to Eve on Vercel.')) return this.stop()
        this.engine = new Worker(new URL('./parakeet.ts', import.meta.url), {type:'module'})
        this.engine.onerror = () => this.failure()
        this.engine.onmessage = ({data}) => {
          if (data.failed) return this.failure()
          if (data.progress !== undefined) {
            if (this.active) this.status(data.progress < 100 ? 'Parakeet ' + data.progress + '%' : 'Starting Parakeet…')
            return
          }
          if (this.id !== data.id) return
          if (data.ready) {
            try { localStorage.setItem('rook-parakeet', this.gpu ? '1.26 GB' : '670 MB') } catch {}
            void this.listen(id)
          } else {
            this.decoding = false
            if (data.final) {
              const stale = this.stale
              this.reset()
              if (!this.continuous) this.stop()
              else this.status('Listening…')
              if (stale) this.status('Board changed. Repeat move.')
              else if (data.text) this.channel.postMessage({type:'desk', key:'submit', value:data.text})
              else this.status('No speech recognised.')
            } else if (this.finishing) this.decode(true)
            else this.status('Hearing…', data.text)
          }
        }
      }
      this.engine.postMessage({id, gpu:this.gpu})
    } catch { this.failure() }
  }

  private failure() {
    this.engine?.terminate()
    this.engine = undefined
    if (this.gpu && this.active && window.confirm('GPU speech unavailable. Try the 670 MB CPU model instead?')) {
      this.gpu = false
      this.cpuOnly = true
      const continuous = this.continuous
      this.stop()
      void this.start(continuous)
    } else this.stop('Parakeet unavailable')
  }
  private cpuOnly = false
  private async listen(id: number) {
    try {
      const ctx = this.context!
      const input = await navigator.mediaDevices.getUserMedia({audio: {echoCancellation:true, noiseSuppression:true, channelCount:1}})
      if (this.id !== id) { input.getTracks().forEach(t => t.stop()); return }
      this.input = input
      input.getAudioTracks()[0].onended = () => this.stop()
      await ctx.audioWorklet.addModule('/pcm.js')
      if (this.id !== id) return
      const tap = new AudioWorkletNode(ctx,'chess-mic')
      tap.port.onmessage = ({data}) => { if (id === this.id) this.feed(data) }
      ctx.createMediaStreamSource(input).connect(tap).connect(ctx.destination)
      this.status('Listening…')
      this.audio.play('mic')
      if (!this.continuous) this.timeout = window.setTimeout(() => {
        if (this.talking) this.finish()
        else this.stop('No speech heard')
      }, 15000)
    } catch { if (this.id === id) this.stop('Check microphone access') }
  }

  // Keep 200 ms of pre-roll. Interim results are display-only. At most one
  // decode is active, and only a final utterance can submit a command.
  private feed(frame: Float32Array) {
    if (this.finishing || window.speechSynthesis?.speaking) return
    let sum = 0
    for (const v of frame) sum += v * v
    const loud = sum / frame.length > 0.00018
    this.chunks.push(frame)
    if (!this.talking && !loud) {
      if (this.chunks.length > 4) this.chunks.shift()
      return
    }
    if (!this.talking) {
      this.talking = true
      this.channel.postMessage({type:'desk', key:'interrupt'})
    }
    this.silent = loud ? 0 : this.silent + 1
    if ((!this.held && this.silent >= 9) || this.chunks.length >= 240) this.finish()
    else if (!this.decoding && this.chunks.length % 20 === 0 && loud) this.decode(false)
  }

  private finish() {
    if (this.finishing) return
    this.finishing = true
    this.status('Transcribing…')
    if (!this.decoding) this.decode(true)
  }

  private decode(final: boolean) {
    this.decoding = true
    const samples = new Float32Array(this.chunks.length * 800)
    this.chunks.forEach((chunk, i) => samples.set(chunk, i * 800))
    this.engine?.postMessage({id:this.id, samples, final}, [samples.buffer])
  }
}
