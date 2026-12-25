create table if not exists vp_users (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  email text not null,
  password_hash text not null,
  role text not null check (role in ('admin','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists vp_users_email_lower_uq on vp_users (lower(email));

create table if not exists vp_sessions (
  token_hash text primary key,
  user_id uuid not null references vp_users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists vp_sessions_user_idx on vp_sessions(user_id);

create table if not exists vp_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 160),
  description text not null default '',
  cloudflare_uid text not null unique,
  duration_seconds integer not null default 0 check (duration_seconds >= 0),
  status text not null default 'uploading' check (status in ('uploading','processing','ready','error')),
  created_at timestamptz not null default now(),
  uploaded_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists vp_video_access (
  user_id uuid not null references vp_users(id) on delete cascade,
  video_id uuid not null references vp_videos(id) on delete cascade,
  assigned_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create table if not exists vp_play_sessions (
  id uuid primary key,
  user_id uuid not null references vp_users(id) on delete cascade,
  video_id uuid not null references vp_videos(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_position real not null default 0,
  last_seen_at timestamptz not null default now(),
  was_playing boolean not null default false,
  is_seeking boolean not null default false,
  last_rate real not null default 1
);
create index if not exists vp_play_sessions_user_video_idx on vp_play_sessions(user_id, video_id);

create table if not exists vp_play_events (
  id bigserial primary key,
  session_id uuid not null references vp_play_sessions(id) on delete cascade,
  user_id uuid not null references vp_users(id) on delete cascade,
  video_id uuid not null references vp_videos(id) on delete cascade,
  event_type text not null,
  position_seconds real not null default 0,
  duration_seconds real not null default 0,
  playback_rate real not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists vp_play_events_video_user_idx on vp_play_events(video_id, user_id, created_at);

-- Intervals are only added when consecutive server heartbeats show plausible continuous playback.
-- The reporting layer merges overlaps, so revisits do not inflate unique coverage.
create table if not exists vp_watch_intervals (
  id bigserial primary key,
  session_id uuid not null references vp_play_sessions(id) on delete cascade,
  user_id uuid not null references vp_users(id) on delete cascade,
  video_id uuid not null references vp_videos(id) on delete cascade,
  start_second integer not null,
  end_second integer not null,
  created_at timestamptz not null default now(),
  check (start_second >= 0 and end_second > start_second)
);
create index if not exists vp_watch_intervals_user_video_idx on vp_watch_intervals(user_id, video_id);
