import { getEnvironmentForLevel, getThemeById } from '../config/environments'
import { MODE_MAP } from '../config/modes'
import { createPrng, generateNonce, getDailySeed, getUtcDateKey, randomSeed } from '../lib/prng'
import type {
  ChallengePayload,
  EnvironmentTheme,
  GameMode,
  GamePhase,
  MovementPattern,
  RunSummary,
  TapEvent,
} from '../types/game'
import { soundEngine } from './audio'
import { triggerHaptic } from './haptics'

const TAU = Math.PI * 2
const HALF_PI = Math.PI / 2

function normalizeAngle(rad: number): number {
  const m = rad % TAU
  return m < 0 ? m + TAU : m
}

function signedAngleDiff(a: number, b: number): number {
  let d = (a - b) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return d
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  gravity: number
  shape: 'circle' | 'rect' | 'spark'
  rotation: number
  vr: number
}

interface FloatingText {
  x: number
  y: number
  vy: number
  text: string
  subtext?: string
  color: string
  life: number
  maxLife: number
  scale: number
}

interface Shockwave {
  radius: number
  maxRadius: number
  alpha: number
  color: string
  lineWidth: number
}

interface TrailPoint {
  angle: number
  alpha: number
}

export interface EngineCallbacks {
  onPhaseChange: (phase: GamePhase) => void
  onHudUpdate: (hud: HudSnapshot) => void
  onRunComplete: (summary: RunSummary) => void
  onEnvironmentChange: (theme: EnvironmentTheme, unlockedNew: boolean) => void
}

export interface HudSnapshot {
  mode: GameMode
  score: number
  level: number
  combo: number
  multiplier: number
  timeRemainingSec: number | null
  pattern: MovementPattern
  environmentId: string
  environmentName: string
  challengeTarget?: number
  challengerName?: string
  challengeBeaten?: boolean
}

interface RgbColor {
  r: number
  g: number
  b: number
}

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '')
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16)
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpRgb(a: RgbColor, b: RgbColor, t: number): string {
  return `rgb(${Math.round(lerp(a.r, b.r, t))}, ${Math.round(lerp(a.g, b.g, t))}, ${Math.round(lerp(a.b, b.b, t))})`
}

export class OneTapEngine {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private callbacks: EngineCallbacks

  private rafId: number | null = null
  private lastTs = 0
  private width = 0
  private height = 0
  private dpr = 1

  // Settings
  private selectedThemeId = 'auto'
  private reducedMotion = false
  private currentBestForMode = 0

  // Game state
  private phase: GamePhase = 'menu'
  private mode: GameMode = 'classic'
  private seed = 1
  private dateKey: string | undefined
  private rng = createPrng(1)
  private nonce = ''
  private activeChallenge: ChallengePayload | null = null

  private level = 1
  private score = 0
  private combo = 0
  private maxCombo = 0
  private hits = 0
  private misses = 0
  private perfects = 0
  private usedContinue = false
  private runStartMs = 0
  private lastTapMs = 0
  private reactionSamples: number[] = []
  private events: TapEvent[] = []
  private timeRemainingSec: number | null = null
  private lastTickSecond = -1

  // Ring kinematics
  private angle = -HALF_PI
  private direction = 1
  private baseSpeed = 2.05
  private targetCenter = 0
  private targetWidth = 0.9
  private pattern: MovementPattern = 'linear'
  private patternClock = 0
  private bounceCooldown = 0
  private flickerAlpha = 1
  private lastDirectionChangeAngle = -HALF_PI

  // Juice & animation
  private trail: TrailPoint[] = []
  private particles: Particle[] = []
  private floatingTexts: FloatingText[] = []
  private shockwaves: Shockwave[] = []
  private shakeTime = 0
  private shakeIntensity = 0
  private flashAlpha = 0
  private flashColor = '#a3e635'
  private missState: {
    angle: number
    targetCenter: number
    targetWidth: number
    offsetDeg: number
  } | null = null
  private ringScalePulse = 0
  private hitPulseCooldown = 0
  private menuClock = 0
  private missBannerCooldown = 0
  private envTransitionTimer = 1
  private envFrom: EnvironmentTheme = getThemeById('electric_pulse')
  private envTo: EnvironmentTheme = getThemeById('electric_pulse')
  private lastNotifiedEnvId = 'electric_pulse'
  private newBestCelebrated = false
  private lastHudPush = 0

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')
    this.ctx = context
    this.callbacks = callbacks
    this.resize()
    this.spawnIdleTarget()
  }

  startLoop() {
    if (this.rafId !== null) return
    this.lastTs = performance.now()
    const tick = (ts: number) => {
      const rawDt = (ts - this.lastTs) / 1000
      this.lastTs = ts
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05)
      this.update(dt)
      this.render()
      this.rafId = requestAnimationFrame(tick)
    }
    this.rafId = requestAnimationFrame(tick)
  }

  destroy() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
  }

  resize() {
    const parent = this.canvas.parentElement
    const w = parent ? parent.clientWidth : window.innerWidth
    const h = parent ? parent.clientHeight : window.innerHeight
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.width = w
    this.height = h
    this.canvas.width = Math.max(1, Math.round(w * this.dpr))
    this.canvas.height = Math.max(1, Math.round(h * this.dpr))
    this.canvas.style.width = `${w}px`
    this.canvas.style.height = `${h}px`
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
  }

  setPreferences(themeId: string, reducedMotion: boolean) {
    this.selectedThemeId = themeId
    this.reducedMotion = reducedMotion
    const desired = this.resolveTheme()
    if (desired.id !== this.envTo.id) {
      this.envFrom = this.envTo
      this.envTo = desired
      this.envTransitionTimer = reducedMotion ? 1 : 0
      this.lastNotifiedEnvId = desired.id
      this.callbacks.onEnvironmentChange(desired, false)
    }
  }

  setMode(mode: GameMode, bestScore: number, challenge: ChallengePayload | null = null) {
    this.mode = mode
    this.currentBestForMode = bestScore
    this.activeChallenge = mode === 'friend' ? challenge : null
    if (this.phase === 'menu') {
      this.envTo = this.resolveTheme()
      this.envFrom = this.envTo
      this.envTransitionTimer = 1
      this.spawnIdleTarget()
      this.callbacks.onEnvironmentChange(this.envTo, false)
      this.pushHud(true)
    }
  }

  private resolveTheme(): EnvironmentTheme {
    if (this.selectedThemeId !== 'auto') {
      return getThemeById(this.selectedThemeId)
    }
    return getEnvironmentForLevel(this.level)
  }

  private spawnIdleTarget() {
    this.level = 1
    this.targetCenter = -Math.PI * 0.25
    this.targetWidth = MODE_MAP[this.mode].initialTargetRad
    this.baseSpeed = 1.15
    this.pattern = 'linear'
    this.missState = null
  }

  startRun(mode: GameMode, bestScore: number, challenge: ChallengePayload | null = null) {
    soundEngine.unlock()
    soundEngine.playTapStart()
    triggerHaptic('tap')

    this.mode = mode
    this.currentBestForMode = bestScore
    this.activeChallenge = mode === 'friend' ? challenge : null

    if (mode === 'daily') {
      this.dateKey = getUtcDateKey()
      this.seed = getDailySeed(this.dateKey)
    } else if (mode === 'friend' && challenge) {
      this.dateKey = undefined
      this.seed = challenge.seed
    } else {
      this.dateKey = undefined
      this.seed = randomSeed()
    }

    this.rng = createPrng(this.seed)
    this.nonce = generateNonce()
    this.level = 1
    this.score = 0
    this.combo = 0
    this.maxCombo = 0
    this.hits = 0
    this.misses = 0
    this.perfects = 0
    this.usedContinue = false
    this.reactionSamples = []
    this.events = []
    this.newBestCelebrated = false
    this.missState = null
    this.trail = []
    this.particles = []
    this.floatingTexts = []
    this.shockwaves = []
    this.flashAlpha = 0
    this.flickerAlpha = 1
    this.hitPulseCooldown = 0
    this.missBannerCooldown = 0

    const cfg = MODE_MAP[mode]
    this.timeRemainingSec = cfg.timeLimitSec
    this.lastTickSecond = -1
    this.runStartMs = performance.now()
    this.lastTapMs = this.runStartMs

    // Reset start angle cleanly far enough from target so player always has breathing room
    this.angle = -HALF_PI
    this.direction = 1
    this.setupLevel(true)

    this.envTo = this.resolveTheme()
    this.envFrom = this.envTo
    this.envTransitionTimer = 1
    this.lastNotifiedEnvId = this.envTo.id
    this.callbacks.onEnvironmentChange(this.envTo, false)

    this.phase = 'playing'
    this.callbacks.onPhaseChange('playing')
    this.pushHud(true)
  }

  /**
   * Grants a single Second Chance continue in eligible non-ranked Classic runs.
   */
  continueRun() {
    if (this.phase !== 'gameover' || this.usedContinue || !MODE_MAP[this.mode].allowsContinue) {
      return
    }
    soundEngine.unlock()
    soundEngine.playTapStart()
    this.usedContinue = true
    this.missState = null
    this.combo = 0
    this.flashAlpha = 0
    this.angle = normalizeAngle(this.targetCenter + Math.PI * 0.95)
    this.direction = this.direction >= 0 ? 1 : -1
    this.lastTapMs = performance.now()
    this.phase = 'playing'
    this.callbacks.onPhaseChange('playing')
    this.spawnFloatingText('SECOND CHANCE', '#38bdf8', 'KEEP GOING')
    this.pushHud(true)
  }

  returnToMenu() {
    this.phase = 'menu'
    this.missState = null
    this.spawnIdleTarget()
    this.envTo = this.resolveTheme()
    this.envFrom = this.envTo
    this.envTransitionTimer = 1
    this.callbacks.onPhaseChange('menu')
    this.callbacks.onEnvironmentChange(this.envTo, false)
    this.pushHud(true)
  }

  private pickPattern(lvl: number): MovementPattern {
    const r = this.rng()
    if (this.mode === 'impossible') {
      if (lvl <= 2) return r < 0.5 ? 'ease_wave' : 'pulse'
      if (lvl <= 5) return r < 0.35 ? 'pendulum' : r < 0.7 ? 'bounce' : 'pulse'
      const pool: MovementPattern[] = ['pulse', 'pendulum', 'bounce', 'flicker', 'snap_shift']
      return pool[Math.floor(r * pool.length)]
    }
    if (this.mode === 'speed_rush') {
      if (lvl <= 4) return 'linear'
      if (lvl <= 9) return r < 0.55 ? 'linear' : 'ease_wave'
      return r < 0.4 ? 'linear' : r < 0.75 ? 'ease_wave' : 'pulse'
    }
    if (lvl <= 2) return 'linear'
    if (lvl <= 5) return r < 0.5 ? 'linear' : 'ease_wave'
    if (lvl <= 9) return r < 0.3 ? 'linear' : r < 0.65 ? 'ease_wave' : 'pulse'
    if (lvl <= 13) return r < 0.35 ? 'pulse' : r < 0.7 ? 'ease_wave' : 'pendulum'
    if (lvl <= 18) return r < 0.3 ? 'bounce' : r < 0.6 ? 'pendulum' : 'pulse'
    const all: MovementPattern[] = ['ease_wave', 'pulse', 'pendulum', 'bounce', 'flicker', 'snap_shift']
    return all[Math.floor(r * all.length)]
  }

  private setupLevel(isFirst: boolean) {
    const cfg = MODE_MAP[this.mode]
    const effectiveLvl = Math.max(1, this.level)

    // Smooth progressive speed ramp with gentle cap
    const rawSpeed = cfg.baseSpeedRad + (effectiveLvl - 1) * cfg.speedStepRad
    this.baseSpeed = Math.min(cfg.maxSpeedRad, rawSpeed)

    // Smooth progressive shrinking target width
    const rawWidth = cfg.initialTargetRad - (effectiveLvl - 1) * cfg.targetShrinkRad
    this.targetWidth = Math.max(cfg.minTargetRad, rawWidth)

    // Place next target reliably 95°–255° away from current orb so no unfair instant spawns occur
    const minSep = isFirst ? 1.85 : 1.55
    const maxSep = isFirst ? 2.65 : 4.35
    const sep = minSep + this.rng() * (maxSep - minSep)
    this.targetCenter = normalizeAngle(this.angle + this.direction * sep)

    this.pattern = this.pickPattern(effectiveLvl)
    this.patternClock = this.rng() * TAU
    this.bounceCooldown = 0.65
    this.flickerAlpha = 1
    this.lastDirectionChangeAngle = this.angle

    // Check dynamic environment progression
    if (this.selectedThemeId === 'auto') {
      const nextEnv = getEnvironmentForLevel(this.level)
      if (nextEnv.id !== this.lastNotifiedEnvId) {
        this.envFrom = this.envTo
        this.envTo = nextEnv
        this.envTransitionTimer = this.reducedMotion ? 1 : 0
        this.lastNotifiedEnvId = nextEnv.id
        if (!isFirst) {
          soundEngine.playLevelUnlock()
          this.spawnFloatingText(nextEnv.name.toUpperCase(), nextEnv.accentText, 'NEW ENVIRONMENT')
          this.callbacks.onEnvironmentChange(nextEnv, true)
        }
      }
    }
  }

  handleTap() {
    if (this.phase !== 'playing') return
    if (this.missBannerCooldown > 0) return

    const now = performance.now()
    const elapsedSinceLast = now - this.lastTapMs
    // Reject impossible accidental double-fire under 65ms
    if (elapsedSinceLast < 65) return

    const diff = signedAngleDiff(this.angle, this.targetCenter)
    const absDiff = Math.abs(diff)
    const halfWidth = this.targetWidth * 0.5
    const forgiveness = 0.042 // crisp tactile fairness for visual edge contact
    const isHit = absDiff <= halfWidth + forgiveness
    const isPerfect = isHit && absDiff <= Math.max(this.targetWidth * 0.17, 0.05) + 0.015

    const tapEvent: TapEvent = {
      t: Math.round(now - this.runStartMs),
      level: this.level,
      angle: Number(this.angle.toFixed(4)),
      targetCenter: Number(this.targetCenter.toFixed(4)),
      targetWidth: Number(this.targetWidth.toFixed(4)),
      deltaRad: Number(diff.toFixed(4)),
      hit: isHit,
      perfect: isPerfect,
      pattern: this.pattern,
    }
    this.events.push(tapEvent)

    if (isHit) {
      this.onHit(isPerfect, elapsedSinceLast, now)
    } else {
      this.onMiss(diff, now)
    }
  }

  private onHit(isPerfect: boolean, reactionMs: number, now: number) {
    this.hits += 1
    this.combo += 1
    if (this.combo > this.maxCombo) this.maxCombo = this.combo
    if (isPerfect) this.perfects += 1
    this.reactionSamples.push(reactionMs)
    this.lastTapMs = now

    const multiplier = Math.min(8, 1 + Math.floor(this.combo / 3))
    const speedBonus =
      this.mode === 'speed_rush' ? Math.max(0, Math.round((1100 - reactionMs) / 22)) : 0
    const basePts = isPerfect ? 250 : 100
    const gained = (basePts + speedBonus) * multiplier
    this.score += gained

    const { cx, cy, radius } = this.getRingGeometry()
    const ix = cx + Math.cos(this.angle) * radius
    const iy = cy + Math.sin(this.angle) * radius
    const theme = this.envTo

    // Visual juice
    this.ringScalePulse = isPerfect ? 1 : 0.55
    this.flashColor = isPerfect ? theme.perfectColor : theme.targetColor
    this.flashAlpha = isPerfect ? 0.24 : 0.1
    if (!this.reducedMotion) {
      this.shakeTime = isPerfect ? 0.14 : 0.06
      this.shakeIntensity = isPerfect ? 6.5 : 2.8
    }

    this.spawnShockwave(
      radius,
      radius + (isPerfect ? 115 : 70),
      isPerfect ? theme.perfectColor : theme.targetColor,
      isPerfect ? 5 : 3
    )
    this.spawnHitBurst(ix, iy, isPerfect ? 28 : 14, theme.particlePalette, isPerfect)

    // Pop score label
    const label = isPerfect ? 'PERFECT!' : `+${gained}`
    const sub = isPerfect ? `+${gained}  •  ${multiplier}x` : this.combo >= 3 ? `${this.combo} COMBO` : undefined
    this.spawnFloatingText(label, isPerfect ? '#fde047' : theme.accentText, sub)

    soundEngine.playHit(this.combo, isPerfect)
    triggerHaptic(isPerfect ? 'perfect' : 'hit')

    // Celebrate breaking previous personal best live!
    if (
      !this.newBestCelebrated &&
      this.currentBestForMode > 0 &&
      this.score > this.currentBestForMode
    ) {
      this.newBestCelebrated = true
      this.spawnConfetti(48)
      this.spawnFloatingText('NEW BEST!', '#fde047', `${this.score.toLocaleString()} PTS`)
      soundEngine.playNewBest()
      triggerHaptic('best')
    }

    // Advance level & flip direction for irresistible rhythm
    this.level += 1
    this.direction = this.rng() < 0.14 && this.level >= 7 ? this.direction : -this.direction
    this.setupLevel(false)
    this.pushHud(true)
  }

  private onMiss(diff: number, now: number) {
    this.misses += 1
    const cfg = MODE_MAP[this.mode]

    // Convert angular offset relative to travel direction (negative = early, positive = late)
    const directionalDiff = diff * this.direction
    const edgeGap = Math.max(0, Math.abs(diff) - this.targetWidth * 0.5)
    const offsetDeg = Number(((Math.sign(directionalDiff) * edgeGap * 180) / Math.PI).toFixed(1))

    soundEngine.playMiss()
    triggerHaptic('miss')

    const { cx, cy, radius } = this.getRingGeometry()
    const ix = cx + Math.cos(this.angle) * radius
    const iy = cy + Math.sin(this.angle) * radius
    this.spawnHitBurst(ix, iy, 18, ['#fb7185', '#f43f5e', '#fca5a5', '#ffffff'], false)

    if (!this.reducedMotion) {
      this.shakeTime = 0.24
      this.shakeIntensity = 9.5
    }
    this.flashColor = '#fb7185'
    this.flashAlpha = 0.26

    if (!cfg.missEndsRun && this.timeRemainingSec !== null) {
      // Speed Rush: combo reset + 2s penalty instead of instant game over
      this.combo = 0
      this.timeRemainingSec = Math.max(0, this.timeRemainingSec - cfg.missPenaltySec)
      this.lastTapMs = now
      this.missBannerCooldown = 0.18
      this.spawnFloatingText(`-${cfg.missPenaltySec}s`, '#fb7185', 'COMBO RESET')
      this.pushHud(true)
      if (this.timeRemainingSec <= 0) {
        this.finishRun(offsetDeg)
      }
      return
    }

    this.missState = {
      angle: this.angle,
      targetCenter: this.targetCenter,
      targetWidth: this.targetWidth,
      offsetDeg,
    }
    this.finishRun(offsetDeg)
  }

  private finishRun(missOffsetDeg: number | null) {
    const durationMs = Math.max(250, Math.round(performance.now() - this.runStartMs))
    const totalAttempts = this.hits + this.misses
    const accuracyPct = totalAttempts > 0 ? Math.round((this.hits / totalAttempts) * 100) : 0
    const avgReactionMs =
      this.reactionSamples.length > 0
        ? Math.round(this.reactionSamples.reduce((a, b) => a + b, 0) / this.reactionSamples.length)
        : 0
    const isNewBest = this.score > 0 && this.score > this.currentBestForMode
    if (isNewBest && !this.newBestCelebrated) {
      this.newBestCelebrated = true
      this.spawnConfetti(56)
      soundEngine.playNewBest()
      triggerHaptic('best')
    }

    const summary: RunSummary = {
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      mode: this.mode,
      score: this.score,
      level: this.mode === 'speed_rush' ? this.hits : Math.max(1, this.level),
      hits: this.hits,
      perfects: this.perfects,
      maxCombo: this.maxCombo,
      accuracyPct,
      durationMs,
      avgReactionMs,
      missOffsetDeg,
      isNewBest,
      previousBest: this.currentBestForMode,
      environmentId: this.envTo.id,
      seed: this.seed,
      dateKey: this.dateKey,
      challengeBeat:
        this.mode === 'friend' && this.activeChallenge
          ? this.score > this.activeChallenge.targetScore
          : undefined,
      challengerName: this.activeChallenge?.challengerName,
      challengerScore: this.activeChallenge?.targetScore,
      percentile: null,
      percentileSampleSize: null,
      events: this.events.slice(),
      nonce: this.nonce,
      createdAt: Date.now(),
      usedContinue: this.usedContinue,
    }

    this.phase = 'gameover'
    this.callbacks.onPhaseChange('gameover')
    this.callbacks.onRunComplete(summary)
  }

  private getRingGeometry() {
    const cx = this.width * 0.5
    // Subtle vertical centering suited for both mobile thumbs and desktop monitors
    const cy = this.height * (this.width < 640 ? 0.45 : 0.48)
    const minDim = Math.min(this.width, this.height)
    const baseRadius = Math.max(92, Math.min(minDim * 0.31, 178))
    const scale = 1 + this.ringScalePulse * 0.045
    return { cx, cy, radius: baseRadius * scale, baseRadius }
  }

  private computeAngularVelocity(): number {
    const base = this.baseSpeed
    switch (this.pattern) {
      case 'ease_wave':
        return base * (1 + 0.34 * Math.sin(this.patternClock * 2.2))
      case 'pulse':
        return base * (0.72 + 0.72 * Math.pow(Math.sin(this.patternClock * 2.4) * 0.5 + 0.5, 2))
      case 'pendulum':
        return base * (0.58 + 0.85 * Math.abs(Math.sin(this.patternClock * 1.55)))
      case 'snap_shift': {
        const phase = (this.patternClock * 0.9) % 1
        return phase < 0.25 ? base * 0.52 : base * 1.38
      }
      default:
        return base
    }
  }

  private update(dt: number) {
    this.menuClock += dt
    this.hitPulseCooldown = Math.max(0, this.hitPulseCooldown - dt)
    this.missBannerCooldown = Math.max(0, this.missBannerCooldown - dt)
    this.ringScalePulse = Math.max(0, this.ringScalePulse - dt * 5.2)
    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.9)
    this.shakeTime = Math.max(0, this.shakeTime - dt)
    this.envTransitionTimer = Math.min(1, this.envTransitionTimer + dt * 1.1)

    if (this.phase === 'menu') {
      this.angle = normalizeAngle(this.angle + dt * 1.15)
      this.pushTrailPoint()
    } else if (this.phase === 'playing') {
      this.patternClock += dt
      this.bounceCooldown = Math.max(0, this.bounceCooldown - dt)

      // Speed Rush 30s countdown
      if (this.timeRemainingSec !== null) {
        this.timeRemainingSec = Math.max(0, this.timeRemainingSec - dt)
        const secCeil = Math.ceil(this.timeRemainingSec)
        if (secCeil <= 5 && secCeil > 0 && secCeil !== this.lastTickSecond) {
          this.lastTickSecond = secCeil
          soundEngine.playTick()
        }
        if (this.timeRemainingSec <= 0) {
          this.finishRun(null)
          return
        }
      }

      const speed = this.computeAngularVelocity()
      this.angle = normalizeAngle(this.angle + this.direction * speed * dt)

      // Bounce pattern: unpredictably flips once past the opposite quadrant
      if (this.pattern === 'bounce' && this.bounceCooldown <= 0) {
        const distFromTarget = Math.abs(signedAngleDiff(this.angle, this.targetCenter))
        const distFromLastFlip = Math.abs(signedAngleDiff(this.angle, this.lastDirectionChangeAngle))
        if (distFromTarget > 1.35 && distFromTarget < 2.2 && distFromLastFlip > 1.0 && this.rng() < 0.028) {
          this.direction = -this.direction
          this.lastDirectionChangeAngle = this.angle
          this.bounceCooldown = 0.85
          this.spawnShockwave(this.getRingGeometry().baseRadius * 0.9, this.getRingGeometry().baseRadius * 1.08, '#c084fc', 2)
        }
      }

      // Flicker pattern: subtle target pulse while remaining always readable
      if (this.pattern === 'flicker') {
        this.flickerAlpha = 0.58 + 0.42 * (Math.sin(this.patternClock * 7.5) * 0.5 + 0.5)
      } else {
        this.flickerAlpha = 1
      }

      this.pushTrailPoint()

      // Throttle React HUD sync to keep Canvas buttery smooth
      const now = performance.now()
      if (now - this.lastHudPush > 80) {
        this.pushHud(false)
        this.lastHudPush = now
      }
    }

    // Fade trail
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].alpha -= dt * 4.8
      if (this.trail[i].alpha <= 0) this.trail.splice(i, 1)
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      p.vy += p.gravity * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rotation += p.vr * dt
    }

    // Update shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]
      sw.radius += (sw.maxRadius - sw.radius) * Math.min(1, dt * 8)
      sw.alpha -= dt * 2.5
      if (sw.alpha <= 0) this.shockwaves.splice(i, 1)
    }

    // Update floating labels
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i]
      ft.life -= dt
      ft.y += ft.vy * dt
      if (ft.life <= 0) this.floatingTexts.splice(i, 1)
    }
  }

  private pushTrailPoint() {
    this.trail.push({ angle: this.angle, alpha: 0.9 })
    if (this.trail.length > 22) this.trail.shift()
  }

  private pushHud(force: boolean) {
    if (!force && this.phase === 'menu') return
    const multiplier = Math.min(8, 1 + Math.floor(this.combo / 3))
    this.callbacks.onHudUpdate({
      mode: this.mode,
      score: this.score,
      level: this.level,
      combo: this.combo,
      multiplier,
      timeRemainingSec: this.timeRemainingSec,
      pattern: this.pattern,
      environmentId: this.envTo.id,
      environmentName: this.envTo.name,
      challengeTarget: this.activeChallenge?.targetScore,
      challengerName: this.activeChallenge?.challengerName,
      challengeBeaten:
        this.activeChallenge ? this.score > this.activeChallenge.targetScore : undefined,
    })
  }

  private spawnHitBurst(
    x: number,
    y: number,
    count: number,
    palette: string[],
    isPerfect: boolean
  ) {
    if (this.reducedMotion) return
    for (let i = 0; i < count; i++) {
      const a = Math.random() * TAU
      const spd = (isPerfect ? 130 : 85) + Math.random() * (isPerfect ? 280 : 190)
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.38 + Math.random() * 0.32,
        maxLife: 0.7,
        size: isPerfect ? 3.5 + Math.random() * 4.5 : 2.5 + Math.random() * 3.5,
        color: palette[i % palette.length],
        gravity: 220,
        shape: i % 3 === 0 ? 'spark' : 'circle',
        rotation: a,
        vr: (Math.random() - 0.5) * 6,
      })
    }
  }

  private spawnConfetti(count: number) {
    if (this.reducedMotion) return
    const palette = ['#a3e635', '#38bdf8', '#c084fc', '#fb923c', '#fde047', '#fb7185']
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: this.width * (0.2 + Math.random() * 0.6),
        y: this.height * 0.32 + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 420,
        vy: -190 - Math.random() * 290,
        life: 1.4 + Math.random() * 0.9,
        maxLife: 2.3,
        size: 7 + Math.random() * 6,
        color: palette[i % palette.length],
        gravity: 480,
        shape: 'rect',
        rotation: Math.random() * TAU,
        vr: (Math.random() - 0.5) * 12,
      })
    }
  }

  private spawnShockwave(startRadius: number, maxRadius: number, color: string, lineWidth: number) {
    if (this.reducedMotion) return
    this.shockwaves.push({
      radius: startRadius,
      maxRadius,
      alpha: 0.85,
      color,
      lineWidth,
    })
  }

  private spawnFloatingText(text: string, color: string, subtext?: string) {
    const { cx, cy, baseRadius } = this.getRingGeometry()
    this.floatingTexts.push({
      x: cx,
      y: cy - baseRadius - 26,
      vy: -56,
      text,
      subtext,
      color,
      life: 0.88,
      maxLife: 0.88,
      scale: 1,
    })
  }

  private render() {
    const ctx = this.ctx
    const w = this.width
    const h = this.height
    const t = this.envTransitionTimer

    // 1. Vibrant interpolated gradient background
    const bgStart = lerpRgb(hexToRgb(this.envFrom.bgStart), hexToRgb(this.envTo.bgStart), t)
    const bgMid = lerpRgb(hexToRgb(this.envFrom.bgMid), hexToRgb(this.envTo.bgMid), t)
    const bgEnd = lerpRgb(hexToRgb(this.envFrom.bgEnd), hexToRgb(this.envTo.bgEnd), t)

    const bgGrad = ctx.createLinearGradient(0, 0, w, h)
    bgGrad.addColorStop(0, bgStart)
    bgGrad.addColorStop(0.52, bgMid)
    bgGrad.addColorStop(1, bgEnd)
    ctx.fillStyle = bgGrad
    ctx.fillRect(0, 0, w, h)

    // Soft floating atmospheric glow orbs
    const drift = this.reducedMotion ? 0 : Math.sin(this.menuClock * 0.45) * 32
    const orbAX = w * 0.22 + drift
    const orbAY = h * 0.22 - drift * 0.5
    const gA = ctx.createRadialGradient(orbAX, orbAY, 10, orbAX, orbAY, Math.max(w, h) * 0.56)
    gA.addColorStop(0, this.envTo.glowA)
    gA.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gA
    ctx.fillRect(0, 0, w, h)

    const orbBX = w * 0.8 - drift * 0.8
    const orbBY = h * 0.74 + drift * 0.4
    const gB = ctx.createRadialGradient(orbBX, orbBY, 10, orbBX, orbBY, Math.max(w, h) * 0.58)
    gB.addColorStop(0, this.envTo.glowB)
    gB.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = gB
    ctx.fillRect(0, 0, w, h)

    // Subtle impact screen flash
    if (this.flashAlpha > 0.005) {
      ctx.fillStyle = this.flashColor
      ctx.globalAlpha = this.flashAlpha
      ctx.fillRect(0, 0, w, h)
      ctx.globalAlpha = 1
    }

    // Apply micro screen shake
    ctx.save()
    if (this.shakeTime > 0 && !this.reducedMotion) {
      const mag = this.shakeIntensity * (this.shakeTime / 0.24)
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2)
    }

    const { cx, cy, radius, baseRadius } = this.getRingGeometry()
    const ringThickness = Math.max(15, Math.min(22, baseRadius * 0.13))

    // Outer ambient hairline halo
    ctx.beginPath()
    ctx.arc(cx, cy, radius + ringThickness + 16, 0, TAU)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1.5
    ctx.stroke()

    // Shockwaves
    for (const sw of this.shockwaves) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, sw.radius, 0, TAU)
      ctx.strokeStyle = sw.color
      ctx.globalAlpha = Math.max(0, sw.alpha)
      ctx.lineWidth = sw.lineWidth
      ctx.stroke()
      ctx.restore()
    }

    // Speed Rush radial countdown arc hugging inner edge
    if (this.phase === 'playing' && this.mode === 'speed_rush' && this.timeRemainingSec !== null) {
      const frac = Math.max(0, Math.min(1, this.timeRemainingSec / 30))
      const innerR = radius - ringThickness * 0.96
      ctx.beginPath()
      ctx.arc(cx, cy, innerR, -HALF_PI, -HALF_PI + TAU * frac)
      ctx.strokeStyle = frac < 0.22 ? '#fb7185' : '#fb923c'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.stroke()
    }

    // Inner glass disk cavity for high contrast readability
    const innerDiskR = radius - ringThickness * 0.58
    const diskGrad = ctx.createRadialGradient(cx, cy - innerDiskR * 0.25, 8, cx, cy, innerDiskR)
    diskGrad.addColorStop(0, 'rgba(255, 255, 255, 0.06)')
    diskGrad.addColorStop(1, 'rgba(8, 12, 32, 0.42)')
    ctx.beginPath()
    ctx.arc(cx, cy, innerDiskR, 0, TAU)
    ctx.fillStyle = diskGrad
    ctx.fill()

    // Main ring track
    ctx.beginPath()
    ctx.arc(cx, cy, radius, 0, TAU)
    ctx.strokeStyle = this.envTo.ringTrack
    ctx.lineWidth = ringThickness
    ctx.stroke()

    // Target zone arc
    const tc = this.missState ? this.missState.targetCenter : this.targetCenter
    const tw = this.missState ? this.missState.targetWidth : this.targetWidth
    const tStart = tc - tw * 0.5
    const tEnd = tc + tw * 0.5

    ctx.save()
    ctx.globalAlpha = this.phase === 'playing' ? this.flickerAlpha : 0.92
    ctx.beginPath()
    ctx.arc(cx, cy, radius, tStart, tEnd)
    ctx.strokeStyle = this.envTo.targetColor
    ctx.lineWidth = ringThickness + 2
    ctx.lineCap = 'round'
    ctx.shadowColor = this.envTo.targetGlow
    ctx.shadowBlur = 24
    ctx.stroke()
    ctx.restore()

    // PERFECT bullseye sliver in center of target zone
    const perfHalf = Math.max(tw * 0.16, 0.04)
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius, tc - perfHalf, tc + perfHalf)
    ctx.strokeStyle = this.envTo.perfectColor
    ctx.lineWidth = ringThickness - 4
    ctx.lineCap = 'round'
    ctx.globalAlpha = 0.92
    ctx.stroke()
    ctx.restore()

    // Subtle direction chevron inside top of target zone when playing
    if (this.phase === 'playing') {
      const cheR = radius + ringThickness * 0.92
      const ca = this.angle + this.direction * 0.24
      const x1 = cx + Math.cos(ca) * cheR
      const y1 = cy + Math.sin(ca) * cheR
      ctx.save()
      ctx.translate(x1, y1)
      ctx.rotate(ca + (this.direction > 0 ? HALF_PI : -HALF_PI))
      ctx.beginPath()
      ctx.moveTo(-4, -3)
      ctx.lineTo(3, 0)
      ctx.lineTo(-4, 3)
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'
      ctx.lineWidth = 2
      ctx.lineCap = 'round'
      ctx.stroke()
      ctx.restore()
    }

    // Motion trail behind moving indicator orb
    for (let i = 0; i < this.trail.length; i++) {
      const pt = this.trail[i]
      const ratio = (i + 1) / this.trail.length
      const tx = cx + Math.cos(pt.angle) * radius
      const ty = cy + Math.sin(pt.angle) * radius
      ctx.beginPath()
      ctx.arc(tx, ty, (ringThickness * 0.44) * ratio, 0, TAU)
      ctx.fillStyle = this.envTo.trailColor
      ctx.globalAlpha = pt.alpha * ratio * 0.55
      ctx.fill()
    }
    ctx.globalAlpha = 1

    // Miss offset error arc
    if (this.missState) {
      const mAngle = this.missState.angle
      const mx = cx + Math.cos(mAngle) * radius
      const my = cy + Math.sin(mAngle) * radius
      ctx.save()
      ctx.beginPath()
      ctx.arc(cx, cy, radius, this.missState.targetCenter, mAngle, signedAngleDiff(mAngle, this.missState.targetCenter) < 0)
      ctx.strokeStyle = '#fb7185'
      ctx.lineWidth = 6
      ctx.setLineDash([7, 6])
      ctx.stroke()
      ctx.restore()

      ctx.save()
      ctx.beginPath()
      ctx.arc(mx, my, ringThickness * 0.58, 0, TAU)
      ctx.fillStyle = '#fb7185'
      ctx.shadowColor = 'rgba(251,113,133,0.9)'
      ctx.shadowBlur = 24
      ctx.fill()
      ctx.restore()
    } else {
      // Moving razor-sharp indicator orb
      const ix = cx + Math.cos(this.angle) * radius
      const iy = cy + Math.sin(this.angle) * radius
      ctx.save()
      ctx.beginPath()
      ctx.arc(ix, iy, ringThickness * 0.58, 0, TAU)
      ctx.fillStyle = '#ffffff'
      ctx.shadowColor = this.envTo.indicatorColor
      ctx.shadowBlur = 26
      ctx.fill()

      ctx.beginPath()
      ctx.arc(ix, iy, ringThickness * 0.28, 0, TAU)
      ctx.fillStyle = this.envTo.indicatorColor
      ctx.fill()
      ctx.restore()
    }

    // Center telemetry (shown cleanly while playing)
    if (this.phase === 'playing') {
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'

      const topLabel = this.mode === 'speed_rush' ? `${Math.ceil(this.timeRemainingSec ?? 0)}S` : `LVL ${this.level}`
      ctx.fillStyle =
        this.mode === 'speed_rush' && (this.timeRemainingSec ?? 99) <= 5
          ? '#fb7185'
          : 'rgba(255,255,255,0.62)'
      ctx.font = '700 13px "JetBrains Mono", monospace'
      ctx.fillText(topLabel, cx, cy - Math.min(44, innerDiskR * 0.36))

      // Massive primary numeral
      const heroVal = this.mode === 'speed_rush' ? this.score.toLocaleString() : String(this.level)
      const heroSize =
        heroVal.length >= 5
          ? Math.min(42, innerDiskR * 0.44)
          : Math.min(68, innerDiskR * 0.62)
      ctx.fillStyle = '#ffffff'
      ctx.font = `800 ${heroSize}px "JetBrains Mono", monospace`
      ctx.fillText(this.mode === 'speed_rush' ? heroVal : heroVal, cx, cy + 4)

      // Bottom secondary readout
      const mult = Math.min(8, 1 + Math.floor(this.combo / 3))
      const botLabel =
        this.mode === 'speed_rush'
          ? mult > 1
            ? `${mult}X COMBO`
            : `${this.hits} HITS`
          : mult > 1
            ? `${this.score.toLocaleString()}  •  ${mult}X`
            : `${this.score.toLocaleString()} PTS`
      ctx.fillStyle = mult > 1 ? this.envTo.accentText : 'rgba(255,255,255,0.72)'
      ctx.font = '700 13px "JetBrains Mono", monospace'
      ctx.fillText(botLabel, cx, cy + Math.min(46, innerDiskR * 0.38))
    }

    // Particles & confetti
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife)
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(p.x, p.y)
      ctx.rotate(p.rotation)
      ctx.fillStyle = p.color
      if (p.shape === 'rect') {
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65)
      } else if (p.shape === 'spark') {
        ctx.fillRect(-p.size * 1.1, -1.3, p.size * 2.2, 2.6)
      } else {
        ctx.beginPath()
        ctx.arc(0, 0, p.size * 0.65, 0, TAU)
        ctx.fill()
      }
      ctx.restore()
    }

    // Floating score & milestone text
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const ft of this.floatingTexts) {
      const a = Math.max(0, Math.min(1, (ft.life / ft.maxLife) * 1.4))
      ctx.save()
      ctx.globalAlpha = a
      ctx.font = '800 22px "Space Grotesk", sans-serif'
      ctx.fillStyle = ft.color
      ctx.shadowColor = 'rgba(0,0,0,0.45)'
      ctx.shadowBlur = 12
      ctx.fillText(ft.text, ft.x, ft.y)
      if (ft.subtext) {
        ctx.font = '700 12px "JetBrains Mono", monospace'
        ctx.fillStyle = 'rgba(255,255,255,0.88)'
        ctx.fillText(ft.subtext, ft.x, ft.y + 21)
      }
      ctx.restore()
    }

    ctx.restore()
  }
}
