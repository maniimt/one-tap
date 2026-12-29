import { Calendar, Flame, Skull, Timer, Users } from 'lucide-react'
import { GAME_MODES } from '../config/modes'
import type { GameMode } from '../types/game'

interface ModeSelectorProps {
  selectedMode: GameMode
  onSelect: (mode: GameMode) => void
  hasActiveChallenge: boolean
}

const MODE_ICONS: Record<GameMode, typeof Flame> = {
  classic: Flame,
  speed_rush: Timer,
  impossible: Skull,
  daily: Calendar,
  friend: Users,
}

export function ModeSelector({ selectedMode, onSelect, hasActiveChallenge }: ModeSelectorProps) {
  return (
    <div
      className="flex items-center justify-start sm:justify-center gap-1.5 overflow-x-auto no-scrollbar max-w-full px-2 py-1"
      role="tablist"
      aria-label="Game modes"
    >
      {GAME_MODES.map((mode) => {
        const Icon = MODE_ICONS[mode.id]
        const active = selectedMode === mode.id
        const showDot = mode.id === 'friend' && hasActiveChallenge

        return (
          <button
            key={mode.id}
            id={`mode-btn-${mode.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={(e) => {
              e.stopPropagation()
              onSelect(mode.id)
            }}
            className={`relative shrink-0 flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs sm:text-[13px] font-semibold transition-all duration-150 cursor-pointer ${
              active
                ? 'bg-white text-[#0b1026] shadow-lg shadow-black/25 scale-[1.03]'
                : 'surface-pill text-white/80 hover:text-white hover:bg-white/12'
            }`}
          >
            <Icon
              className="w-3.5 h-3.5"
              style={{ color: active ? '#0b1026' : mode.accentColor }}
            />
            <span>{mode.shortLabel}</span>
            {showDot && (
              <span
                className="w-2 h-2 rounded-full bg-[#a3e635]"
                aria-label="Incoming friend challenge"
              />
            )}
          </button>
        )
      })}
    </div>
  )
}
