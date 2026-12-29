import {
  Check,
  Copy,
  Download,
  MessageCircle,
  Play,
  RotateCcw,
  Share2,
  Sparkles,
  Trophy,
  Video,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { MODE_MAP } from '../config/modes'
import { buildViralCopy } from '../game/scorecard'
import type { RunSummary } from '../types/game'

interface GameOverOverlayProps {
  run: RunSummary
  nickname: string
  adFreeUnlocked: boolean
  canOfferContinue: boolean
  isContinuing: boolean
  challengeUrl: string
  onReplay: () => void
  onContinue: () => void
  onMenu: () => void
  onShareWhatsApp: () => void
  onShareNative: () => void
  onCopyLink: () => Promise<boolean>
  onDownloadCard: () => void
  onOpenLeaderboard: () => void
}

export function GameOverOverlay({
  run,
  nickname,
  adFreeUnlocked,
  canOfferContinue,
  isContinuing,
  onReplay,
  onContinue,
  onMenu,
  onShareWhatsApp,
  onShareNative,
  onCopyLink,
  onDownloadCard,
  onOpenLeaderboard,
}: GameOverOverlayProps) {
  const [copied, setCopied] = useState(false)
  const [armed, setArmed] = useState(false)
  const modeCfg = MODE_MAP[run.mode]
  const copy = buildViralCopy(run, nickname)

  // Guard 350ms so a rapid accidental miss-tap never skips the result card
  useEffect(() => {
    const t = setTimeout(() => setArmed(true), 350)
    return () => clearTimeout(t)
  }, [run.id])

  const handleCopy = async () => {
    const ok = await onCopyLink()
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
  }

  const missText =
    run.missOffsetDeg !== null && Math.abs(run.missOffsetDeg) > 0
      ? Math.abs(run.missOffsetDeg) <= 12
        ? `SO CLOSE! ${Math.abs(run.missOffsetDeg).toFixed(1)}° ${run.missOffsetDeg < 0 ? 'early' : 'late'}`
        : `${Math.abs(run.missOffsetDeg).toFixed(1)}° ${run.missOffsetDeg < 0 ? 'early' : 'late'}`
      : run.mode === 'speed_rush'
        ? "TIME'S UP"
        : null

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 sm:p-6 bg-[#060917]/55 backdrop-blur-sm animate-fade-in overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Run results"
    >
      <div className="surface-glass animate-pop-in w-full max-w-sm rounded-[28px] p-5 sm:p-6 text-center my-auto">
        {/* Top status badge */}
        <div className="flex items-center justify-center gap-2 mb-3">
          {run.challengeBeat ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#c084fc]/20 text-[#e9d5ff] text-[11px] font-bold tracking-wider uppercase">
              <Trophy className="w-3.5 h-3.5" /> Crown Taken
            </span>
          ) : run.isNewBest ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fde047]/20 text-[#fde047] text-[11px] font-bold tracking-wider uppercase">
              <Sparkles className="w-3.5 h-3.5" /> New Personal Best
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 text-[11px] font-bold tracking-wider uppercase"
              style={{ color: modeCfg.accentColor }}
            >
              {modeCfg.label}
            </span>
          )}
        </div>

        {/* Hero Result */}
        <div className="font-mono-num text-5xl sm:text-6xl font-extrabold text-white tracking-tight leading-none">
          {run.mode === 'speed_rush' ? run.score.toLocaleString() : `LVL ${run.level}`}
        </div>
        <div className="font-mono-num text-sm text-white/65 mt-1.5">
          {run.mode === 'speed_rush'
            ? `${run.hits} hits in 30s`
            : `${run.score.toLocaleString()} pts`}
          {run.previousBest > 0 && !run.isNewBest && (
            <span className="text-white/45"> · Best {run.previousBest.toLocaleString()}</span>
          )}
        </div>

        {/* Behavioral "so close" miss feedback */}
        {missText && (
          <div className="mt-2.5 text-xs font-mono-num font-bold tracking-wide text-[#fb7185]">
            {missText}
          </div>
        )}

        {/* Head-to-head Friend Challenge feedback */}
        {run.mode === 'friend' && run.challengerName && typeof run.challengerScore === 'number' && (
          <div
            className={`mt-3 rounded-2xl px-3.5 py-2 text-xs font-semibold ${
              run.challengeBeat
                ? 'bg-[#a3e635]/15 text-[#d9f99d]'
                : 'bg-white/8 text-white/80'
            }`}
          >
            {run.challengeBeat
              ? `You beat ${run.challengerName} (${run.challengerScore.toLocaleString()} pts)!`
              : `${Math.max(0, run.challengerScore - run.score + 1).toLocaleString()} pts away from beating ${run.challengerName}`}
          </div>
        )}

        {/* Verified percentile ONLY when genuinely returned by backend */}
        {typeof run.percentile === 'number' && (run.percentileSampleSize ?? 0) >= 5 && (
          <div className="mt-2.5 text-xs font-semibold text-[#a3e635]">
            Top {Math.max(1, 100 - run.percentile)}% of {run.percentileSampleSize} verified runs
          </div>
        )}

        {/* Compact stat strip */}
        <div className="grid grid-cols-3 gap-2 mt-4 mb-5 py-3 px-2 rounded-2xl bg-white/[0.06] border border-white/10">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
              Combo
            </div>
            <div className="font-mono-num text-lg font-bold text-white mt-0.5">
              {run.maxCombo}x
            </div>
          </div>
          <div className="border-x border-white/10">
            <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
              Perfect
            </div>
            <div className="font-mono-num text-lg font-bold text-[#a3e635] mt-0.5">
              {run.perfects}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-white/50 font-semibold">
              Accuracy
            </div>
            <div className="font-mono-num text-lg font-bold text-[#38bdf8] mt-0.5">
              {run.accuracyPct}%
            </div>
          </div>
        </div>

        {/* Instant Primary CTA */}
        <button
          id="btn-play-again"
          type="button"
          disabled={!armed}
          onClick={onReplay}
          className="w-full py-3.5 px-6 rounded-2xl bg-[#a3e635] text-[#08111f] font-display font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-[#a3e635]/25 hover:brightness-110 active:scale-[0.98] transition cursor-pointer disabled:opacity-70"
        >
          <RotateCcw className="w-4 h-4 stroke-[2.5]" />
          PLAY AGAIN
        </button>

        {/* Optional Rewarded Continue (Classic only, never on ranked/daily/impossible) */}
        {canOfferContinue && (
          <button
            id="btn-second-chance"
            type="button"
            disabled={isContinuing}
            onClick={onContinue}
            className="w-full mt-2.5 py-2.5 px-4 rounded-2xl bg-white/10 hover:bg-white/16 border border-white/15 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
          >
            {adFreeUnlocked ? <Play className="w-3.5 h-3.5 text-[#38bdf8]" /> : <Video className="w-3.5 h-3.5 text-[#fb923c]" />}
            {isContinuing
              ? 'Loading...'
              : adFreeUnlocked
                ? 'Second Chance (Ad-Free Perk)'
                : 'Second Chance (Optional Rewarded Ad)'}
          </button>
        )}

        {/* Viral share prompt */}
        <p className="text-[11px] text-white/55 mt-4 mb-2 font-medium truncate">
          {copy.headline}
        </p>

        <div className="grid grid-cols-4 gap-2">
          <button
            id="btn-share-whatsapp"
            type="button"
            onClick={onShareWhatsApp}
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-[#25d366]/18 hover:bg-[#25d366]/28 text-[#86efac] text-[10px] font-semibold transition cursor-pointer"
            aria-label="Share on WhatsApp"
          >
            <MessageCircle className="w-4 h-4" />
            <span>WhatsApp</span>
          </button>
          <button
            id="btn-share-native"
            type="button"
            onClick={onShareNative}
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-[#38bdf8]/18 hover:bg-[#38bdf8]/28 text-[#bae6fd] text-[10px] font-semibold transition cursor-pointer"
            aria-label="Share score"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
          <button
            id="btn-copy-challenge"
            type="button"
            onClick={handleCopy}
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-[#c084fc]/18 hover:bg-[#c084fc]/28 text-[#e9d5ff] text-[10px] font-semibold transition cursor-pointer"
            aria-label="Copy challenge link"
          >
            {copied ? <Check className="w-4 h-4 text-[#a3e635]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied' : 'Link'}</span>
          </button>
          <button
            id="btn-download-card"
            type="button"
            onClick={onDownloadCard}
            className="flex flex-col items-center justify-center gap-1 py-2.5 rounded-2xl bg-[#fb923c]/18 hover:bg-[#fb923c]/28 text-[#fed7aa] text-[10px] font-semibold transition cursor-pointer"
            aria-label="Download scorecard image"
          >
            <Download className="w-4 h-4" />
            <span>Card</span>
          </button>
        </div>

        {/* Footer links */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/10 text-xs">
          <button
            type="button"
            onClick={onMenu}
            className="text-white/60 hover:text-white transition cursor-pointer"
          >
            Change mode
          </button>
          <button
            type="button"
            onClick={onOpenLeaderboard}
            className="text-white/75 hover:text-[#fde047] font-semibold flex items-center gap-1 transition cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" /> Rankings
          </button>
        </div>
      </div>
    </div>
  )
}
