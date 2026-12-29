import { ChevronDown, Play, Swords } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BelowFoldSections } from './components/BelowFoldSections'
import { GameOverOverlay } from './components/GameOverOverlay'
import { HudBar } from './components/HudBar'
import { Modals, type ModalId } from './components/Modals'
import { ModeSelector } from './components/ModeSelector'
import { ToastStack, type ToastItem } from './components/Toast'
import { getEnvironmentForLevel } from './config/environments'
import { MODE_MAP } from './config/modes'
import { MONETIZATION_CONFIG, requestRewardedContinue } from './config/monetization'
import { soundEngine } from './game/audio'
import { OneTapEngine, type HudSnapshot } from './game/engine'
import { setVibrationEnabled } from './game/haptics'
import {
  initSessionAnalytics,
  registerRemoteAnalyticsSender,
  trackEvent,
} from './lib/analytics'
import { getDailySeed, getUtcDateKey } from './lib/prng'
import {
  buildWhatsAppUrl,
  copyText,
  downloadScorecard,
  encodeChallengeLink,
  parseChallengeFromUrl,
  shareScoreNative,
} from './lib/share'
import {
  applyRunToProfile,
  getBestForMode,
  loadProfile,
  resetAllData,
  saveProfile,
  updateNickname,
  updateSettings,
} from './lib/storage'
import {
  fetchChallengeById,
  isSupabaseConfigured,
  sendAnalyticsEventToSupabase,
  submitRunScore,
} from './lib/supabase'
import type {
  ChallengePayload,
  EnvironmentTheme,
  GameMode,
  GamePhase,
  PlayerProfile,
  PlayerSettings,
  RunSummary,
} from './types/game'

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<OneTapEngine | null>(null)
  const lastRunRef = useRef<RunSummary | null>(null)
  const toastSeq = useRef(0)

  const [initialUrlChallenge] = useState(() => parseChallengeFromUrl())
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile())
  const [phase, setPhase] = useState<GamePhase>('menu')
  const [selectedMode, setSelectedMode] = useState<GameMode>(
    () => (initialUrlChallenge.inlinePayload ? 'friend' : 'classic')
  )
  const [activeModal, setActiveModal] = useState<ModalId>(null)
  const [lastRun, setLastRun] = useState<RunSummary | null>(null)
  const [shortChallengeId, setShortChallengeId] = useState<string | undefined>(undefined)
  const [incomingChallenge, setIncomingChallenge] = useState<ChallengePayload | null>(
    () => initialUrlChallenge.inlinePayload
  )
  const [isContinuing, setIsContinuing] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [envName, setEnvName] = useState<string>(getEnvironmentForLevel(1).name)
  const [hud, setHud] = useState<HudSnapshot>({
    mode: 'classic',
    score: 0,
    level: 1,
    combo: 0,
    multiplier: 1,
    timeRemainingSec: null,
    pattern: 'linear',
    environmentId: 'electric_pulse',
    environmentName: 'Electric Pulse',
  })

  const profileRef = useRef(profile)
  const selectedModeRef = useRef(selectedMode)
  const phaseRef = useRef(phase)
  const incomingChallengeRef = useRef(incomingChallenge)
  const activeModalRef = useRef(activeModal)

  useEffect(() => {
    profileRef.current = profile
    selectedModeRef.current = selectedMode
    phaseRef.current = phase
    incomingChallengeRef.current = incomingChallenge
    activeModalRef.current = activeModal
  }, [profile, selectedMode, phase, incomingChallenge, activeModal])

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    const id = ++toastSeq.current
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 2600)
  }, [])

  // Sync audio & haptics settings
  useEffect(() => {
    soundEngine.setEnabled(profile.settings.soundEnabled)
    setVibrationEnabled(profile.settings.vibrationEnabled)
  }, [profile.settings.soundEnabled, profile.settings.vibrationEnabled])

  // Init privacy-conscious analytics & optional Supabase forwarder
  useEffect(() => {
    initSessionAnalytics()
    if (isSupabaseConfigured) {
      registerRemoteAnalyticsSender((event) => {
        void sendAnalyticsEventToSupabase(profileRef.current.playerId, event)
      })
    }
  }, [])

  // Handle incoming Friend Challenge toast or async Supabase short link fetch
  useEffect(() => {
    if (initialUrlChallenge.inlinePayload) {
      trackEvent('challenge_click', { source: 'inline' })
      pushToast(`${initialUrlChallenge.inlinePayload.challengerName} challenged you!`, 'accent')
      return
    }
    if (initialUrlChallenge.shortId) {
      trackEvent('challenge_click', { source: 'supabase' })
      fetchChallengeById(initialUrlChallenge.shortId).then((fetched) => {
        if (fetched) {
          setIncomingChallenge(fetched)
          setSelectedMode('friend')
          pushToast(`${fetched.challengerName} challenged you!`, 'accent')
        }
      })
    }
  }, [initialUrlChallenge, pushToast])

  // Mount Canvas2D engine once
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new OneTapEngine(canvas, {
      onPhaseChange: (nextPhase) => setPhase(nextPhase),
      onHudUpdate: (nextHud) => setHud(nextHud),
      onEnvironmentChange: (theme: EnvironmentTheme, unlockedNew: boolean) => {
        setEnvName(theme.name)
        if (unlockedNew) {
          pushToast(`${theme.name} unlocked!`, 'accent')
        }
      },
      onRunComplete: (summary: RunSummary) => {
        lastRunRef.current = summary
        setLastRun(summary)
        setShortChallengeId(undefined)

        const { profile: updated, newlyUnlockedAchievements, newlyUnlockedThemes } =
          applyRunToProfile(profileRef.current, summary)
        setProfile(updated)

        if (newlyUnlockedAchievements.length > 0) {
          pushToast(`Badge: ${newlyUnlockedAchievements[0]}`, 'accent')
        } else if (newlyUnlockedThemes.length > 0) {
          pushToast(`Theme unlocked: ${newlyUnlockedThemes[0]}`, 'accent')
        }

        trackEvent('game_complete', {
          mode: summary.mode,
          score: summary.score,
          level: summary.level,
          durationMs: summary.durationMs,
          isNewBest: summary.isNewBest,
        })

        if (summary.mode === 'friend' && summary.challengeBeat) {
          trackEvent('referral_conversion', { beat: true })
        }

        // Background server-side anti-cheat submission & genuine percentile lookup
        if (isSupabaseConfigured && summary.score > 0) {
          submitRunScore(summary, updated.playerId, updated.nickname).then((res) => {
            if (res.accepted) {
              if (res.challengeId) setShortChallengeId(res.challengeId)
              if (typeof res.percentile === 'number') {
                setLastRun((prev) =>
                  prev && prev.id === summary.id
                    ? {
                        ...prev,
                        percentile: res.percentile,
                        percentileSampleSize: res.sampleSize ?? null,
                      }
                    : prev
                )
              }
            }
          })
        }
      },
    })

    engine.setPreferences(
      profileRef.current.selectedThemeId,
      profileRef.current.settings.reducedMotion
    )
    engine.startLoop()
    engineRef.current = engine

    const handleResize = () => engine.resize()
    window.addEventListener('resize', handleResize)
    window.addEventListener('orientationchange', handleResize)

    return () => {
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('orientationchange', handleResize)
      engine.destroy()
      engineRef.current = null
    }
  }, [pushToast])

  // Sync theme/reduced-motion changes to engine
  useEffect(() => {
    engineRef.current?.setPreferences(profile.selectedThemeId, profile.settings.reducedMotion)
  }, [profile.selectedThemeId, profile.settings.reducedMotion])

  // Sync mode changes while on menu
  useEffect(() => {
    if (phase === 'menu') {
      engineRef.current?.setMode(
        selectedMode,
        getBestForMode(profile, selectedMode),
        incomingChallenge
      )
    }
  }, [selectedMode, phase, profile, incomingChallenge])

  const startGame = useCallback(
    (modeOverride?: GameMode, isReplay = false) => {
      const targetMode = modeOverride ?? selectedModeRef.current
      if (targetMode !== selectedModeRef.current) setSelectedMode(targetMode)
      setActiveModal(null)
      setLastRun(null)

      // Scroll back to arena cleanly if user tapped a card below the fold
      if (window.scrollY > 24) {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }

      const best = getBestForMode(profileRef.current, targetMode)
      const challengeForRun =
        targetMode === 'friend'
          ? incomingChallengeRef.current ?? {
              seed: getDailySeed(`friend-practice-${getUtcDateKey()}`),
              mode: 'friend' as GameMode,
              challengerName: 'Target Ghost',
              targetScore: Math.max(500, best || 500),
              targetLevel: 5,
              createdAt: Date.now(),
            }
          : null

      engineRef.current?.startRun(targetMode, best, challengeForRun)
      trackEvent(isReplay ? 'replay' : 'game_start', { mode: targetMode })
    },
    []
  )

  // Keyboard support: Space / Enter to tap or start/restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeModalRef.current) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return

      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault()
        if (phaseRef.current === 'playing') {
          engineRef.current?.handleTap()
        } else if (phaseRef.current === 'menu') {
          startGame(undefined, false)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [startGame])

  const handleArenaPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (activeModalRef.current) return
    if (phaseRef.current !== 'playing') return
    // Ignore pointer clicks on top HUD controls
    if ((e.target as HTMLElement).closest('button, a, header, [role="dialog"]')) return
    e.preventDefault()
    engineRef.current?.handleTap()
  }, [])

  const challengeUrl = useMemo(() => {
    if (!lastRun) return typeof window !== 'undefined' ? window.location.origin : ''
    return encodeChallengeLink(
      {
        seed: lastRun.seed,
        mode: lastRun.mode,
        challengerName: profile.nickname,
        targetScore: lastRun.score,
        targetLevel: lastRun.level,
        createdAt: lastRun.createdAt,
      },
      shortChallengeId
    )
  }, [lastRun, profile.nickname, shortChallengeId])

  const handleShareWhatsApp = () => {
    if (!lastRun) return
    trackEvent('share', { channel: 'whatsapp', mode: lastRun.mode })
    const url = buildWhatsAppUrl(lastRun, profile.nickname, challengeUrl)
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const handleShareNative = async () => {
    if (!lastRun) return
    trackEvent('share', { channel: 'native', mode: lastRun.mode })
    const outcome = await shareScoreNative(lastRun, profile.nickname, challengeUrl)
    if (outcome === 'copied') pushToast('Share message copied to clipboard', 'success')
  }

  const handleCopyLink = async (): Promise<boolean> => {
    if (!lastRun) return false
    trackEvent('share', { channel: 'copy_link', mode: lastRun.mode })
    const ok = await copyText(challengeUrl)
    if (ok) pushToast('Challenge link copied!', 'success')
    return ok
  }

  const handleDownloadCard = async () => {
    if (!lastRun) return
    trackEvent('scorecard_download', { mode: lastRun.mode })
    try {
      await downloadScorecard(lastRun, profile.nickname)
      pushToast('Scorecard saved as PNG!', 'success')
    } catch {
      pushToast('Could not generate scorecard', 'info')
    }
  }

  const handleContinue = async () => {
    if (!lastRun) return
    setIsContinuing(true)
    const res = await requestRewardedContinue(profile.settings.adFreeUnlocked)
    setIsContinuing(false)
    if (res.rewarded) {
      setLastRun(null)
      engineRef.current?.continueRun()
      pushToast('Second Chance activated!', 'accent')
    } else if (res.reason === 'ad_provider_not_configured') {
      pushToast('No ad provider configured yet — try Ad-Free Demo in Themes!', 'info')
    }
  }

  const handleSelectMode = (mode: GameMode) => {
    setSelectedMode(mode)
    trackEvent('mode_select', { mode })
  }

  const handleUpdateSettings = (partial: Partial<PlayerSettings>) => {
    setProfile((prev) => updateSettings(prev, partial))
  }

  const handleSelectTheme = (themeId: string) => {
    const updated = { ...profile, selectedThemeId: themeId }
    setProfile(updated)
    saveProfile(updated)
    trackEvent('theme_select', { themeId })
    pushToast('Theme applied', 'success')
  }

  const handleTogglePremiumPreview = (themeId: string) => {
    const updated: PlayerProfile = {
      ...profile,
      premiumThemesUnlocked: Array.from(new Set([...profile.premiumThemesUnlocked, themeId])),
      selectedThemeId: themeId,
    }
    setProfile(updated)
    saveProfile(updated)
    pushToast('Premium theme unlocked for preview!', 'accent')
  }

  const handleToggleAdFreePreview = () => {
    const nextVal = !profile.settings.adFreeUnlocked
    setProfile((prev) => updateSettings(prev, { adFreeUnlocked: nextVal }))
    pushToast(nextVal ? 'Ad-Free Demo active' : 'Ad-Free Demo disabled', 'info')
  }

  const currentBest = getBestForMode(profile, selectedMode)
  const modeCfg = MODE_MAP[selectedMode]

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#080d22] text-white">
      <ToastStack items={toasts} />

      <HudBar
        phase={phase}
        mode={selectedMode}
        bestScore={currentBest}
        streakCount={profile.streak.current}
        showStreak={profile.settings.showStreak}
        soundEnabled={profile.settings.soundEnabled}
        environmentName={envName}
        challengerName={hud.challengerName}
        challengeTarget={hud.challengeTarget}
        onToggleSound={() =>
          handleUpdateSettings({ soundEnabled: !profile.settings.soundEnabled })
        }
        onOpenLeaderboard={() => setActiveModal('leaderboard')}
        onOpenThemes={() => setActiveModal('themes')}
        onOpenSettings={() => setActiveModal('settings')}
        onExitRun={() => {
          setLastRun(null)
          engineRef.current?.returnToMenu()
        }}
      />

      {/* Full-bleed 100svh Playable Arena */}
      <main
        className="relative w-full h-[100svh] min-h-[580px] overflow-hidden tap-arena shrink-0"
        onPointerDown={handleArenaPointerDown}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block"
          aria-label="ONE TAP game arena"
        />

        {/* Menu Overlay (floats cleanly around the live spinning orbital ring) */}
        {phase === 'menu' && (
          <div className="relative z-10 h-full w-full flex flex-col justify-between items-center px-4 pt-20 pb-6 sm:pb-8 pointer-events-none">
            {/* Top title */}
            <div className="text-center pointer-events-auto">
              <h1 className="font-display font-bold text-4xl sm:text-5xl tracking-[-0.04em] text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.45)]">
                ONE TAP
              </h1>
              <p className="text-xs sm:text-sm font-medium text-white/70 tracking-wide mt-1">
                Beat the Impossible
              </p>

              {/* Optional configured sponsor line (zero fake sponsors) */}
              {MONETIZATION_CONFIG.sponsor.enabled && selectedMode === 'daily' && (
                <a
                  href={MONETIZATION_CONFIG.sponsor.url || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full surface-pill text-[11px] text-[#d9f99d]"
                >
                  <span>Daily Challenge presented by</span>
                  <strong className="text-white">{MONETIZATION_CONFIG.sponsor.brandName}</strong>
                </a>
              )}
            </div>

            {/* Incoming Friend Challenge Banner */}
            {incomingChallenge && (
              <div className="pointer-events-auto surface-glass px-4 py-2 rounded-full flex items-center gap-2 text-xs text-[#e9d5ff] animate-pop-in">
                <Swords className="w-3.5 h-3.5 text-[#c084fc]" />
                <span>
                  Beat <strong className="text-white">{incomingChallenge.challengerName}</strong>:{' '}
                  <strong className="font-mono-num text-[#a3e635]">
                    {incomingChallenge.targetScore.toLocaleString()}
                  </strong>
                </span>
              </div>
            )}

            {/* Bottom Controls */}
            <div className="w-full max-w-md flex flex-col items-center gap-3 pointer-events-auto">
              <ModeSelector
                selectedMode={selectedMode}
                onSelect={handleSelectMode}
                hasActiveChallenge={Boolean(incomingChallenge)}
              />

              <p className="text-xs text-white/60 text-center min-h-[1rem]">
                {modeCfg.tagline}
                {currentBest > 0 && (
                  <span className="font-mono-num text-white/80">
                    {' '}
                    · Best {currentBest.toLocaleString()}
                  </span>
                )}
              </p>

              <button
                id="btn-play-now"
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  startGame(selectedMode, false)
                }}
                className="w-full max-w-[280px] py-4 px-8 rounded-full bg-[#a3e635] text-[#08111f] font-display font-bold text-lg tracking-tight flex items-center justify-center gap-2.5 shadow-[0_14px_40px_rgba(163,230,53,0.34)] hover:brightness-110 active:scale-[0.97] transition cursor-pointer"
              >
                <Play className="w-5 h-5 fill-current" />
                TAP TO PLAY
              </button>

              <button
                type="button"
                onClick={() => window.scrollTo({ top: window.innerHeight * 0.92, behavior: 'smooth' })}
                className="text-[11px] text-white/40 hover:text-white/75 flex items-center gap-1 pt-1 transition cursor-pointer"
                aria-label="Scroll to modes and details"
              >
                <span>Modes &amp; Rankings</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Active playing hint at very bottom (subtle, non-intrusive) */}
        {phase === 'playing' && (
          <div
            className="absolute bottom-6 left-1/2 -translate-x-1/2 text-[11px] font-mono-num tracking-widest uppercase text-white/35 pointer-events-none select-none"
            style={{ paddingBottom: 'var(--safe-bottom)' }}
          >
            Tap anywhere
          </div>
        )}
      </main>

      {/* Game Over Result Modal */}
      {phase === 'gameover' && lastRun && (
        <GameOverOverlay
          run={lastRun}
          nickname={profile.nickname}
          adFreeUnlocked={profile.settings.adFreeUnlocked}
          canOfferContinue={
            MODE_MAP[lastRun.mode].allowsContinue &&
            !lastRun.usedContinue &&
            MONETIZATION_CONFIG.rewardedContinueEnabled
          }
          isContinuing={isContinuing}
          challengeUrl={challengeUrl}
          onReplay={() => startGame(lastRun.mode, true)}
          onContinue={handleContinue}
          onMenu={() => {
            setLastRun(null)
            engineRef.current?.returnToMenu()
          }}
          onShareWhatsApp={handleShareWhatsApp}
          onShareNative={handleShareNative}
          onCopyLink={handleCopyLink}
          onDownloadCard={handleDownloadCard}
          onOpenLeaderboard={() => setActiveModal('leaderboard')}
        />
      )}

      {/* Below-the-fold Landing Showcase */}
      <BelowFoldSections
        onPlayMode={(m) => startGame(m, false)}
        onOpenLeaderboard={() => setActiveModal('leaderboard')}
        onOpenAchievements={() => setActiveModal('achievements')}
        onOpenPrivacy={() => {
          trackEvent('privacy_open')
          setActiveModal('privacy')
        }}
        onOpenHowToPlay={() => setActiveModal('howtoplay')}
      />

      {/* Modals */}
      <Modals
        activeModal={activeModal}
        profile={profile}
        initialMode={selectedMode}
        onClose={() => setActiveModal(null)}
        onSelectTheme={handleSelectTheme}
        onTogglePremiumPreview={handleTogglePremiumPreview}
        onToggleAdFreePreview={handleToggleAdFreePreview}
        onUpdateNickname={(name) => {
          setProfile((prev) => updateNickname(prev, name))
          pushToast('Nickname updated', 'success')
        }}
        onUpdateSettings={handleUpdateSettings}
        onResetData={() => {
          const fresh = resetAllData()
          setProfile(fresh)
          setActiveModal(null)
          pushToast('All local data reset', 'info')
        }}
        onOpenAchievements={() => setActiveModal('achievements')}
      />
    </div>
  )
}
