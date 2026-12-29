import type { AnalyticsEvent } from '../types/game'
import { getUtcDateKey } from './prng'

const EVENTS_KEY = 'one_tap_analytics_v1'
const META_KEY = 'one_tap_analytics_meta_v1'

interface AnalyticsMeta {
  firstSeenDate: string
  lastSeenDate: string
  activeDays: string[]
  sessionCount: number
  gameStarts: number
  gameCompletes: number
  replays: number
  shares: number
  challengeClicks: number
  referralConversions: number
  totalSessionDurationMs: number
}

const DEFAULT_META: AnalyticsMeta = {
  firstSeenDate: getUtcDateKey(),
  lastSeenDate: getUtcDateKey(),
  activeDays: [getUtcDateKey()],
  sessionCount: 1,
  gameStarts: 0,
  gameCompletes: 0,
  replays: 0,
  shares: 0,
  challengeClicks: 0,
  referralConversions: 0,
  totalSessionDurationMs: 0,
}

const ENABLED = import.meta.env.VITE_ANALYTICS_ENABLED !== 'false'

type RemoteAnalyticsSender = (event: AnalyticsEvent) => void
let remoteSender: RemoteAnalyticsSender | null = null

export function registerRemoteAnalyticsSender(sender: RemoteAnalyticsSender) {
  remoteSender = sender
}

function readMeta(): AnalyticsMeta {
  try {
    const raw = localStorage.getItem(META_KEY)
    if (!raw) return { ...DEFAULT_META }
    return { ...DEFAULT_META, ...(JSON.parse(raw) as Partial<AnalyticsMeta>) }
  } catch {
    return { ...DEFAULT_META }
  }
}

function writeMeta(meta: AnalyticsMeta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta))
  } catch {
    // ignore storage errors
  }
}

export function initSessionAnalytics(): { isReturning: boolean; activeDaysCount: number } {
  const today = getUtcDateKey()
  const meta = readMeta()
  const isReturning = meta.firstSeenDate !== today || meta.sessionCount > 1
  if (!meta.activeDays.includes(today)) {
    meta.activeDays = [...meta.activeDays, today].slice(-60)
  }
  meta.lastSeenDate = today
  meta.sessionCount += 1
  writeMeta(meta)
  return { isReturning, activeDaysCount: meta.activeDays.length }
}

export function trackEvent(
  name:
    | 'game_start'
    | 'game_complete'
    | 'replay'
    | 'share'
    | 'challenge_click'
    | 'referral_conversion'
    | 'mode_select'
    | 'theme_select'
    | 'scorecard_download'
    | 'privacy_open',
  props?: Record<string, string | number | boolean>
) {
  if (!ENABLED) return
  const event: AnalyticsEvent = { name, timestamp: Date.now(), props }

  try {
    const meta = readMeta()
    if (name === 'game_start') meta.gameStarts += 1
    if (name === 'game_complete') {
      meta.gameCompletes += 1
      if (typeof props?.durationMs === 'number') {
        meta.totalSessionDurationMs += props.durationMs
      }
    }
    if (name === 'replay') meta.replays += 1
    if (name === 'share') meta.shares += 1
    if (name === 'challenge_click') meta.challengeClicks += 1
    if (name === 'referral_conversion') meta.referralConversions += 1
    writeMeta(meta)

    const raw = localStorage.getItem(EVENTS_KEY)
    const list: AnalyticsEvent[] = raw ? JSON.parse(raw) : []
    list.push(event)
    localStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(-120)))
  } catch {
    // ignore storage errors
  }

  if (remoteSender) {
    try {
      remoteSender(event)
    } catch {
      // Analytics never breaks gameplay
    }
  }
}

export function getAnalyticsSummary() {
  const meta = readMeta()
  const replayRatePct =
    meta.gameCompletes > 0 ? Math.round((meta.replays / meta.gameCompletes) * 100) : 0
  const avgRunSec =
    meta.gameCompletes > 0
      ? Number((meta.totalSessionDurationMs / meta.gameCompletes / 1000).toFixed(1))
      : 0

  return {
    ...meta,
    replayRatePct,
    avgRunSec,
  }
}
