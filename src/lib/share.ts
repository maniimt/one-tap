import { buildViralCopy, generateScorecardBlob } from '../game/scorecard'
import type { ChallengePayload, GameMode, RunSummary } from '../types/game'

function getSiteOrigin(): string {
  const configured = import.meta.env.VITE_PUBLIC_SITE_URL?.trim()
  if (configured) return configured.replace(/\/$/, '')
  return typeof window !== 'undefined' ? window.location.origin : ''
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str)
  let bin = ''
  bytes.forEach((b) => {
    bin += String.fromCharCode(b)
  })
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)
  const bin = atob(padded)
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0))
  return new TextDecoder().decode(bytes)
}

export function encodeChallengeLink(payload: ChallengePayload, shortId?: string): string {
  const base = getSiteOrigin()
  if (shortId) {
    return `${base}/?challenge=${encodeURIComponent(shortId)}`
  }
  const compact = JSON.stringify({
    s: payload.seed,
    m: payload.mode,
    n: payload.challengerName.slice(0, 18),
    p: payload.targetScore,
    l: payload.targetLevel,
    t: payload.createdAt,
  })
  return `${base}/?c=${encodeURIComponent(toBase64Url(compact))}`
}

export function parseChallengeFromUrl(search: string = window.location.search): {
  shortId: string | null
  inlinePayload: ChallengePayload | null
} {
  const params = new URLSearchParams(search)
  const shortId = params.get('challenge')
  const rawInline = params.get('c')

  if (rawInline) {
    try {
      const parsed = JSON.parse(fromBase64Url(decodeURIComponent(rawInline))) as {
        s: number
        m: GameMode
        n: string
        p: number
        l: number
        t: number
      }
      if (
        typeof parsed.s === 'number' &&
        typeof parsed.p === 'number' &&
        typeof parsed.l === 'number' &&
        typeof parsed.n === 'string'
      ) {
        return {
          shortId: null,
          inlinePayload: {
            seed: parsed.s >>> 0,
            mode: parsed.m === 'impossible' || parsed.m === 'speed_rush' || parsed.m === 'daily' ? parsed.m : 'classic',
            challengerName: parsed.n.slice(0, 18) || 'Friend',
            targetScore: Math.max(0, Math.round(parsed.p)),
            targetLevel: Math.max(1, Math.round(parsed.l)),
            createdAt: typeof parsed.t === 'number' ? parsed.t : Date.now(),
          },
        }
      }
    } catch {
      return { shortId: null, inlinePayload: null }
    }
  }

  return { shortId, inlinePayload: null }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall through to textarea fallback
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

export function buildWhatsAppUrl(run: RunSummary, nickname: string, challengeUrl: string): string {
  const copy = buildViralCopy(run, nickname)
  const text = `${copy.message}\n\nPlay & beat my score:\n${challengeUrl}`
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export async function shareScoreNative(
  run: RunSummary,
  nickname: string,
  challengeUrl: string
): Promise<'shared' | 'copied' | 'cancelled'> {
  const copy = buildViralCopy(run, nickname)
  const text = `${copy.message}\n${challengeUrl}`

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      let hostLabel = challengeUrl.replace(/^https?:\/\//, '').split('?')[0]
      if (hostLabel.length > 28) hostLabel = hostLabel.slice(0, 28)
      const blob = await generateScorecardBlob(run, nickname, hostLabel)
      const file = new File([blob], `one-tap-${run.level}lvl.png`, { type: 'image/png' })

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'ONE TAP: Beat the Impossible',
          text,
          files: [file],
        })
        return 'shared'
      }
      await navigator.share({
        title: 'ONE TAP: Beat the Impossible',
        text,
        url: challengeUrl,
      })
      return 'shared'
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  const copied = await copyText(text)
  return copied ? 'copied' : 'cancelled'
}

export async function downloadScorecard(run: RunSummary, nickname: string): Promise<void> {
  const origin = getSiteOrigin().replace(/^https?:\/\//, '')
  const blob = await generateScorecardBlob(run, nickname, origin || 'ONE TAP')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `one-tap-${run.mode}-${run.score}.png`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
