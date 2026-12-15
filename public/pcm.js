// Accumulate 50 ms of mono samples, keeping the worklet allocation rate low.
class ChessMic extends AudioWorkletProcessor {
  frame = new Float32Array(800)
  index = 0
  phase = 0
  sum = 0
  count = 0
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const sample of channel) {
      this.sum += sample
      this.count++
      this.phase += 16000
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate
        this.frame[this.index++] = this.sum / this.count
        this.count = this.sum = 0
        if (this.index === 800) {
          this.port.postMessage(this.frame, [this.frame.buffer])
          this.frame = new Float32Array(800)
          this.index = 0
        }
      }
    }
    return true
  }
}
registerProcessor('chess-mic', ChessMic)
