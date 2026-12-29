-- ============================================================================
-- ONE TAP: Beat the Impossible — Supabase PostgreSQL Schema
-- Includes strict RLS, anti-cheat nonce tracking, global/weekly leaderboards,
-- daily challenges, friend challenges, achievements, and privacy-safe analytics.
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Players table (anonymous guest UUIDs, zero PII required)
create table if not exists public.players (
  id uuid primary key,
  nickname text not null check (char_length(nickname) between 1 and 18),
  streak_current integer not null default 0 check (streak_current >= 0),
  streak_longest integer not null default 0 check (streak_longest >= 0),
  last_play_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Validated scores table (ONLY written via submit-score Edge Function / service_role)
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 18),
  mode text not null check (mode in ('classic', 'speed_rush', 'impossible', 'daily', 'friend')),
  score integer not null check (score >= 0 and score <= 500000),
  level integer not null check (level >= 1 and level <= 500),
  hits integer not null default 0 check (hits >= 0),
  perfects integer not null default 0 check (perfects >= 0 and perfects <= hits),
  max_combo integer not null default 0 check (max_combo >= 0 and max_combo <= hits),
  accuracy_pct integer not null default 0 check (accuracy_pct between 0 and 100),
  duration_ms integer not null check (duration_ms >= 250 and duration_ms <= 3600000),
  seed bigint not null,
  date_key date,
  nonce text not null unique, -- Prevents replay submission attacks
  integrity_hash text not null,
  used_continue boolean not null default false,
  validated boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_scores_mode_score on public.scores (mode, score desc);
create index if not exists idx_scores_mode_created on public.scores (mode, created_at desc);
create index if not exists idx_scores_daily on public.scores (date_key, score desc) where mode = 'daily';
create index if not exists idx_scores_player on public.scores (player_id, mode, score desc);

-- 3. Shareable Friend Challenges
create table if not exists public.challenges (
  id text primary key,
  creator_id uuid references public.players(id) on delete set null,
  challenger_name text not null check (char_length(challenger_name) between 1 and 18),
  mode text not null check (mode in ('classic', 'speed_rush', 'impossible', 'daily', 'friend')),
  seed bigint not null,
  target_score integer not null check (target_score >= 0),
  target_level integer not null check (target_level >= 1),
  clicks integer not null default 0,
  created_at timestamptz not null default now()
);

-- 4. Optional Sponsored / Curated Daily Challenges
create table if not exists public.daily_challenges (
  date_key date primary key,
  seed bigint not null,
  sponsor_name text,
  sponsor_tagline text,
  sponsor_url text,
  created_at timestamptz not null default now()
);

-- 5. Unlocked Player Achievements
create table if not exists public.player_achievements (
  player_id uuid not null references public.players(id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (player_id, achievement_id)
);

-- 6. Privacy-conscious anonymous analytics events
create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  player_id text not null,
  event_name text not null check (char_length(event_name) <= 40),
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_event_time on public.analytics_events (event_name, created_at desc);

-- ============================================================================
-- Leaderboard Views (best validated score per player per mode; excludes continues)
-- ============================================================================

create or replace view public.leaderboard_global as
select distinct on (s.mode, s.player_id)
  s.id,
  s.player_id,
  s.nickname,
  s.mode,
  s.score,
  s.level,
  s.max_combo,
  s.accuracy_pct,
  s.created_at
from public.scores s
where s.validated = true
  and s.used_continue = false
order by s.mode, s.player_id, s.score desc, s.created_at asc;

create or replace view public.leaderboard_weekly as
select distinct on (s.mode, s.player_id)
  s.id,
  s.player_id,
  s.nickname,
  s.mode,
  s.score,
  s.level,
  s.max_combo,
  s.accuracy_pct,
  s.created_at
from public.scores s
where s.validated = true
  and s.used_continue = false
  and s.created_at >= now() - interval '7 days'
order by s.mode, s.player_id, s.score desc, s.created_at asc;

-- ============================================================================
-- Row Level Security (RLS)
-- Prevents direct client tampering with leaderboard scores.
-- ============================================================================

alter table public.players enable row level security;
alter table public.scores enable row level security;
alter table public.challenges enable row level security;
alter table public.daily_challenges enable row level security;
alter table public.player_achievements enable row level security;
alter table public.analytics_events enable row level security;

-- Public read-only access to validated scores, challenges, and daily metadata
create policy "Read validated scores" on public.scores
  for select using (validated = true);

create policy "Read challenges" on public.challenges
  for select using (true);

create policy "Read daily challenges" on public.daily_challenges
  for select using (true);

-- Analytics allow anonymous insert only (no public read of raw event logs)
create policy "Insert anonymous analytics" on public.analytics_events
  for insert with check (char_length(event_name) <= 40);

-- Note: INSERT/UPDATE on players, scores, challenges, and player_achievements
-- are intentionally restricted to service_role inside the `submit-score` Edge Function.
