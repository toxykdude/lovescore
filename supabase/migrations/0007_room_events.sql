-- 0007: realtime through a notification table instead of the content tables.
--
-- Why: Supabase Realtime does not apply RLS to DELETE events (the row is gone,
-- so access cannot be checked). Publishing the content tables meant every
-- client of the project received a DELETE signal for every room. With a tiny
-- per-room notification table, clients only ever receive INSERT events, and
-- those are RLS-checked: only the two members see their room's pings. The
-- client reloads the room on each ping, so deletes are covered too.

create table if not exists public.room_events (
  id         uuid primary key default gen_random_uuid(), -- random: nothing to infer from a leaked id
  couple_id  uuid not null references public.couples on delete cascade,
  kind       text not null,
  at         timestamptz not null default now()
);
create index if not exists room_events_couple_idx on public.room_events(couple_id, at desc);

alter table public.room_events enable row level security;
drop policy if exists room_events_select on public.room_events;
create policy room_events_select on public.room_events
  for select to authenticated using (couple_id = public.my_couple_id());
grant select on public.room_events to authenticated;

create or replace function public.room_notify() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  new_j jsonb := to_jsonb(new);
  old_j jsonb := to_jsonb(old);
begin
  -- A room's own cascade is not announced (the room is gone; see 0005).
  if tg_op = 'DELETE' and not exists (
    select 1 from public.couples where id = coalesce(old_j ->> 'couple_id', old_j ->> 'id')::uuid
  ) then
    return coalesce(new, old);
  end if;
  insert into public.room_events(couple_id, kind)
  values (
    coalesce(new_j ->> 'couple_id', old_j ->> 'couple_id', new_j ->> 'id', old_j ->> 'id')::uuid,
    tg_table_name || ':' || lower(tg_op)
  );
  return coalesce(new, old);
end $$;

drop trigger if exists entries_room_notify_t    on public.entries;
drop trigger if exists categories_room_notify_t on public.categories;
drop trigger if exists rewards_room_notify_t    on public.rewards;
drop trigger if exists couples_room_notify_t    on public.couples;
drop trigger if exists users_room_notify_t      on public.users;
create trigger entries_room_notify_t    after insert or update or delete on public.entries    for each row execute function public.room_notify();
create trigger categories_room_notify_t after insert or update or delete on public.categories for each row execute function public.room_notify();
create trigger rewards_room_notify_t    after insert or update or delete on public.rewards    for each row execute function public.room_notify();
create trigger couples_room_notify_t    after insert or update or delete on public.couples    for each row execute function public.room_notify();
create trigger users_room_notify_t      after insert or update or delete on public.users      for each row execute function public.room_notify();

-- Content tables leave the publication (0006's replica identity is no longer needed either).
alter publication supabase_realtime drop table public.entries, public.categories, public.rewards, public.couples, public.users;
alter publication supabase_realtime add table public.room_events;
alter table public.entries    replica identity default;
alter table public.categories replica identity default;
alter table public.rewards    replica identity default;
alter table public.users      replica identity default;
alter table public.couples    replica identity default;
