let vibrationEnabled = true

export function setVibrationEnabled(enabled: boolean) {
  vibrationEnabled = enabled
}

export function triggerHaptic(pattern: 'hit' | 'perfect' | 'miss' | 'best' | 'tap') {
  if (!vibrationEnabled) return
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
  try {
    switch (pattern) {
      case 'tap':
        navigator.vibrate(8)
        break
      case 'hit':
        navigator.vibrate(14)
        break
      case 'perfect':
        navigator.vibrate([12, 18, 20])
        break
      case 'miss':
        navigator.vibrate([45, 35, 70])
        break
      case 'best':
        navigator.vibrate([20, 30, 20, 30, 50])
        break
    }
  } catch {
    // Ignore restricted vibration calls
  }
}
