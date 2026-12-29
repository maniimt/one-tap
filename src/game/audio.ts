/**
 * Zero-dependency Web Audio API harmonic synthesizer.
 * Instant zero-load tactile sound effects tailored to combo progression.
 */

const PENTATONIC_HZ = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
]

class SoundEngine {
  private ctx: AudioContext | null = null
  private enabled = true

  setEnabled(value: boolean) {
    this.enabled = value
  }

  unlock() {
    if (typeof window === 'undefined') return
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        this.ctx = new AudioCtx()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined)
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null
    if (!this.ctx) this.unlock()
    if (!this.ctx || this.ctx.state !== 'running') return null
    return this.ctx
  }

  playTapStart() {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(320, now)
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.08)
    gain.gain.setValueAtTime(0.11, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.11)
  }

  playHit(combo: number, perfect: boolean) {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    const noteIndex = Math.min(Math.max(combo - 1, 0), PENTATONIC_HZ.length - 1)
    const baseFreq = PENTATONIC_HZ[noteIndex]

    // Fundamental ping
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = perfect ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(baseFreq, now)
    osc.frequency.exponentialRampToValueAtTime(baseFreq * (perfect ? 1.03 : 1.01), now + 0.09)
    gain.gain.setValueAtTime(perfect ? 0.19 : 0.14, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + (perfect ? 0.24 : 0.16))
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.26)

    // Sparkling fifth harmonic for PERFECT taps
    if (perfect) {
      const over = ctx.createOscillator()
      const og = ctx.createGain()
      over.type = 'sine'
      over.frequency.setValueAtTime(baseFreq * 1.5, now + 0.025)
      og.gain.setValueAtTime(0.12, now + 0.025)
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.28)
      over.connect(og)
      og.connect(ctx.destination)
      over.start(now + 0.025)
      over.stop(now + 0.3)
    }
  }

  playMiss() {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sawtooth'
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(420, now)
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.24)

    osc.frequency.setValueAtTime(175, now)
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.26)
    gain.gain.setValueAtTime(0.18, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.3)
  }

  playLevelUnlock() {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now + i * 0.055)
      gain.gain.setValueAtTime(0.09, now + i * 0.055)
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.055 + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + i * 0.055)
      osc.stop(now + i * 0.055 + 0.26)
    })
  }

  playNewBest() {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    const chord = [523.25, 659.25, 783.99, 1046.5]
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      const start = now + idx * 0.075
      osc.frequency.setValueAtTime(freq, start)
      gain.gain.setValueAtTime(0.12, start)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + 0.48)
    })
  }

  playTick() {
    const ctx = this.getContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, now)
    gain.gain.setValueAtTime(0.06, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.06)
  }
}

export const soundEngine = new SoundEngine()
