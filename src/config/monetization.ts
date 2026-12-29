/**
 * Optional monetization & sponsorship configuration.
 * Active gameplay is always 100% ad-free and uninterrupted.
 */

export interface SponsoredChallengeConfig {
  enabled: boolean
  brandName: string
  tagline: string
  url: string
  accentHex: string
}

export interface RewardedAdResult {
  rewarded: boolean
  reason?: string
}

export const MONETIZATION_CONFIG = {
  adsenseClientId: import.meta.env.VITE_ADSENSE_CLIENT_ID?.trim() || '',
  adFreePriceLabel: '$2.99',
  rewardedContinueEnabled: true,
  /**
   * Sponsored daily challenge banner — only displayed when configured via env vars.
   * No fake sponsors are shown by default.
   */
  sponsor: {
    enabled: Boolean(import.meta.env.VITE_SPONSOR_NAME?.trim()),
    brandName: import.meta.env.VITE_SPONSOR_NAME?.trim() || '',
    tagline: import.meta.env.VITE_SPONSOR_TAGLINE?.trim() || '',
    url: import.meta.env.VITE_SPONSOR_URL?.trim() || '',
    accentHex: '#a3e635',
  } satisfies SponsoredChallengeConfig,
}

/**
 * Clean plug-in interface for a rewarded video ad provider
 * (e.g., Google AdMob/AdSense H5 Games Ads, CrazyGames SDK, Poki SDK).
 * When no real ad network is connected, returns a graceful unavailable notice
 * instead of pretending to show fake ads.
 */
export async function requestRewardedContinue(adFreeUnlocked: boolean): Promise<RewardedAdResult> {
  if (adFreeUnlocked) {
    return { rewarded: true, reason: 'ad_free_perk' }
  }

  // Hook point for live H5 Games Ads SDK (adBreak)
  const w = window as unknown as {
    adBreak?: (opts: {
      type: string
      name: string
      adViewed?: () => void
      adDismissed?: () => void
      adBreakDone?: (info: { breakStatus: string }) => void
    }) => void
  }

  if (typeof w.adBreak === 'function') {
    return new Promise((resolve) => {
      let settled = false
      w.adBreak!({
        type: 'reward',
        name: 'second_chance',
        adViewed: () => {
          settled = true
          resolve({ rewarded: true })
        },
        adDismissed: () => {
          if (!settled) {
            settled = true
            resolve({ rewarded: false, reason: 'dismissed' })
          }
        },
        adBreakDone: () => {
          if (!settled) {
            settled = true
            resolve({ rewarded: false, reason: 'unavailable' })
          }
        },
      })
    })
  }

  return { rewarded: false, reason: 'ad_provider_not_configured' }
}
