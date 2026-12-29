import { Award, Calendar, Flame, ShieldCheck, Skull, Timer, Trophy, Users } from 'lucide-react'
import { GAME_MODES } from '../config/modes'
import type { GameMode } from '../types/game'

interface BelowFoldProps {
  onPlayMode: (mode: GameMode) => void
  onOpenLeaderboard: () => void
  onOpenAchievements: () => void
  onOpenPrivacy: () => void
  onOpenHowToPlay: () => void
}

const ICONS: Record<GameMode, typeof Flame> = {
  classic: Flame,
  speed_rush: Timer,
  impossible: Skull,
  daily: Calendar,
  friend: Users,
}

export function BelowFoldSections({
  onPlayMode,
  onOpenLeaderboard,
  onOpenAchievements,
  onOpenPrivacy,
  onOpenHowToPlay,
}: BelowFoldProps) {
  return (
    <section className="relative z-10 w-full bg-[#070b1c] border-t border-white/10">
      <div className="max-w-5xl mx-auto px-5 sm:px-8 py-16 sm:py-20 space-y-16">
        {/* Five Modes */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Five Ways to Break Your Reflexes
              </h2>
              <p className="text-sm text-white/60 mt-1.5 max-w-xl">
                Jump into any mode in one tap. Every run adapts speed, target size, and movement
                patterns as your score climbs.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenHowToPlay}
              className="self-start sm:self-auto text-xs font-semibold text-[#a3e635] hover:underline cursor-pointer"
            >
              Read controls &amp; rules →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {GAME_MODES.map((mode) => {
              const Icon = ICONS[mode.id]
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onPlayMode(mode.id)}
                  className="group text-left p-5 rounded-3xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-white/25 transition flex flex-col justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div
                      className="w-10 h-10 rounded-2xl flex items-center justify-center mb-4"
                      style={{
                        backgroundColor: `${mode.accentColor}20`,
                        color: mode.accentColor,
                      }}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-display text-lg font-bold text-white">{mode.label}</h3>
                    <p className="text-xs text-white/60 mt-1.5 leading-relaxed">
                      {mode.description}
                    </p>
                  </div>
                  <span
                    className="text-xs font-bold tracking-wide uppercase group-hover:translate-x-1 transition-transform"
                    style={{ color: mode.accentColor }}
                  >
                    Play {mode.shortLabel} →
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* How it works + Fair play */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 sm:p-7 rounded-3xl bg-white/[0.04] border border-white/10 space-y-4">
            <div className="flex items-center gap-2 text-[#a3e635] text-xs font-bold uppercase tracking-wider">
              <Trophy className="w-4 h-4" /> Competitive Integrity
            </div>
            <h3 className="font-display text-xl font-bold text-white">
              Real scores. Verified runs. Zero fake leaderboards.
            </h3>
            <p className="text-sm text-white/65 leading-relaxed">
              Every run records deterministic timing telemetry validated server-side against
              theoretical score ceilings and tap intervals. Percentile rankings appear only when
              backed by genuine leaderboard data.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={onOpenLeaderboard}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-white transition cursor-pointer"
              >
                Open Rankings
              </button>
              <button
                type="button"
                onClick={onOpenAchievements}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-white flex items-center gap-1.5 transition cursor-pointer"
              >
                <Award className="w-3.5 h-3.5 text-[#a3e635]" /> View Badges
              </button>
            </div>
          </div>

          <div className="p-6 sm:p-7 rounded-3xl bg-white/[0.04] border border-white/10 space-y-4">
            <div className="flex items-center gap-2 text-[#38bdf8] text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" /> Privacy-First Design
            </div>
            <h3 className="font-display text-xl font-bold text-white">
              No sign-up walls. No mid-game interruptions.
            </h3>
            <p className="text-sm text-white/65 leading-relaxed">
              Progress, streaks, and unlocked environments save automatically in your browser.
              Optional sound, vibration, and reduced-motion toggles make the game comfortable on any
              device.
            </p>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 text-xs font-semibold text-white transition cursor-pointer"
            >
              Read Privacy Policy
            </button>
          </div>
        </div>

        {/* Footer */}
        <footer className="pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/45">
          <div className="font-display font-semibold text-white/70">
            ONE TAP: Beat the Impossible
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={onOpenHowToPlay} className="hover:text-white cursor-pointer">
              How to Play
            </button>
            <button type="button" onClick={onOpenLeaderboard} className="hover:text-white cursor-pointer">
              Rankings
            </button>
            <button type="button" onClick={onOpenPrivacy} className="hover:text-white cursor-pointer">
              Privacy
            </button>
          </div>
        </footer>
      </div>
    </section>
  )
}
