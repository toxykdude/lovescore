-- Test-only stand-in for Supabase's auth schema. Never run on a real project.
-- It gives a plain Postgres (or PGlite) the two things the migration relies
-- on: auth.uid() reading the JWT claims, and the `authenticated` role.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nosuperuser nocreaterole nocreatedb login;
  end if;
exception when duplicate_object then null; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nosuperuser nocreaterole nocreatedb;
  end if;
exception when duplicate_object then null; end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nosuperuser nocreaterole nocreatedb bypassrls;
  end if;
exception when duplicate_object then null; end $$;

create schema if not exists public;
create schema if not exists auth;
create schema if not exists storage;
grant usage on schema public to public;
-- Supabase grants these on every project.
grant usage on schema auth    to authenticated, anon, service_role;
grant usage on schema storage to authenticated, anon, service_role;

create table if not exists auth.users (
  id uuid primary key,
  email text,
  created_at timestamptz default now()
);

create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

-- Minimal storage stub with the columns our policies touch.
create table if not exists storage.buckets (
  id text primary key, name text, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid default gen_random_uuid() primary key,
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
create or replace function storage.foldername(objectpath text) returns text[]
language sql immutable as $$ select string_to_array(objectpath, '/') $$;
