-- LoveScore — 0001: tables, helpers and row-level security.
-- Run with `supabase db push`, or paste into the Supabase SQL editor.
--
-- Privacy model: every row belongs to a couple. A policy helper resolves the
-- caller's couple from their profile row, so only the two members can ever
-- read or write their own data. Clients never insert/update couples or
-- profiles directly; pairing goes through security-definer RPCs in 0002.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Six characters, no 0/O/1/I, so codes survive being read aloud.
create function public.gen_invite_code() returns text
language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, 6)
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.couples (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  season_start  timestamptz not null default now(),
  invite_code   text not null unique default public.gen_invite_code(),
  frozen        boolean not null default false,
  frozen_by     uuid,                               -- who pressed the peace treaty (transparency)
  constraint couples_code_format check (invite_code ~ '^[A-Z2-9]{6}$')
);

create table public.users (
  id            uuid primary key references auth.users(id) on delete cascade,
  couple_id     uuid references public.couples(id) on delete cascade,
  display_name  text not null check (char_length(display_name) between 1 and 24),
  color         text not null default '#e0457b' check (color ~ '^#[0-9a-fA-F]{6}$'),
  avatar        text not null default '🙂',
  created_at    timestamptz not null default now()
);
create index users_couple_idx on public.users(couple_id);

create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 30),
  emoji           text not null default '✨',
  default_points  int not null check (default_points between -50 and 50 and default_points <> 0),
  type            text not null check (type in ('good', 'bad')),
  sort            int not null default 0
);
create index categories_couple_idx on public.categories(couple_id, sort);

create table public.entries (
  id              uuid primary key default gen_random_uuid(),
  couple_id       uuid not null references public.couples(id) on delete cascade,
  actor_id        uuid not null references public.users(id) on delete cascade,  -- who did it (points belong here)
  target_id       uuid not null references public.users(id) on delete cascade,  -- who it affected
  logged_by       uuid not null references public.users(id) on delete cascade,  -- forced to auth.uid() by trigger
  category_id     uuid references public.categories(id) on delete set null,
  category_label  text,                                -- snapshot so history stays readable after category edits
  points          int not null check (points between -50 and 50 and points <> 0),
  note            text check (note is null or char_length(note) <= 280),
  photo_url       text,
  status          text not null default 'active' check (status in ('active', 'disputed', 'forgiven')),
  dispute_note    text check (dispute_note is null or char_length(dispute_note) <= 280),
  created_at      timestamptz not null default now(),   -- client may backdate (offline queue flushes)
  updated_at      timestamptz not null default now()
);
create index entries_couple_created_idx on public.entries(couple_id, created_at desc);
create index entries_actor_created_idx on public.entries(actor_id, created_at desc);

create table public.rewards (
  id          uuid primary key default gen_random_uuid(),
  couple_id   uuid not null references public.couples(id) on delete cascade,
  threshold   int not null check (threshold > 0),
  title       text not null check (char_length(title) between 1 and 80),
  emoji       text not null default '🎁',
  claimed_by  uuid references public.users(id) on delete set null,
  claimed_at  timestamptz,
  sort        int not null default 0,
  constraint rewards_claim_consistent check ((claimed_by is null) = (claimed_at is null))
);
create index rewards_couple_idx on public.rewards(couple_id, threshold);

-- Append-only: no insert/update/delete policies exist for clients; only the
-- audit triggers (security definer) write here. Both partners can read it.
create table public.audit_log (
  id          bigint generated always as identity primary key,
  couple_id   uuid not null references public.couples(id) on delete cascade,
  table_name  text not null,
  record_id   uuid,
  action      text not null check (action in ('insert', 'update', 'delete')),
  -- auth uid of the actor; deliberately not a foreign key, because the very
  -- first audit row (room created) is written before the profile row exists.
  by_user     uuid,
  at          timestamptz not null default now(),
  detail      jsonb not null default '{}'::jsonb
);
create index audit_log_couple_idx on public.audit_log(couple_id, id desc);

-- ---------------------------------------------------------------------------
-- Membership helpers (after the tables they read)
-- ---------------------------------------------------------------------------
-- The caller's couple, or null when not paired. security definer avoids RLS
-- recursion (it is evaluated inside policies on the users table itself).
create function public.my_couple_id() returns uuid
language sql stable security definer set search_path = public as $$
  select couple_id from public.users where id = auth.uid()
$$;

create function public.is_member(c uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select c is not null and c = public.my_couple_id()
$$;

-- Daily limit of bad points per person. Mirrored by DAILY_NEG_CAP in the app.
create function public.daily_neg_cap() returns int
language sql stable as $$ select 15 $$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table public.couples    enable row level security;
alter table public.users       enable row level security;
alter table public.categories enable row level security;
alter table public.entries     enable row level security;
alter table public.rewards     enable row level security;
alter table public.audit_log   enable row level security;

-- Couples: read-only. Freeze / season reset / pairing happen via RPCs (0002).
create policy couples_select on public.couples
  for select to authenticated using (id = public.my_couple_id());

-- Users: see each other; edit only your own profile row (columns restricted by trigger).
create policy users_select on public.users
  for select to authenticated using (couple_id = public.my_couple_id());
create policy users_update on public.users
  for update to authenticated using (id = auth.uid())
  with check (id = auth.uid() and couple_id = public.my_couple_id());

create policy categories_all on public.categories
  for all to authenticated
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

-- Entries: both members read; both may insert about either member; updates are
-- refined by the entries_guard trigger (status by the affected partner only,
-- content by the logger only); deletes only by the logger.
create policy entries_select on public.entries
  for select to authenticated using (couple_id = public.my_couple_id());
create policy entries_insert on public.entries
  for insert to authenticated with check (
    couple_id = public.my_couple_id()
    and actor_id  in (select id from public.users where couple_id = public.my_couple_id())
    and target_id in (select id from public.users where couple_id = public.my_couple_id())
  );
create policy entries_update on public.entries
  for update to authenticated using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());
create policy entries_delete on public.entries
  for delete to authenticated using (couple_id = public.my_couple_id() and logged_by = auth.uid());

create policy rewards_all on public.rewards
  for all to authenticated
  using (couple_id = public.my_couple_id())
  with check (couple_id = public.my_couple_id());

create policy audit_log_select on public.audit_log
  for select to authenticated using (couple_id = public.my_couple_id());

-- ---------------------------------------------------------------------------
-- Grants (Supabase's default privileges usually cover these; being explicit
-- keeps the migration correct on a plain Postgres too). RLS still applies.
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated;
grant select                         on public.couples    to authenticated;
grant select, update                 on public.users      to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.entries    to authenticated;
grant select, insert, update, delete on public.rewards    to authenticated;
grant select                         on public.audit_log  to authenticated;
grant execute on function public.my_couple_id()      to authenticated;
grant execute on function public.is_member(uuid)     to authenticated;
grant execute on function public.daily_neg_cap()     to authenticated;
