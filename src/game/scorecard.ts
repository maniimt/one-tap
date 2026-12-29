import { getThemeById } from '../config/environments'
import { MODE_MAP } from '../config/modes'
import type { RunSummary, SharedScoreCopy } from '../types/game'

export function buildViralCopy(run: RunSummary, nickname: string): SharedScoreCopy {
  const modeLabel = MODE_MAP[run.mode].label
  if (run.mode === 'speed_rush') {
    return {
      headline: `I scored ${run.score.toLocaleString()} in 30 seconds.`,
      message: `Think you're faster than me? Prove it.\nI scored ${run.score.toLocaleString()} pts (${run.maxCombo}x combo) in ONE TAP ${modeLabel}.`,
    }
  }
  if (run.mode === 'impossible') {
    return {
      headline: `I survived ${run.level} levels on Impossible.`,
      message: `One tap. One mistake. How far can you go?\n${nickname} hit level ${run.level} (${run.score.toLocaleString()} pts) in ONE TAP Impossible Mode.`,
    }
  }
  if (run.mode === 'daily') {
    return {
      headline: `Daily #${run.dateKey ?? 'today'}: ${run.score.toLocaleString()} pts`,
      message: `I survived ${run.level} levels in today's ONE TAP Daily Challenge. Can you beat me?`,
    }
  }
  if (run.level >= 15) {
    return {
      headline: `I survived ${run.level} levels. Can you beat me?`,
      message: `I survived ${run.level} levels (${run.score.toLocaleString()} pts) in ONE TAP: Beat the Impossible. Can you beat me?`,
    }
  }
  return {
    headline: `One tap. One mistake. How far can you go?`,
    message: `I reached level ${run.level} (${run.score.toLocaleString()} pts) in ONE TAP: Beat the Impossible. Think you can beat me?`,
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/**
 * Generates a crisp 1080×1350 (4:5 social-ready) PNG scorecard Blob
 * matching the player's environment palette and run stats.
 */
export async function generateScorecardBlob(
  run: RunSummary,
  nickname: string,
  challengeHost: string
): Promise<Blob> {
  const width = 1080
  const height = 1350
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!

  const theme = getThemeById(run.environmentId)
  const mode = MODE_MAP[run.mode]
  const copy = buildViralCopy(run, nickname)

  // Rich gradient backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, theme.bgStart)
  bg.addColorStop(0.5, theme.bgMid)
  bg.addColorStop(1, theme.bgEnd)
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  // Ambient aura glows
  const g1 = ctx.createRadialGradient(width * 0.2, height * 0.16, 40, width * 0.2, height * 0.16, 620)
  g1.addColorStop(0, theme.glowA)
  g1.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g1
  ctx.fillRect(0, 0, width, height)

  const g2 = ctx.createRadialGradient(width * 0.82, height * 0.78, 40, width * 0.82, height * 0.78, 620)
  g2.addColorStop(0, theme.glowB)
  g2.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g2
  ctx.fillRect(0, 0, width, height)

  // Top brand badge
  ctx.textAlign = 'center'
  ctx.fillStyle = 'rgba(255,255,255,0.72)'
  ctx.font = '700 30px "Space Grotesk", sans-serif'
  ctx.fillText('ONE TAP: BEAT THE IMPOSSIBLE', width / 2, 118)

  // Mode pill
  drawRoundedRect(ctx, width / 2 - 190, 152, 380, 62, 31)
  ctx.fillStyle = 'rgba(255,255,255,0.1)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = mode.accentColor
  ctx.font = '700 26px "Inter", sans-serif'
  ctx.fillText(mode.label.toUpperCase(), width / 2, 192)

  // Decorative precision orbital ring behind hero stat
  const cx = width / 2
  const cy = 540
  const ringR = 235

  ctx.beginPath()
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
  ctx.strokeStyle = 'rgba(255,255,255,0.13)'
  ctx.lineWidth = 26
  ctx.stroke()

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, ringR, -Math.PI * 0.65, -Math.PI * 0.15)
  ctx.strokeStyle = theme.targetColor
  ctx.lineWidth = 26
  ctx.lineCap = 'round'
  ctx.shadowColor = theme.targetGlow
  ctx.shadowBlur = 40
  ctx.stroke()
  ctx.restore()

  // Indicator orb at bullseye
  const orbAngle = -Math.PI * 0.4
  const ox = cx + Math.cos(orbAngle) * ringR
  const oy = cy + Math.sin(orbAngle) * ringR
  ctx.save()
  ctx.beginPath()
  ctx.arc(ox, oy, 22, 0, Math.PI * 2)
  ctx.fillStyle = '#ffffff'
  ctx.shadowColor = theme.indicatorColor
  ctx.shadowBlur = 32
  ctx.fill()
  ctx.restore()

  // Hero stat inside ring
  ctx.fillStyle = 'rgba(255,255,255,0.64)'
  ctx.font = '700 26px "Inter", sans-serif'
  ctx.fillText(run.mode === 'speed_rush' ? '30S SCORE' : 'LEVEL REACHED', cx, cy - 68)

  ctx.fillStyle = '#ffffff'
  ctx.font = '800 132px "JetBrains Mono", monospace'
  const heroVal = run.mode === 'speed_rush' ? run.score.toLocaleString() : String(run.level)
  ctx.fillText(heroVal, cx, cy + 44)

  ctx.fillStyle = theme.accentText
  ctx.font = '700 32px "JetBrains Mono", monospace'
  ctx.fillText(
    run.mode === 'speed_rush'
      ? `LVL ${run.level}`
      : `${run.score.toLocaleString()} PTS`,
    cx,
    cy + 108
  )

  // Headline prompt
  ctx.fillStyle = '#f8fafc'
  ctx.font = '700 44px "Space Grotesk", sans-serif'
  ctx.fillText(copy.headline, cx, 888)

  // Stats grid panel
  drawRoundedRect(ctx, 84, 946, width - 168, 178, 32)
  ctx.fillStyle = 'rgba(11, 16, 38, 0.56)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'
  ctx.lineWidth = 2
  ctx.stroke()

  const stats = [
    { label: 'MAX COMBO', value: `${run.maxCombo}x` },
    { label: 'PERFECTS', value: String(run.perfects) },
    { label: 'ACCURACY', value: `${run.accuracyPct}%` },
  ]
  const colW = (width - 168) / 3
  stats.forEach((s, i) => {
    const sx = 84 + colW * i + colW / 2
    ctx.fillStyle = 'rgba(255,255,255,0.58)'
    ctx.font = '600 22px "Inter", sans-serif'
    ctx.fillText(s.label, sx, 1006)
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 48px "JetBrains Mono", monospace'
    ctx.fillText(s.value, sx, 1074)
  })

  // Player badge + verified percentile ONLY when real backend returned it
  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  ctx.font = '700 32px "Space Grotesk", sans-serif'
  ctx.fillText(`PLAYER: ${nickname.toUpperCase()}`, cx, 1200)

  if (typeof run.percentile === 'number' && (run.percentileSampleSize ?? 0) >= 5) {
    ctx.fillStyle = theme.accentText
    ctx.font = '600 26px "Inter", sans-serif'
    ctx.fillText(`Top ${Math.max(1, 100 - run.percentile)}% on the live leaderboard`, cx, 1244)
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.56)'
    ctx.font = '500 24px "Inter", sans-serif'
    ctx.fillText(`Challenge link: ${challengeHost}`, cx, 1244)
  }

  // Footer
  ctx.fillStyle = 'rgba(255,255,255,0.4)'
  ctx.font = '600 20px "JetBrains Mono", monospace'
  ctx.fillText(theme.name.toUpperCase() + (run.dateKey ? `  •  ${run.dateKey}` : ''), cx, 1300)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Failed to render scorecard image'))
    }, 'image/png')
  })
}
