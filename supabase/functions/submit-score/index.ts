// Supabase Edge Function (Deno): Server-side anti-cheat score verification
// Deploy with: supabase functions deploy submit-score
// Requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY secrets (auto-injected by Supabase).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface TapEvent {
  t: number
  level: number
  angle: number
  targetCenter: number
  targetWidth: number
  deltaRad: number
  hit: boolean
  perfect: boolean
}

interface SubmitBody {
  playerId: string
  nickname: string
  mode: 'classic' | 'speed_rush' | 'impossible' | 'daily' | 'friend'
  score: number
  level: number
  hits: number
  perfects: number
  maxCombo: number
  accuracyPct: number
  durationMs: number
  seed: number
  dateKey: string | null
  nonce: string
  integrityHash: string
  events: TapEvent[]
  usedContinue: boolean
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('')
}

function makeShortId(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789'
  const arr = new Uint8Array(8)
  crypto.getRandomValues(arr)
  return Array.from(arr, (b) => chars[b % chars.length]).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ accepted: false, reason: 'method_not_allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }

  try {
    const body = (await req.json()) as SubmitBody
    const cleanName = String(body.nickname ?? '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .slice(0, 18)

    if (!cleanName || !body.playerId || !body.nonce || !Array.isArray(body.events)) {
      return json({ accepted: false, reason: 'invalid_payload' }, 400)
    }

    const validModes = new Set(['classic', 'speed_rush', 'impossible', 'daily', 'friend'])
    if (!validModes.has(body.mode)) {
      return json({ accepted: false, reason: 'invalid_mode' }, 400)
    }

    // 1. Verify integrity hash matches client-submitted telemetry envelope
    const expectedHash = await sha256Hex(
      `${body.nonce}|${body.seed}|${body.mode}|${body.score}|${body.hits}|${body.events.length}`
    )
    if (expectedHash !== body.integrityHash) {
      return json({ accepted: false, reason: 'integrity_mismatch' }, 400)
    }

    // 2. Plausibility bounds (reject speed-hacks, impossibly rapid bots, negative/NaN values)
    if (body.score < 0 || body.hits < 0 || body.perfects > body.hits || body.maxCombo > body.hits) {
      return json({ accepted: false, reason: 'invalid_stats' }, 400)
    }

    if (body.durationMs < body.hits * 95) {
      return json({ accepted: false, reason: 'implausible_tap_rate' }, 400)
    }

    if (body.mode === 'speed_rush' && body.durationMs > 35000) {
      return json({ accepted: false, reason: 'speed_rush_duration_exceeded' }, 400)
    }

    // Theoretical ceiling per hit = (250 + 50 speed bonus) * 8x max multiplier
    const maxTheoreticalScore = body.hits * 300 * 8
    if (body.score > maxTheoreticalScore) {
      return json({ accepted: false, reason: 'score_exceeds_theoretical_max' }, 400)
    }

    // Verify tap timestamps strictly increase and match hit math
    let lastT = -1
    for (const ev of body.events) {
      if (typeof ev.t !== 'number' || ev.t < lastT) {
        return json({ accepted: false, reason: 'non_monotonic_timestamps' }, 400)
      }
      if (lastT >= 0 && ev.t - lastT < 60) {
        return json({ accepted: false, reason: 'inhuman_tap_interval' }, 400)
      }
      lastT = ev.t

      if (ev.hit) {
        const tolerance = ev.targetWidth * 0.5 + 0.055
        if (Math.abs(ev.deltaRad) > tolerance) {
          return json({ accepted: false, reason: 'hit_geometry_mismatch' }, 400)
        }
      }
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    // 3. Upsert anonymous player record
    await supabase.from('players').upsert(
      {
        id: body.playerId,
        nickname: cleanName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )

    // 4. Insert validated score (unique nonce prevents duplicate replay)
    const { error: insertErr } = await supabase.from('scores').insert({
      player_id: body.playerId,
      nickname: cleanName,
      mode: body.mode,
      score: Math.round(body.score),
      level: Math.max(1, Math.round(body.level)),
      hits: Math.round(body.hits),
      perfects: Math.round(body.perfects),
      max_combo: Math.round(body.maxCombo),
      accuracy_pct: Math.min(100, Math.max(0, Math.round(body.accuracyPct))),
      duration_ms: Math.round(body.durationMs),
      seed: body.seed,
      date_key: body.dateKey,
      nonce: body.nonce,
      integrity_hash: body.integrityHash,
      used_continue: Boolean(body.usedContinue),
      validated: true,
    })

    if (insertErr) {
      return json({ accepted: false, reason: insertErr.message }, 409)
    }

    // 5. Create shareable short challenge ID
    let challengeId: string | undefined
    if (body.score > 0 && !body.usedContinue) {
      const candidate = makeShortId()
      const { error: chErr } = await supabase.from('challenges').insert({
        id: candidate,
        creator_id: body.playerId,
        challenger_name: cleanName,
        mode: body.mode,
        seed: body.seed,
        target_score: Math.round(body.score),
        target_level: Math.max(1, Math.round(body.level)),
      })
      if (!chErr) challengeId = candidate
    }

    // 6. Compute GENUINE percentile ranking (only reported if sampleSize >= 5)
    let percentile: number | null = null
    let sampleSize: number | null = null

    if (!body.usedContinue) {
      const { count: totalCount } = await supabase
        .from('scores')
        .select('id', { count: 'exact', head: true })
        .eq('mode', body.mode)
        .eq('validated', true)
        .eq('used_continue', false)

      if (typeof totalCount === 'number' && totalCount >= 5) {
        const { count: belowCount } = await supabase
          .from('scores')
          .select('id', { count: 'exact', head: true })
          .eq('mode', body.mode)
          .eq('validated', true)
          .eq('used_continue', false)
          .lt('score', Math.round(body.score))

        sampleSize = totalCount
        percentile = Math.round(((belowCount ?? 0) / totalCount) * 100)
      }
    }

    return json({
      accepted: true,
      challengeId,
      percentile,
      sampleSize,
    })
  } catch (err) {
    return json({ accepted: false, reason: err instanceof Error ? err.message : 'server_error' }, 500)
  }
})

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}
