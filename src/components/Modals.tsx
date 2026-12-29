import {
  Award,
  Check,
  Crosshair,
  Crown,
  Flame,
  Globe,
  Lock,
  ShieldCheck,
  Skull,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ACHIEVEMENTS } from '../config/achievements'
import { ENVIRONMENTS, PREMIUM_THEMES } from '../config/environments'
import { GAME_MODES, MODE_MAP } from '../config/modes'
import { MONETIZATION_CONFIG } from '../config/monetization'
import { getAnalyticsSummary } from '../lib/analytics'
import { fetchLeaderboard, isSupabaseConfigured, type LeaderboardResult } from '../lib/supabase'
import type { GameMode, PlayerProfile, PlayerSettings } from '../types/game'

export type ModalId =
  | null
  | 'leaderboard'
  | 'themes'
  | 'achievements'
  | 'settings'
  | 'howtoplay'
  | 'privacy'

const ICON_MAP = {
  Crosshair,
  Flame,
  Zap,
  Sun,
  Crown,
  Timer,
  Skull,
  Globe,
  Trophy,
  Sparkles,
}

interface ModalsProps {
  activeModal: ModalId
  profile: PlayerProfile
  initialMode: GameMode
  onClose: () => void
  onSelectTheme: (themeId: string) => void
  onTogglePremiumPreview: (themeId: string) => void
  onToggleAdFreePreview: () => void
  onUpdateNickname: (nickname: string) => void
  onUpdateSettings: (partial: Partial<PlayerSettings>) => void
  onResetData: () => void
  onOpenAchievements: () => void
}

export function Modals({
  activeModal,
  profile,
  initialMode,
  onClose,
  onSelectTheme,
  onTogglePremiumPreview,
  onToggleAdFreePreview,
  onUpdateNickname,
  onUpdateSettings,
  onResetData,
  onOpenAchievements,
}: ModalsProps) {
  useEffect(() => {
    if (!activeModal) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeModal, onClose])

  if (!activeModal) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 bg-[#050814]/70 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="surface-glass animate-pop-in w-full sm:max-w-lg max-h-[88svh] sm:max-h-[84vh] rounded-t-[28px] sm:rounded-[28px] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 sm:px-6 pt-5 pb-3.5 border-b border-white/10 shrink-0">
          <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
            {activeModal === 'leaderboard' && (
              <>
                <Trophy className="w-5 h-5 text-[#fde047]" /> Leaderboards
              </>
            )}
            {activeModal === 'themes' && (
              <>
                <Sparkles className="w-5 h-5 text-[#c084fc]" /> Themes &amp; Perks
              </>
            )}
            {activeModal === 'achievements' && (
              <>
                <Award className="w-5 h-5 text-[#a3e635]" /> Badges ({profile.achievements.length}/{ACHIEVEMENTS.length})
              </>
            )}
            {activeModal === 'settings' && (
              <>
                <Zap className="w-5 h-5 text-[#38bdf8]" /> Settings
              </>
            )}
            {activeModal === 'howtoplay' && (
              <>
                <Crosshair className="w-5 h-5 text-[#a3e635]" /> How to Play
              </>
            )}
            {activeModal === 'privacy' && (
              <>
                <ShieldCheck className="w-5 h-5 text-[#38bdf8]" /> Privacy Policy
              </>
            )}
          </h2>
          <button
            id="btn-close-modal"
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
          {activeModal === 'leaderboard' && (
            <LeaderboardBody
              profile={profile}
              initialMode={initialMode}
              onOpenAchievements={onOpenAchievements}
            />
          )}
          {activeModal === 'themes' && (
            <ThemesBody
              profile={profile}
              onSelectTheme={onSelectTheme}
              onTogglePremiumPreview={onTogglePremiumPreview}
              onToggleAdFreePreview={onToggleAdFreePreview}
            />
          )}
          {activeModal === 'achievements' && <AchievementsBody profile={profile} />}
          {activeModal === 'settings' && (
            <SettingsBody
              profile={profile}
              onUpdateNickname={onUpdateNickname}
              onUpdateSettings={onUpdateSettings}
              onResetData={onResetData}
            />
          )}
          {activeModal === 'howtoplay' && <HowToPlayBody />}
          {activeModal === 'privacy' && <PrivacyBody />}
        </div>
      </div>
    </div>
  )
}

function LeaderboardBody({
  profile,
  initialMode,
  onOpenAchievements,
}: {
  profile: PlayerProfile
  initialMode: GameMode
  onOpenAchievements: () => void
}) {
  const [scope, setScope] = useState<'global' | 'weekly' | 'personal'>(
    isSupabaseConfigured ? 'global' : 'personal'
  )
  const [mode, setMode] = useState<GameMode>(initialMode)
  const [fetched, setFetched] = useState<{ key: string; result: LeaderboardResult } | null>(null)
  const requestKey = `${scope}:${mode}`
  const loading = scope !== 'personal' && fetched?.key !== requestKey
  const result = fetched?.key === requestKey ? fetched.result : null

  useEffect(() => {
    if (scope === 'personal') return
    let active = true
    fetchLeaderboard(mode, scope, profile.playerId).then((res) => {
      if (active) {
        setFetched({ key: requestKey, result: res })
      }
    })
    return () => {
      active = false
    }
  }, [mode, scope, profile.playerId, requestKey])

  const personalRuns = profile.history
    .filter((r) => r.mode === mode)
    .sort((a, b) => b.score - a.score)
    .slice(0, 15)

  return (
    <div className="space-y-4">
      {/* Scope tabs */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white/8">
        {(['global', 'weekly', 'personal'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setScope(tab)}
            className={`py-2 rounded-xl text-xs font-semibold capitalize transition cursor-pointer ${
              scope === tab ? 'bg-white text-[#0b1026]' : 'text-white/70 hover:text-white'
            }`}
          >
            {tab === 'personal' ? 'My Runs' : tab}
          </button>
        ))}
      </div>

      {/* Mode filter */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {GAME_MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              mode === m.id
                ? 'bg-[#a3e635] text-[#08111f]'
                : 'bg-white/8 text-white/70 hover:text-white'
            }`}
          >
            {m.shortLabel}
          </button>
        ))}
      </div>

      {/* Content */}
      {scope === 'personal' ? (
        personalRuns.length === 0 ? (
          <div className="text-center py-8 text-sm text-white/55">
            No {MODE_MAP[mode].label} runs yet. Play one round to record your personal best!
          </div>
        ) : (
          <div className="space-y-2">
            {personalRuns.map((run, idx) => (
              <div
                key={run.id}
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white/[0.06] border border-white/10"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono-num text-xs font-bold text-white/45 w-5">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="font-mono-num text-sm font-bold text-white">
                      {run.score.toLocaleString()} pts
                    </div>
                    <div className="text-[11px] text-white/50 font-mono-num">
                      LVL {run.level} · {run.maxCombo}x · {run.accuracyPct}% acc
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-white/40 font-mono-num shrink-0">
                  {new Date(run.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )
      ) : loading ? (
        <div className="text-center py-8 text-sm text-white/60">Loading live rankings...</div>
      ) : result?.source === 'unconfigured' ? (
        <div className="rounded-2xl bg-white/[0.06] border border-white/12 p-5 text-center space-y-2">
          <div className="text-sm font-semibold text-white">Global Rankings Not Connected Yet</div>
          <p className="text-xs text-white/60 leading-relaxed">
            No fabricated scores are shown. Connect your Supabase credentials in{' '}
            <code className="text-[#38bdf8]">.env</code> and apply{' '}
            <code className="text-[#a3e635]">supabase/schema.sql</code> to enable live global and
            weekly rankings with server-side anti-cheat verification.
          </p>
          <button
            type="button"
            onClick={() => setScope('personal')}
            className="mt-2 px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-xs font-semibold text-white transition cursor-pointer"
          >
            View My Personal Runs
          </button>
        </div>
      ) : result?.source === 'error' ? (
        <div className="rounded-2xl bg-[#fb7185]/12 border border-[#fb7185]/25 p-4 text-center text-xs text-[#fecdd3]">
          Unable to load rankings right now ({result.errorMessage}). Showing offline mode.
        </div>
      ) : result && result.entries.length === 0 ? (
        <div className="text-center py-8 text-sm text-white/55">
          No verified scores posted for {MODE_MAP[mode].label} yet. Be the first!
        </div>
      ) : (
        <div className="space-y-2">
          {result?.entries.map((entry) => (
            <div
              key={entry.id}
              className={`flex items-center justify-between px-4 py-3 rounded-2xl border ${
                entry.isCurrentPlayer
                  ? 'bg-[#a3e635]/14 border-[#a3e635]/40'
                  : 'bg-white/[0.06] border-white/10'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`font-mono-num text-xs font-bold w-6 ${
                    entry.rank === 1
                      ? 'text-[#fde047]'
                      : entry.rank === 2
                        ? 'text-slate-200'
                        : entry.rank === 3
                          ? 'text-[#fb923c]'
                          : 'text-white/45'
                  }`}
                >
                  #{entry.rank}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-white truncate">
                    {entry.nickname} {entry.isCurrentPlayer && '(You)'}
                  </div>
                  <div className="text-[11px] text-white/50 font-mono-num">
                    LVL {entry.level} · {entry.maxCombo}x · {entry.accuracyPct}%
                  </div>
                </div>
              </div>
              <div className="font-mono-num text-sm font-bold text-white shrink-0">
                {entry.score.toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Shortcut to achievements */}
      <button
        type="button"
        onClick={onOpenAchievements}
        className="w-full py-3 px-4 rounded-2xl bg-white/8 hover:bg-white/14 border border-white/10 flex items-center justify-between text-xs font-semibold text-white transition cursor-pointer"
      >
        <span className="flex items-center gap-2">
          <Award className="w-4 h-4 text-[#a3e635]" />
          Achievement Badges
        </span>
        <span className="font-mono-num text-white/60">
          {profile.achievements.length}/{ACHIEVEMENTS.length} unlocked
        </span>
      </button>
    </div>
  )
}

function ThemesBody({
  profile,
  onSelectTheme,
  onTogglePremiumPreview,
  onToggleAdFreePreview,
}: {
  profile: PlayerProfile
  onSelectTheme: (themeId: string) => void
  onTogglePremiumPreview: (themeId: string) => void
  onToggleAdFreePreview: () => void
}) {
  return (
    <div className="space-y-5">
      {/* Dynamic Progression toggle */}
      <button
        type="button"
        onClick={() => onSelectTheme('auto')}
        className={`w-full text-left p-4 rounded-2xl border transition flex items-center justify-between cursor-pointer ${
          profile.selectedThemeId === 'auto'
            ? 'bg-white/14 border-[#a3e635]/60'
            : 'bg-white/[0.06] border-white/10 hover:bg-white/10'
        }`}
      >
        <div>
          <div className="font-display font-bold text-sm text-white">Dynamic Progression</div>
          <div className="text-xs text-white/60 mt-0.5">
            Automatically shifts environments as you climb levels
          </div>
        </div>
        {profile.selectedThemeId === 'auto' && <Check className="w-5 h-5 text-[#a3e635] shrink-0" />}
      </button>

      {/* Unlockable Environments */}
      <div>
        <div className="text-[11px] uppercase tracking-wider font-bold text-white/50 mb-2.5">
          Unlock by Playing
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {ENVIRONMENTS.map((env) => {
            const unlocked = profile.unlockedThemes.includes(env.id)
            const selected = profile.selectedThemeId === env.id
            return (
              <button
                key={env.id}
                type="button"
                disabled={!unlocked}
                onClick={() => onSelectTheme(env.id)}
                className={`relative overflow-hidden p-3.5 rounded-2xl border text-left transition ${
                  selected
                    ? 'border-[#a3e635] ring-1 ring-[#a3e635]/40 cursor-pointer'
                    : unlocked
                      ? 'border-white/15 hover:border-white/35 cursor-pointer'
                      : 'border-white/10 opacity-60 cursor-not-allowed'
                }`}
                style={{
                  background: `linear-gradient(135deg, ${env.bgStart}, ${env.bgMid}, ${env.bgEnd})`,
                }}
              >
                <div className="flex items-center justify-between mb-3">
                  <span
                    className="w-5 h-5 rounded-full shadow"
                    style={{ backgroundColor: env.targetColor }}
                  />
                  {selected ? (
                    <Check className="w-4 h-4 text-[#a3e635]" />
                  ) : !unlocked ? (
                    <Lock className="w-3.5 h-3.5 text-white/60" />
                  ) : null}
                </div>
                <div className="font-display font-bold text-xs text-white">{env.name}</div>
                <div className="text-[10px] text-white/60 font-mono-num mt-0.5">
                  {unlocked ? 'Unlocked' : `Reach LVL ${env.unlockLevel}`}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Optional Premium Themes */}
      <div>
        <div className="flex items-center justify-between mb-2.5">
          <div className="text-[11px] uppercase tracking-wider font-bold text-white/50">
            Optional Premium Themes
          </div>
          <span className="text-[10px] text-white/45">Demo preview enabled</span>
        </div>
        <div className="grid grid-cols-1 gap-2.5">
          {PREMIUM_THEMES.map((theme) => {
            const owned = profile.premiumThemesUnlocked.includes(theme.id)
            const selected = profile.selectedThemeId === theme.id
            return (
              <div
                key={theme.id}
                className="flex items-center justify-between p-3.5 rounded-2xl border border-white/12"
                style={{
                  background: `linear-gradient(120deg, ${theme.bgStart}, ${theme.bgMid})`,
                }}
              >
                <div className="flex items-center gap-3">
                  <span
                    className="w-8 h-8 rounded-full shadow-lg shrink-0"
                    style={{
                      background: `radial-gradient(circle, ${theme.perfectColor}, ${theme.targetColor})`,
                    }}
                  />
                  <div>
                    <div className="font-display font-bold text-sm text-white">{theme.name}</div>
                    <div className="text-[11px] text-white/60">
                      Cosmetic only · Zero gameplay advantage
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    owned ? onSelectTheme(theme.id) : onTogglePremiumPreview(theme.id)
                  }
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                    selected
                      ? 'bg-[#a3e635] text-[#08111f]'
                      : owned
                        ? 'bg-white/20 text-white hover:bg-white/30'
                        : 'bg-white text-[#0b1026] hover:brightness-110'
                  }`}
                >
                  {selected ? 'Active' : owned ? 'Equip' : `Preview (${theme.priceLabel})`}
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Ad-Free Pass */}
      <div className="p-4 rounded-2xl bg-white/[0.06] border border-white/12 flex items-center justify-between gap-3">
        <div>
          <div className="font-display font-bold text-sm text-white">Ad-Free Supporter Pass</div>
          <div className="text-xs text-white/60 mt-0.5">
            Instant Second Chance in Classic + zero optional ads.
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleAdFreePreview}
          className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition cursor-pointer ${
            profile.settings.adFreeUnlocked
              ? 'bg-[#a3e635]/20 text-[#d9f99d] border border-[#a3e635]/40'
              : 'bg-[#38bdf8] text-[#08111f] hover:brightness-110'
          }`}
        >
          {profile.settings.adFreeUnlocked
            ? 'Active (Demo)'
            : `${MONETIZATION_CONFIG.adFreePriceLabel}`}
        </button>
      </div>
    </div>
  )
}

function AchievementsBody({ profile }: { profile: PlayerProfile }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {ACHIEVEMENTS.map((def) => {
        const unlocked = profile.achievements.includes(def.id)
        const Icon = ICON_MAP[def.icon as keyof typeof ICON_MAP] ?? Award
        return (
          <div
            key={def.id}
            className={`p-3.5 rounded-2xl border flex items-start gap-3 ${
              unlocked
                ? 'bg-white/10 border-white/20'
                : 'bg-white/[0.04] border-white/10 opacity-55'
            }`}
          >
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: unlocked ? `${def.accent}24` : 'rgba(255,255,255,0.08)',
                color: unlocked ? def.accent : 'rgba(255,255,255,0.45)',
              }}
            >
              <Icon className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-bold text-xs text-white flex items-center gap-1.5">
                <span className="truncate">{def.title}</span>
                {unlocked && <Check className="w-3.5 h-3.5 text-[#a3e635] shrink-0" />}
              </div>
              <div className="text-[11px] text-white/60 leading-snug mt-0.5">{def.description}</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function SettingsBody({
  profile,
  onUpdateNickname,
  onUpdateSettings,
  onResetData,
}: {
  profile: PlayerProfile
  onUpdateNickname: (nickname: string) => void
  onUpdateSettings: (partial: Partial<PlayerSettings>) => void
  onResetData: () => void
}) {
  const [nameInput, setNameInput] = useState(profile.nickname)
  const [savedFlag, setSavedFlag] = useState(false)
  const analytics = getAnalyticsSummary()

  const saveName = (e: React.FormEvent) => {
    e.preventDefault()
    onUpdateNickname(nameInput)
    setSavedFlag(true)
    setTimeout(() => setSavedFlag(false), 1400)
  }

  return (
    <div className="space-y-5">
      {/* Nickname */}
      <form onSubmit={saveName} className="space-y-2">
        <label htmlFor="nickname-input" className="text-xs font-semibold text-white/75 block">
          Player Nickname (shown on scorecards &amp; rankings)
        </label>
        <div className="flex gap-2">
          <input
            id="nickname-input"
            type="text"
            maxLength={18}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder-white/40 focus:outline-none focus:border-[#a3e635]"
            placeholder="Your nickname"
          />
          <button
            type="submit"
            className="px-4 py-2.5 rounded-xl bg-[#a3e635] text-[#08111f] text-xs font-bold hover:brightness-110 transition cursor-pointer shrink-0"
          >
            {savedFlag ? 'Saved' : 'Save'}
          </button>
        </div>
      </form>

      {/* Toggles */}
      <div className="space-y-2">
        <ToggleRow
          label="Sound Effects"
          description="Synthesized combo pings and chimes"
          checked={profile.settings.soundEnabled}
          onChange={(v) => onUpdateSettings({ soundEnabled: v })}
        />
        <ToggleRow
          label="Mobile Vibration"
          description="Tactile haptic pulses on hit and miss"
          checked={profile.settings.vibrationEnabled}
          onChange={(v) => onUpdateSettings({ vibrationEnabled: v })}
        />
        <ToggleRow
          label="Reduced Motion"
          description="Disables camera shake, confetti, and heavy particles"
          checked={profile.settings.reducedMotion}
          onChange={(v) => onUpdateSettings({ reducedMotion: v })}
        />
        <ToggleRow
          label="Show Daily Streak"
          description="Optional gentle streak badge on the menu"
          checked={profile.settings.showStreak}
          onChange={(v) => onUpdateSettings({ showStreak: v })}
        />
      </div>

      {/* Local stats snapshot */}
      <div className="p-4 rounded-2xl bg-white/[0.05] border border-white/10">
        <div className="text-[11px] uppercase tracking-wider font-bold text-white/45 mb-2.5">
          Your Local Activity (Stored Only On Device)
        </div>
        <div className="grid grid-cols-3 gap-2 text-center font-mono-num">
          <div>
            <div className="text-base font-bold text-white">{profile.totalPlays}</div>
            <div className="text-[10px] text-white/50">Runs</div>
          </div>
          <div>
            <div className="text-base font-bold text-[#a3e635]">{analytics.replayRatePct}%</div>
            <div className="text-[10px] text-white/50">Replay Rate</div>
          </div>
          <div>
            <div className="text-base font-bold text-[#38bdf8]">{analytics.avgRunSec}s</div>
            <div className="text-[10px] text-white/50">Avg Run</div>
          </div>
        </div>
      </div>

      {/* Reset data */}
      <button
        type="button"
        onClick={onResetData}
        className="w-full py-2.5 px-4 rounded-xl bg-[#fb7185]/14 hover:bg-[#fb7185]/24 border border-[#fb7185]/30 text-[#fecdd3] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
      >
        <Trash2 className="w-3.5 h-3.5" /> Reset All Local Progress
      </button>
    </div>
  )
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.09] border border-white/10 text-left transition cursor-pointer"
    >
      <div>
        <div className="text-sm font-semibold text-white">{label}</div>
        <div className="text-[11px] text-white/55">{description}</div>
      </div>
      <span
        className={`w-11 h-6 rounded-full p-0.5 transition shrink-0 ${
          checked ? 'bg-[#a3e635]' : 'bg-white/20'
        }`}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  )
}

function HowToPlayBody() {
  return (
    <div className="space-y-4 text-sm text-white/80">
      <div className="flex gap-3.5 items-start">
        <div className="w-8 h-8 rounded-full bg-[#38bdf8]/20 text-[#38bdf8] font-mono-num font-bold flex items-center justify-center shrink-0">
          1
        </div>
        <div>
          <div className="font-display font-bold text-white">Watch the glowing orb</div>
          <p className="text-xs text-white/60 mt-0.5">
            The indicator sweeps around the ring. Wait until it enters the neon target zone.
          </p>
        </div>
      </div>
      <div className="flex gap-3.5 items-start">
        <div className="w-8 h-8 rounded-full bg-[#a3e635]/20 text-[#a3e635] font-mono-num font-bold flex items-center justify-center shrink-0">
          2
        </div>
        <div>
          <div className="font-display font-bold text-white">Tap anywhere — or press Space</div>
          <p className="text-xs text-white/60 mt-0.5">
            Hit the white core sliver for a <strong className="text-[#fde047]">PERFECT</strong> bonus
            and build your combo multiplier up to 8x.
          </p>
        </div>
      </div>
      <div className="flex gap-3.5 items-start">
        <div className="w-8 h-8 rounded-full bg-[#fb7185]/20 text-[#fb7185] font-mono-num font-bold flex items-center justify-center shrink-0">
          3
        </div>
        <div>
          <div className="font-display font-bold text-white">One mistake ends the run</div>
          <p className="text-xs text-white/60 mt-0.5">
            Every hit speeds up the orb, shrinks the arc, and introduces deceptive motion patterns.
            In Speed Rush, a miss costs 2 seconds and resets your combo instead.
          </p>
        </div>
      </div>
      <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 text-xs text-white/65">
        <strong className="text-white">Controls:</strong> Touch anywhere on mobile · Left-click
        on desktop · <code className="text-[#a3e635]">Space</code> or{' '}
        <code className="text-[#a3e635]">Enter</code> to play &amp; restart ·{' '}
        <code className="text-[#38bdf8]">Esc</code> to close dialogs.
      </div>
    </div>
  )
}

function PrivacyBody() {
  return (
    <div className="space-y-3 text-xs text-white/70 leading-relaxed">
      <p>
        <strong className="text-white">ONE TAP: Beat the Impossible</strong> is built privacy-first.
        No account registration, email address, phone number, or tracking cookies are required to
        play.
      </p>
      <p>
        <strong className="text-white">Local Storage:</strong> Your guest nickname, high scores,
        unlocked themes, achievements, daily streak, and accessibility settings are stored locally
        on your device. You can erase everything at any time from Settings.
      </p>
      <p>
        <strong className="text-white">Optional Cloud Leaderboards:</strong> When the game host
        connects Supabase, completed runs send an anonymous player UUID, your chosen nickname, and
        tap timing telemetry solely for server-side anti-cheat validation, global/weekly rankings,
        and shareable challenge links.
      </p>
      <p>
        <strong className="text-white">Privacy-Conscious Analytics:</strong> Gameplay events (starts,
        completions, replay rate, shares, challenge clicks) are aggregated without personal
        identifiers or third-party ad cookies.
      </p>
      <p>
        <strong className="text-white">Optional Advertising:</strong> Active gameplay is never
        interrupted by ads. If the publisher configures an optional rewarded ad provider, video ads
        only load when you explicitly choose a Second Chance option.
      </p>
      <p className="text-white/45 pt-2">Last updated: December 2026</p>
    </div>
  )
}
