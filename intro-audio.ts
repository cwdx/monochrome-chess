// A single 22 kHz channel. The score and the sound effects share a clock,
// but the footsteps, crown and shutter noises can play without the music.
// The browser and terminal play the same pitches with different synthesizers.
export const effectNotes: Record<string, number[]> = {
  move: [720],
  castle: [720, 515],
  capture: [410, 1260],
  tick: [1180],
  check: [1318, 2636],
  mic: [880],
  match: [659, 988],
  promotion: [523, 659, 784, 1046],
  mate: [392, 523, 659, 784, 1046],
  result: [784, 659, 523],
}

export const introRate = 22050
const tau = 2 * Math.PI
const hz = (key: number) => 440 * 2 ** ((key - 69) / 12)
type Mix = { sounds?: boolean; music?: boolean }

export function introSamples({ sounds = true, music = true }: Mix = {}) {
  const samples = new Float32Array(introRate * 5)
  if (!sounds && !music) return samples
  const mix = new Float64Array(samples.length)
  let seed = 4023
  const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1

  function note(start: number, seconds: number, wave: (time: number, fraction: number) => number) {
    const base = Math.round(start * introRate)
    const length = Math.round(seconds * introRate)
    for (let i = 0; i < length && i + base < mix.length; i++) mix[base + i] += wave(i / introRate, i / length)
  }

  function step(start: number, pitch: number, gain: number) {
    if (!sounds) return
    let knock = 0
    note(start, 0.125, (t, fraction) => {
      knock = knock * 0.46 + noise() * 0.54
      const phase = tau * pitch * t
      return (
        gain *
        (1 - fraction) *
        (0.7 * knock * Math.exp(-t * 121) +
          0.42 * Math.sin(phase) * Math.exp(-t * 46) +
          0.39 * Math.sin(phase * 1.71) * Math.exp(-t * 87) +
          0.45 * Math.sin(phase * 0.46) * Math.exp(-t * 49))
      )
    })
  }

  function brass(start: number, key: number, length: number, gain: number) {
    if (!music) return
    const pitch = hz(key)
    note(start, length + 0.15, (t) => {
      const envelope = Math.min(1, t / 0.023) * Math.exp(-t * 2.4 - Math.max(0, t - length) * 37)
      const p = tau * (t * pitch + Math.sin(5 * tau * t) * 0.009 - 0.09 * (1 - Math.exp(-86 * t)))
      return (
        gain *
        envelope *
        (0.54 * Math.sin(p) +
          0.27 * Math.sin(2 * p) +
          0.19 * Math.sin(3 * p) +
          0.08 * Math.sin(4 * p) +
          0.1 * Math.sin(5 * p) +
          0.05 * Math.sin(7 * p) +
          0.05 * Math.sin(8 * p) +
          0.02 * noise())
      )
    })
  }

  function lute(start: number, key: number, gain: number, length: number) {
    if (!music) return
    const pitch = hz(key)
    note(start, length, (t, fraction) => {
      let amp = 0
      for (let i = 1; i <= 6; i++) {
        const partial = Math.sin(tau * t * pitch * i * (1 + 0.00021 * i * i))
        amp += (partial / i) * Math.exp(-fraction * (4 + i * 0.94))
      }
      return gain * Math.min(t * 500, 1) * (amp + 0.15 * noise() * Math.exp(-190 * t)) * (1 - fraction ** 2)
    })
  }

  function bell(start: number, key: number, gain: number, length: number) {
    if (!sounds) return
    const pitch = hz(key)
    const partials = [
      [1, 0.8],
      [2.02, 0.33],
      [2.73, 0.11],
      [3.91, 0.13],
      [5.43, 0.09],
    ]
    note(start, length, (t, fraction) => {
      let value = 0
      for (const [i, amp] of partials) value += amp * Math.sin(tau * t * pitch * i) * Math.exp(-fraction * 2.5 * i)
      return value * gain * (1 - fraction) * Math.min(1, t * 400)
    })
  }

  // Six strides up the court, one note per footfall.
  for (let i = 0; i < 6; i++) {
    step(0.052 + i * 0.183, [427, 351, 456, 342, 424, 360][i], 0.22)
    lute(0.053 + i * 0.183, [50, 57, 62, 66, 69, 74][i], i % 2 ? 0.085 : 0.112, 0.61)
  }
  step(1.15, 189, 0.55)
  step(1.166, 481, 0.29)
  brass(1.18, 50, 0.24, 0.22)
  brass(1.18, 62, 0.2, 0.12)
  // The crown's launch, landing and considerably smaller second landing.
  if (sounds)
    note(
      1.22,
      0.38,
      (t, fraction) =>
        Math.sin(tau * (285 * t + 1050 * t * t + 0.1 * Math.sin(25 * t))) * 0.087 * Math.sin(Math.PI * fraction) ** 1.35
    )
  step(1.56, 252, 0.32)
  lute(1.59, 69, 0.083, 0.58)
  lute(1.686, 73, 0.102, 0.58)
  step(1.844, 748, 0.37)
  bell(1.85, 86, 0.155, 0.85)
  step(2.02, 836, 0.21)
  bell(2.04, 81, 0.083, 0.47)
  for (const k of [50, 57, 66, 74]) {
    brass(1.855, k, 0.48, k === 74 ? 0.118 : 0.097)
    lute(1.85 + (k - 50) * 0.003, k, 0.074, 0.98)
  }
  bell(2.467, 90, 0.081, 0.59)
  for (let j = 0; j < 28; j++) step(3.244 + 0.0206 * j + noise() * 0.006, 1630 - j * 33 + noise() * 200, 0.05)
  step(3.951, 268, 0.345)
  lute(3.97, 50, 0.07, 0.75)

  // Two early reflections, then quantise the entire performance to 8 bits.
  for (let j = 0; j < samples.length; j++) {
    const x = mix[j] + 0.105 * (mix[j - 1431] || 0) + 0.071 * (mix[j - 2222] || 0)
    samples[j] = Math.round(Math.tanh(x * 2.25) * 120) / 128
  }
  return samples
}

let prepared: { key: number; samples: Float32Array<ArrayBuffer> } | undefined

// Synthesize during the title countdown without starting an audio context.
export function prepareIntroAudio(options: Mix = {}) {
  const key = Number(options.music !== false) * 2 + Number(options.sounds !== false)
  if (prepared?.key !== key) prepared = { key, samples: introSamples(options) }
  return prepared.samples
}

export function playIntroAudio(ctx: AudioContext, elapsedMs = 0, options: Mix = {}): (letRing?: boolean) => void {
  if ((options.sounds === false && options.music === false) || elapsedMs >= 5000 || ctx.state === 'closed')
    return () => {}
  const origin = performance.now() - elapsedMs
  let source: AudioBufferSourceNode | undefined
  function start(offset: number) {
    if (offset >= 5000) return
    const samples = prepareIntroAudio(options)
    const buffer = ctx.createBuffer(1, samples.length, introRate)
    buffer.copyToChannel(samples, 0)
    const node = ctx.createBufferSource()
    node.buffer = buffer
    node.connect(ctx.destination)
    node.onended = () => {
      node.disconnect()
      source = undefined
    }
    source = node
    node.start(0, Math.max(0, offset) / 1000)
  }
  // Autoplay may be blocked. Never queue a suspended source that could
  // start at beat one on the player's first move.
  function resumed() {
    if (ctx.state !== 'running') return
    ctx.removeEventListener('statechange', resumed)
    start(performance.now() - origin)
  }
  if (ctx.state === 'running') start(elapsedMs)
  else ctx.addEventListener('statechange', resumed)
  return (letRing = false) => {
    ctx.removeEventListener('statechange', resumed)
    if (!letRing) {
      source?.stop()
      source = undefined
    }
  }
}
