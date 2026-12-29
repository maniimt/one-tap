import {
  Flame,
  Palette,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { MODE_MAP } from '../config/modes'
import type { GameMode, GamePhase } from '../types/game'

interface HudBarProps {
  phase: GamePhase
  mode: GameMode
  bestScore: number
  streakCount: number
  showStreak: boolean
  soundEnabled: boolean
  environmentName: string
  challengerName?: string
  challengeTarget?: number
  onToggleSound: () => void
  onOpenLeaderboard: () => void
  onOpenThemes: () => void
  onOpenSettings: () => void
  onExitRun: () => void
}

export function HudBar({
  phase,
  mode,
  bestScore,
  streakCount,
  showStreak,
  soundEnabled,
  environmentName,
  challengerName,
  challengeTarget,
  onToggleSound,
  onOpenLeaderboard,
  onOpenThemes,
  onOpenSettings,
  onExitRun,
}: HudBarProps) {
  const modeCfg = MODE_MAP[mode]

  return (
    <header
      className="fixed top-0 left-0 right-0 z-30 flex items-center justify-between px-4 sm:px-6 pointer-events-none"
      style={{ paddingTop: 'max(14px, var(--safe-top))' }}
    >
      {/* Left slot: compact brand or active run pill */}
      <div className="flex items-center gap-2 pointer-events-auto min-w-0">
        {phase === 'playing' ? (
          <div className="surface-pill flex items-center gap-2.5 px-3.5 py-2 rounded-full text-xs font-mono-num">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: modeCfg.accentColor }}
            />
            <span className="font-semibold text-white uppercase tracking-wider truncate">
              {modeCfg.shortLabel}
            </span>
            {bestScore > 0 && (
              <span className="text-white/55 hidden xs:inline">
                BEST {bestScore.toLocaleString()}
              </span>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onExitRun}
            className="flex items-center gap-2 group cursor-pointer"
            aria-label="ONE TAP Home"
          >
            <img
              src="/icon-192.png"
              alt=""
              className="w-8 h-8 rounded-xl shadow-md ring-1 ring-white/20"
            />
            <div className="text-left hidden sm:block">
              <div className="font-display font-bold text-sm leading-tight tracking-tight text-white">
                ONE TAP
              </div>
              <div className="text-[11px] text-white/50 leading-tight">{environmentName}</div>
            </div>
          </button>
        )}

        {phase !== 'playing' && showStreak && streakCount > 0 && (
          <div
            className="surface-pill flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-mono-num text-[#fb923c]"
            title={`${streakCount}-day streak`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{streakCount}d</span>
          </div>
        )}
      </div>

      {/* Center active challenge badge during play */}
      {phase === 'playing' && challengerName && typeof challengeTarget === 'number' && (
        <div className="surface-pill px-3.5 py-1.5 rounded-full text-[11px] font-mono-num text-[#e9d5ff] pointer-events-none hidden sm:flex items-center gap-1.5">
          <span>BEAT {challengerName.toUpperCase()}:</span>
          <span className="font-bold text-white">{challengeTarget.toLocaleString()}</span>
        </div>
      )}

      {/* Right controls */}
      <nav className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto" aria-label="Game controls">
        <button
          id="btn-toggle-sound"
          type="button"
          onClick={onToggleSound}
          className="surface-pill w-10 h-10 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer"
          aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
          title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
        >
          {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-white/50" />}
        </button>

        {phase === 'playing' ? (
          <button
            id="btn-exit-run"
            type="button"
            onClick={onExitRun}
            className="surface-pill w-10 h-10 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Exit to menu"
            title="Exit to menu"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <>
            <button
              id="btn-open-leaderboard"
              type="button"
              onClick={onOpenLeaderboard}
              className="surface-pill w-10 h-10 rounded-full flex items-center justify-center text-white/85 hover:text-[#fde047] hover:bg-white/10 transition cursor-pointer"
              aria-label="Leaderboards"
              title="Leaderboards"
            >
              <Trophy className="w-4 h-4" />
            </button>
            <button
              id="btn-open-themes"
              type="button"
              onClick={onOpenThemes}
              className="surface-pill w-10 h-10 rounded-full flex items-center justify-center text-white/85 hover:text-[#c084fc] hover:bg-white/10 transition cursor-pointer"
              aria-label="Themes and environments"
              title="Themes"
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              id="btn-open-settings"
              type="button"
              onClick={onOpenSettings}
              className="surface-pill w-10 h-10 rounded-full flex items-center justify-center text-white/85 hover:text-[#38bdf8] hover:bg-white/10 transition cursor-pointer"
              aria-label="Settings"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </>
        )}
      </nav>
    </header>
  )
}
