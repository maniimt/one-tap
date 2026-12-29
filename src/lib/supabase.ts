import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type {
  AnalyticsEvent,
  ChallengePayload,
  GameMode,
  LeaderboardEntry,
  RunSummary,
} from '../types/game'
import { sha256Hex } from './prng'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.trim() || ''
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || ''

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_URL.includes('your-project-ref')
)

let client: SupabaseClient | null = null

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  }
  return client
}

export interface SubmitScoreResponse {
  accepted: boolean
  challengeId?: string
  percentile?: number | null
  sampleSize?: number | null
  reason?: string
}

/**
 * Submits a completed run to the Supabase Edge Function (`submit-score`)
 * for server-side replay verification, anti-cheat checks, and genuine percentile calculation.
 */
export async function submitRunScore(
  run: RunSummary,
  playerId: string,
  nickname: string
): Promise<SubmitScoreResponse> {
  const sb = getSupabase()
  if (!sb) {
    return { accepted: false, reason: 'supabase_not_configured' }
  }

  try {
    const digest = await sha256Hex(
      `${run.nonce}|${run.seed}|${run.mode}|${run.score}|${run.hits}|${run.events.length}`
    )

    const { data, error } = await sb.functions.invoke('submit-score', {
      body: {
        playerId,
        nickname,
        mode: run.mode,
        score: run.score,
        level: run.level,
        hits: run.hits,
        perfects: run.perfects,
        maxCombo: run.maxCombo,
        accuracyPct: run.accuracyPct,
        durationMs: run.durationMs,
        seed: run.seed,
        dateKey: run.dateKey ?? null,
        nonce: run.nonce,
        integrityHash: digest,
        events: run.events.slice(0, 120),
        usedContinue: run.usedContinue,
      },
    })

    if (error) {
      return { accepted: false, reason: error.message }
    }

    return (data ?? { accepted: false }) as SubmitScoreResponse
  } catch {
    return { accepted: false, reason: 'network_error' }
  }
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[]
  source: 'supabase' | 'unconfigured' | 'error'
  errorMessage?: string
}

export async function fetchLeaderboard(
  mode: GameMode,
  scope: 'global' | 'weekly',
  currentPlayerId: string
): Promise<LeaderboardResult> {
  const sb = getSupabase()
  if (!sb) {
    return { entries: [], source: 'unconfigured' }
  }

  try {
    const viewName = scope === 'weekly' ? 'leaderboard_weekly' : 'leaderboard_global'
    const { data, error } = await sb
      .from(viewName)
      .select('id, player_id, nickname, score, level, max_combo, accuracy_pct, mode, created_at')
      .eq('mode', mode)
      .order('score', { ascending: false })
      .limit(50)

    if (error) {
      return { entries: [], source: 'error', errorMessage: error.message }
    }

    const entries: LeaderboardEntry[] = (data ?? []).map((row, idx) => ({
      id: String(row.id),
      rank: idx + 1,
      nickname: String(row.nickname),
      score: Number(row.score),
      level: Number(row.level),
      maxCombo: Number(row.max_combo),
      accuracyPct: Number(row.accuracy_pct),
      mode: row.mode as GameMode,
      createdAt: String(row.created_at),
      isCurrentPlayer: row.player_id === currentPlayerId,
    }))

    return { entries, source: 'supabase' }
  } catch (err) {
    return {
      entries: [],
      source: 'error',
      errorMessage: err instanceof Error ? err.message : 'Unable to load leaderboard',
    }
  }
}

export async function fetchChallengeById(challengeId: string): Promise<ChallengePayload | null> {
  const sb = getSupabase()
  if (!sb) return null
  try {
    const { data, error } = await sb
      .from('challenges')
      .select('id, seed, mode, challenger_name, target_score, target_level, created_at')
      .eq('id', challengeId)
      .maybeSingle()

    if (error || !data) return null
    return {
      id: String(data.id),
      seed: Number(data.seed),
      mode: data.mode as GameMode,
      challengerName: String(data.challenger_name),
      targetScore: Number(data.target_score),
      targetLevel: Number(data.target_level),
      createdAt: new Date(String(data.created_at)).getTime(),
    }
  } catch {
    return null
  }
}

export async function sendAnalyticsEventToSupabase(
  playerId: string,
  event: AnalyticsEvent
): Promise<void> {
  const sb = getSupabase()
  if (!sb) return
  try {
    await sb.from('analytics_events').insert({
      player_id: playerId,
      event_name: event.name,
      props: event.props ?? {},
    })
  } catch {
    // Non-blocking best-effort analytics
  }
}
