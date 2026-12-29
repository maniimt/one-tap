import { ACHIEVEMENTS } from '../config/achievements'
import { ENVIRONMENTS } from '../config/environments'
import type {
  GameMode,
  ModeRecord,
  PlayerProfile,
  PlayerSettings,
  RunSummary,
} from '../types/game'
import { getUtcDateKey } from './prng'

const STORAGE_KEY = 'one_tap_profile_v1'

const ADJECTIVES = ['Hyper', 'Neon', 'Swift', 'Apex', 'Volt', 'Prism', 'Solar', 'Pulse', 'Nova', 'Crisp']
const NOUNS = ['Tap', 'Drift', 'Spark', 'Edge', 'Flash', 'Wave', 'Orbit', 'Bolt', 'Zero', 'Dash']

export function generateNickname(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)]
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)]
  const num = Math.floor(10 + Math.random() * 89)
  return `${adj}${noun}${num}`
}

function emptyRecord(): ModeRecord {
  return { bestScore: 0, bestLevel: 0, bestCombo: 0, plays: 0, totalHits: 0, totalPerfects: 0 }
}

function createDefaultProfile(): PlayerProfile {
  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  return {
    playerId:
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    nickname: generateNickname(),
    selectedThemeId: 'auto',
    unlockedThemes: ['electric_pulse'],
    premiumThemesUnlocked: [],
    achievements: [],
    streak: {
      current: 0,
      longest: 0,
      lastPlayDate: null,
    },
    records: {
      classic: emptyRecord(),
      speed_rush: emptyRecord(),
      impossible: emptyRecord(),
      daily: emptyRecord(),
      friend: emptyRecord(),
    },
    history: [],
    dailyPlayedKey: null,
    dailyBestScore: 0,
    totalPlays: 0,
    totalTimeMs: 0,
    settings: {
      soundEnabled: true,
      vibrationEnabled: true,
      reducedMotion: prefersReduced,
      showStreak: true,
      adFreeUnlocked: false,
    },
    createdAt: Date.now(),
  }
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      const fresh = createDefaultProfile()
      saveProfile(fresh)
      return fresh
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>
    const base = createDefaultProfile()
    return {
      ...base,
      ...parsed,
      streak: { ...base.streak, ...(parsed.streak ?? {}) },
      settings: { ...base.settings, ...(parsed.settings ?? {}) },
      records: {
        classic: { ...emptyRecord(), ...(parsed.records?.classic ?? {}) },
        speed_rush: { ...emptyRecord(), ...(parsed.records?.speed_rush ?? {}) },
        impossible: { ...emptyRecord(), ...(parsed.records?.impossible ?? {}) },
        daily: { ...emptyRecord(), ...(parsed.records?.daily ?? {}) },
        friend: { ...emptyRecord(), ...(parsed.records?.friend ?? {}) },
      },
      unlockedThemes: Array.from(new Set(['electric_pulse', ...(parsed.unlockedThemes ?? [])])),
      premiumThemesUnlocked: parsed.premiumThemesUnlocked ?? [],
      achievements: parsed.achievements ?? [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 40) : [],
    }
  } catch {
    return createDefaultProfile()
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Gracefully handle private browsing / storage quota errors
  }
}

function getYesterdayUtcKey(): string {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() - 1)
  return getUtcDateKey(d)
}

export interface ProfileRunResult {
  profile: PlayerProfile
  newlyUnlockedAchievements: string[]
  newlyUnlockedThemes: string[]
}

export function applyRunToProfile(profile: PlayerProfile, run: RunSummary): ProfileRunResult {
  const today = getUtcDateKey()
  const yesterday = getYesterdayUtcKey()

  // Update optional UTC daily streak
  let streakCurrent = profile.streak.current
  let streakLongest = profile.streak.longest
  if (profile.streak.lastPlayDate !== today) {
    streakCurrent = profile.streak.lastPlayDate === yesterday ? streakCurrent + 1 : 1
    streakLongest = Math.max(streakLongest, streakCurrent)
  }

  // Update mode record
  const prevRec = profile.records[run.mode]
  const nextRec: ModeRecord = {
    bestScore: Math.max(prevRec.bestScore, run.score),
    bestLevel: Math.max(prevRec.bestLevel, run.level),
    bestCombo: Math.max(prevRec.bestCombo, run.maxCombo),
    plays: prevRec.plays + 1,
    totalHits: prevRec.totalHits + run.hits,
    totalPerfects: prevRec.totalPerfects + run.perfects,
  }

  // Unlock dynamic environments based on highest level achieved
  const newlyUnlockedThemes: string[] = []
  const unlockedThemes = new Set(profile.unlockedThemes)
  for (const env of ENVIRONMENTS) {
    if (run.level >= env.unlockLevel && !unlockedThemes.has(env.id)) {
      unlockedThemes.add(env.id)
      newlyUnlockedThemes.push(env.name)
    }
  }

  // Track daily challenge best
  const dailyPlayedKey = run.mode === 'daily' ? today : profile.dailyPlayedKey
  const dailyBestScore =
    run.mode === 'daily'
      ? profile.dailyPlayedKey === today
        ? Math.max(profile.dailyBestScore, run.score)
        : run.score
      : profile.dailyBestScore

  // Strip bulky raw event arrays before persisting guest history
  const { events: _events, ...historyEntry } = run
  void _events

  const updated: PlayerProfile = {
    ...profile,
    streak: {
      current: streakCurrent,
      longest: streakLongest,
      lastPlayDate: today,
    },
    records: {
      ...profile.records,
      [run.mode]: nextRec,
    },
    unlockedThemes: Array.from(unlockedThemes),
    history: [historyEntry, ...profile.history].slice(0, 40),
    dailyPlayedKey,
    dailyBestScore,
    totalPlays: profile.totalPlays + 1,
    totalTimeMs: profile.totalTimeMs + run.durationMs,
  }

  // Evaluate skill-based achievements
  const achieved = new Set(updated.achievements)
  const newlyUnlockedAchievements: string[] = []
  for (const def of ACHIEVEMENTS) {
    if (!achieved.has(def.id) && def.check(updated, run)) {
      achieved.add(def.id)
      newlyUnlockedAchievements.push(def.title)
    }
  }
  updated.achievements = Array.from(achieved)

  saveProfile(updated)
  return { profile: updated, newlyUnlockedAchievements, newlyUnlockedThemes }
}

export function updateNickname(profile: PlayerProfile, nickname: string): PlayerProfile {
  const cleaned = nickname.replace(/[^\w\s-]/g, '').trim().slice(0, 18) || generateNickname()
  const updated = { ...profile, nickname: cleaned }
  saveProfile(updated)
  return updated
}

export function updateSettings(
  profile: PlayerProfile,
  partial: Partial<PlayerSettings>
): PlayerProfile {
  const updated = { ...profile, settings: { ...profile.settings, ...partial } }
  saveProfile(updated)
  return updated
}

export function resetAllData(): PlayerProfile {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
  const fresh = createDefaultProfile()
  saveProfile(fresh)
  return fresh
}

export function getBestForMode(profile: PlayerProfile, mode: GameMode): number {
  if (mode === 'daily') {
    return profile.dailyPlayedKey === getUtcDateKey() ? profile.dailyBestScore : 0
  }
  return profile.records[mode].bestScore
}
