# ONE TAP: Beat the Impossible

A fast-paced, single-tap reflex and precision browser mini-game built with **React**, **TypeScript**, **Tailwind CSS v4**, **HTML5 Canvas**, **Web Audio API**, **PWA support**, and **Supabase** (with strict RLS and server-side anti-cheat validation).

Works out of the box in frictionless guest mode (zero signup, zero fabricated leaderboard data) and scales seamlessly to global/weekly rankings, short challenge links, and verified percentile stats once Supabase credentials are configured.

---

## Features

- **5 Distinct Game Modes**
  - **Classic:** Survive as many levels as possible. Speed climbs, target arcs shrink, and 7 movement patterns unlock as you progress.
  - **Speed Rush:** 30-second countdown blitz. Misses reset combo and cost 2 seconds instead of ending the run.
  - **Impossible Mode:** Narrow targets, high speed, and deceptive motion patterns from level 1.
  - **Daily Challenge:** Deterministic UTC-seeded challenge (`Mulberry32`) so every player worldwide gets the exact same sequence each day.
  - **Friend Challenge:** Head-to-head challenge link codec (`?c=...` zero-backend inline fallback + `?challenge=...` Supabase short links).
- **Visual & Audio Polish**
  - 6 unlockable dynamic gradient environments (*Electric Pulse*, *Violet Surge*, *Solar Overdrive*, *Acid Hyper*, *Ultraviolet Storm*, *Prismatic Apex*) + 3 optional cosmetic premium themes.
  - Tapered motion trail, shockwaves, radial hit particles, confetti for personal records, exact angular miss offset telemetry (*"SO CLOSE! 1.4° early"*), harmonic synthesized Web Audio chimes, and mobile haptic vibration.
- **Viral Sharing Built In**
  - 1080×1350 downloadable PNG scorecards generated directly on HTML5 Canvas.
  - One-tap WhatsApp sharing, native mobile `navigator.share` with PNG attachment, clipboard link copying, and Friend Challenge URLs.
- **Skill Progression**
  - Automatic guest persistence (`localStorage`), editable unique player nickname, 10 skill-based achievement badges, and optional daily UTC streak tracker.
- **Zero Fake Data**
  - Global/Weekly rankings and percentile badges only appear when backed by genuine Supabase records (minimum sample size >= 5 for percentiles).

---

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

Build and lint:

```bash
npm run lint
npm run build
npm run preview
```

---

## External Integrations & Configuration

Copy `.env.example` to `.env` and fill in only what you need:

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-public-anon-key
VITE_PUBLIC_SITE_URL=https://your-domain.com
VITE_ANALYTICS_ENABLED=true

# Optional (leave blank for completely ad-free & unsponsored build)
VITE_ADSENSE_CLIENT_ID=
VITE_SPONSOR_NAME=
VITE_SPONSOR_TAGLINE=
VITE_SPONSOR_URL=
```

### 1. Supabase Setup (Global Leaderboards & Short Challenge Links)

1. Create a Supabase project at [supabase.com](https://supabase.com).
2. Open the **SQL Editor** and run `supabase/schema.sql`. This creates:
   - `players`, `scores`, `challenges`, `daily_challenges`, `player_achievements`, `analytics_events`
   - `leaderboard_global` and `leaderboard_weekly` views (excluding continues)
   - Strict **Row Level Security (RLS)** blocking direct client writes to `scores` and `challenges`.
3. Deploy the server-side anti-cheat Edge Function:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase functions deploy submit-score
   ```
   `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically by Supabase into the Edge Function runtime.
4. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to your hosting environment.

### 2. Server-Side Anti-Cheat Validation (`submit-score`)

Every completed run includes a client-generated session `nonce`, deterministic `seed`, compact `events[]` timing log, and a SHA-256 integrity envelope. The Edge Function validates:
- Integrity hash match
- Monotonic tap timestamps & minimum human tap interval (`>= 60ms`)
- Total run duration vs. hit count (`>= 95ms` per hit)
- Speed Rush max duration cap (`<= 35s`)
- Theoretical max score ceiling (`hits × 300 × 8x`)
- Angular hit geometry tolerance check on every recorded hit
- Unique `nonce` database constraint blocking replay attacks
- Genuine percentile calculation returned only when `sampleSize >= 5`

### 3. Optional Monetization Hooks (`src/config/monetization.ts`)

Active gameplay is never interrupted by ads. Ready-to-wire plug-in points:
- **Rewarded Second Chance** (Classic only, disabled on Daily/Impossible/Friend runs): connects to Google AdSense H5 Games Ads (`window.adBreak`) when configured.
- **Sponsored Daily Challenge:** automatically displays a clean attribution pill when `VITE_SPONSOR_NAME` is configured.
- **Cosmetic Premium Themes & Ad-Free Pass:** local preview mode enabled in the Themes & Perks sheet; wire your Stripe/Paddle/Play Billing checkout callback inside `App.tsx` to persist real entitlements.

### 4. Privacy-Conscious Analytics (`src/lib/analytics.ts`)

Tracks locally (and optionally forwards to Supabase `analytics_events` with zero cookies and no PII):
- `game_start`, `game_complete`, `replay`, `share`, `challenge_click`, `referral_conversion`, `mode_select`, `theme_select`, `scorecard_download`, `privacy_open`
- Session duration, replay rate, active UTC days (retention), and returning player status.

---

## Deploying to Production (Vercel)

This repository includes a pre-configured `vercel.json` (Vite build settings, SPA rewrite rules, security headers, and PWA service worker cache control).

### Option A: Deploy via GitHub + Vercel Dashboard (Recommended)
1. Push this project to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Vercel auto-detects Vite and reads `vercel.json` (`npm run build` → `dist`).
4. Add any optional environment variables from `.env.example` under **Project Settings → Environment Variables**.
5. Click **Deploy**.

### Option B: Deploy directly with the Vercel CLI
```bash
npm i -g vercel
vercel login
vercel --prod
```

After your live URL is assigned, optionally set `VITE_PUBLIC_SITE_URL=https://your-app.vercel.app` and update `og:image` in `index.html` to `https://your-app.vercel.app/og-image.jpg` so WhatsApp, X, and LinkedIn display the full banner preview.

## Project Structure

```
src/
├── config/         # Environments, modes, achievements, monetization config
├── game/           # Canvas2D engine, Web Audio synth, haptics, PNG scorecard
├── lib/            # Deterministic PRNG, storage, sharing codec, analytics, Supabase
├── components/     # HUD, ModeSelector, GameOverOverlay, Modals, BelowFold, ErrorBoundary
└── App.tsx         # Main game orchestrator
supabase/
├── schema.sql
└── functions/submit-score/index.ts
```

## License

Built for launch-ready deployment. Customize freely for your brand.
