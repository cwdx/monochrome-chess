import type { AudioSettings } from './panel.ts'

export function savedAudio(): AudioSettings {
  const saved = document.cookie.match(/(?:^|; )rook-audio=([01])([01])(?:;|$)/)
  return { sounds: saved?.[1] !== '0', speech: saved?.[2] === '1' }
}

export class GameAudio {
  settings = savedAudio()
  private context?: AudioContext

  unlock() {
    if (!window.AudioContext) return
    this.context ??= new AudioContext()
    if (this.context.state === 'suspended') void this.context.resume()
    return this.context
  }

  configure({sounds, speech}: AudioSettings) {
    this.settings = { sounds, speech }
    document.cookie = 'rook-audio=' + Number(sounds) + Number(speech) + '; Path=/; Max-Age=31536000; SameSite=Lax'
    if (!speech) this.interrupt()
    if (sounds) this.play('mic')
  }

  interrupt() { window.speechSynthesis?.cancel() }
  say(message: string) {
    if (!window.speechSynthesis || !this.settings.speech) return
    this.interrupt()
    const voice = new SpeechSynthesisUtterance(message)
    voice.lang = 'en-US'
    voice.rate = 1.05
    speechSynthesis.speak(voice)
  }

  play(name: string) {
    const ctx = this.context
    if (!ctx || !this.settings.sounds || ctx.state !== 'running') return
    // A short falling pitch and a second resonant mode give the piece a wooden attack.
    function note(hz: number, offset: number, duration: number, volume: number, drop = 1) {
      const osc = ctx!.createOscillator(), amp = ctx!.createGain()
      const t = ctx!.currentTime + offset
      osc.frequency.setValueAtTime(hz,t)
      osc.frequency.exponentialRampToValueAtTime(hz * drop,t + duration)
      amp.gain.setValueAtTime(0,t)
      amp.gain.linearRampToValueAtTime(volume,t + 0.003)
      amp.gain.exponentialRampToValueAtTime(0.0001,t + duration)
      osc.connect(amp).connect(ctx!.destination)
      osc.start(t)
      osc.stop(t + duration + 0.01)
    }
    const tap = (base: number, start: number) => {
      note(base,start,0.115,0.23,0.5)
      note(base * 2.76,start,0.047,0.095,0.74)
    }
    if (name === 'move' || name === 'castle') tap(720,0)
    if (name === 'castle') tap(515,0.095)
    if (name === 'capture') { tap(410,0); tap(1260,0.021) }
    if (name === 'tick') note(1180,0,0.04,0.045)
    if (name === 'check') { note(1318,0.09,0.37,0.075); note(2636,0.09,0.18,0.036) }
    const tunes: Record<string,number[]> = {
      mic: [880], match: [659,988], promotion: [523,659,784,1046], mate: [392,523,659,784,1046], result: [784,659,523],
    }
    tunes[name]?.forEach((hz,i) => note(hz, i * 0.095, name === 'mic' ? 0.08 : 0.33, 0.075))
  }
}
