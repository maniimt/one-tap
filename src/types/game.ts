export type GameMode =
  | 'classic'
  | 'speed_rush'
  | 'impossible'
  | 'daily'
  | 'friend'

export type GamePhase = 'menu' | 'playing' | 'gameover'

export type MovementPattern =
  | 'linear'
  | 'ease_wave'
  | 'pulse'
  | 'pendulum'
  | 'bounce'
  | 'flicker'
  | 'snap_shift'

export interface EnvironmentTheme {
  id: string
  name: string
  unlockLevel: number
  isPremium?: boolean
  priceLabel?: string
  bgStart: string
  bgMid: string
  bgEnd: string
  glowA: string
  glowB: string
  ringTrack: string
  targetColor: string
  targetGlow: string
  perfectColor: string
  indicatorColor: string
  trailColor: string
  accentText: string
  particlePalette: string[]
}

export interface GameModeConfig {
  id: GameMode
  label: string
  shortLabel: string
  tagline: string
  description: string
  accentColor: string
  baseSpeedRad: number
  minSpeedRad: number
  maxSpeedRad: number
  speedStepRad: number
  initialTargetRad: number
  minTargetRad: number
  targetShrinkRad: number
  timeLimitSec: number | null
  missEndsRun: boolean
  missPenaltySec: number
  allowsContinue: boolean
}

export interface TapEvent {
  t: number // ms since run start
  level: number
  angle: number
  targetCenter: number
  targetWidth: number
  deltaRad: number
  hit: boolean
  perfect: boolean
  pattern: MovementPattern
}

export interface ChallengePayload {
  id?: string
  seed: number
  mode: GameMode
  challengerName: string
  targetScore: number
  targetLevel: number
  createdAt: number
}

export interface RunSummary {
  id: string
  mode: GameMode
  score: number
  level: number
  hits: number
  perfects: number
  maxCombo: number
  accuracyPct: number
  durationMs: number
  avgReactionMs: number
  missOffsetDeg: number | null // negative = early, positive = late
  isNewBest: boolean
  previousBest: number
  environmentId: string
  seed: number
  dateKey?: string
  challengeBeat?: boolean
  challengerName?: string
  challengerScore?: number
  percentile?: number | null // ONLY set when returned by verified backend leaderboard
  percentileSampleSize?: number | null
  events: TapEvent[]
  nonce: string
  createdAt: number
  usedContinue: boolean
}

export interface ModeRecord {
  bestScore: number
  bestLevel: number
  bestCombo: number
  plays: number
  totalHits: number
  totalPerfects: number
}

export interface PlayerSettings {
  soundEnabled: boolean
  vibrationEnabled: boolean
  reducedMotion: boolean
  showStreak: boolean
  adFreeUnlocked: boolean
}

export interface PlayerProfile {
  playerId: string
  nickname: string
  selectedThemeId: string // 'auto' or specific unlocked/premium theme id
  unlockedThemes: string[]
  premiumThemesUnlocked: string[]
  achievements: string[]
  streak: {
    current: number
    longest: number
    lastPlayDate: string | null // YYYY-MM-DD UTC
  }
  records: Record<GameMode, ModeRecord>
  history: Omit<RunSummary, 'events'>[]
  dailyPlayedKey: string | null
  dailyBestScore: number
  totalPlays: number
  totalTimeMs: number
  settings: PlayerSettings
  createdAt: number
}

export interface AchievementDef {
  id: string
  title: string
  description: string
  icon: string
  accent: string
  check: (profile: PlayerProfile, run?: RunSummary) => boolean
}

export interface LeaderboardEntry {
  id: string
  rank: number
  nickname: string
  score: number
  level: number
  maxCombo: number
  accuracyPct: number
  mode: GameMode
  createdAt: string
  isCurrentPlayer?: boolean
}

export interface AnalyticsEvent {
  name: string
  timestamp: number
  props?: Record<string, string | number | boolean>
}

export interface SharedScoreCopy {
  headline: string
  message: string
}
