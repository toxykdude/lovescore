-- LoveScore — 0002: relationship-health guardrails, audit trail and RPCs.
-- Depends on 0001.

-- ---------------------------------------------------------------------------
-- Entries: guardrails enforced in the database (not just the UI)
--   * logged_by is always the authenticated caller (cannot be spoofed)
--   * peace treaty freezes new entries
--   * daily cap of bad points per person (forgiven entries don't count)
--   * identity fields are immutable
--   * only the affected partner can dispute / accept / forgive
--   * only negative entries can be forgiven; disputes need a comment
--   * only the logger can edit content; the sign of points is fixed
-- ---------------------------------------------------------------------------
create function public.entries_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  neg_today int;
  seeding   text := current_setting('lovescore.seed', true);
begin
  if tg_op = 'INSERT' then
    new.logged_by     := auth.uid();
    new.id            := coalesce(new.id, gen_random_uuid());
    new.updated_at    := now();
    new.category_label := coalesce(new.category_label, (
      select emoji || ' ' || name from public.categories where id = new.category_id));

    if auth.uid() is null then
      raise exception 'UNAUTHENTICATED: sign in first';
    end if;
    if new.status <> 'active' or new.dispute_note is not null then
      raise exception 'INVALID_STATUS: new entries always start active. Dispute or forgive afterwards.';
    end if;
    if coalesce(seeding, '') <> 'on' then
      if (select frozen from public.couples where id = new.couple_id) then
        raise exception 'PEACE_TREATY: scoring is paused. Talk it out, then lift the treaty.';
      end if;
      if new.points < 0 then
        select coalesce(sum(points), 0) into neg_today
        from public.entries
        where actor_id = new.actor_id and points < 0 and status <> 'forgiven'
          and created_at >= date_trunc('day', now());
        if neg_today + new.points < -public.daily_neg_cap() then
          raise exception 'DAILY_CAP: that is enough bad points for today. Add a hug?';
        end if;
      end if;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.id <> old.id or new.couple_id <> old.couple_id or new.actor_id <> old.actor_id
     or new.target_id <> old.target_id or new.logged_by <> old.logged_by
     or new.created_at <> old.created_at then
    raise exception 'IMMUTABLE: who did what cannot be changed. Delete and log again.';
  end if;

  if new.status <> old.status or new.dispute_note is distinct from old.dispute_note then
    if auth.uid() is distinct from old.target_id then
      raise exception 'ONLY_TARGET: only the affected partner can accept, dispute or forgive.';
    end if;
    if new.status = 'forgiven' and old.points >= 0 then
      raise exception 'FORGIVE_NEGATIVE_ONLY: only bad deeds can be forgiven.';
    end if;
    if new.status = 'disputed' and (new.dispute_note is null or btrim(new.dispute_note) = '') then
      raise exception 'DISPUTE_NEEDS_NOTE: say a word about why.';
    end if;
    if new.status = 'active' then
      new.dispute_note := null;          -- accepted; the comment stays in the audit log
    end if;
  end if;

  -- Re-pointing a category to null is allowed for everyone: it is what the
  -- foreign key does when a category is deleted (the label snapshot stays).
  if new.points is distinct from old.points or new.note is distinct from old.note
     or new.photo_url is distinct from old.photo_url
     or new.category_label is distinct from old.category_label
     or (new.category_id is distinct from old.category_id and new.category_id is not null) then
    if auth.uid() is distinct from old.logged_by then
      raise exception 'ONLY_LOGGER: only the person who logged this can edit it.';
    end if;
    if sign(new.points) <> sign(old.points) then
      raise exception 'SIGN_LOCKED: a good deed cannot become a bad one (or vice versa).';
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

create trigger entries_guard_t
  before insert or update on public.entries
  for each row execute function public.entries_guard();

-- ---------------------------------------------------------------------------
-- Audit trail: every insert/update/delete on every couple-owned table.
-- Append-only: no client write policies on audit_log (see 0001).
-- ---------------------------------------------------------------------------
create function public.audit_record() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  new_j jsonb := to_jsonb(new);
  old_j jsonb := to_jsonb(old);
begin
  -- When the room itself is deleted, its children go with it: the cascade is
  -- not audited (the trail lives and dies with the room). Direct deletes of
  -- entries, categories, rewards or profiles are audited as usual.
  if tg_op = 'DELETE' and not exists (
    select 1 from public.couples where id = coalesce(old_j ->> 'couple_id', old_j ->> 'id')::uuid
  ) then
    return coalesce(new, old);
  end if;
  insert into public.audit_log(couple_id, table_name, record_id, action, by_user, detail)
  values (
    coalesce(new_j ->> 'couple_id', old_j ->> 'couple_id', new_j ->> 'id', old_j ->> 'id')::uuid,
    tg_table_name,
    coalesce(new_j ->> 'id', old_j ->> 'id')::uuid,
    lower(tg_op),
    auth.uid(),
    jsonb_build_object('old', old_j, 'new', new_j)
  );
  return coalesce(new, old);
end $$;

create trigger couples_audit_t   after insert or update or delete on public.couples    for each row execute function public.audit_record();
create trigger users_audit_t     after insert or update or delete on public.users       for each row execute function public.audit_record();
create trigger categories_audit_t after insert or update or delete on public.categories for each row execute function public.audit_record();
create trigger entries_audit_t   after insert or update or delete on public.entries    for each row execute function public.audit_record();
create trigger rewards_audit_t   after insert or update or delete on public.rewards    for each row execute function public.audit_record();

-- ---------------------------------------------------------------------------
-- Smaller guards: profiles and couples can only change their editable columns.
-- ---------------------------------------------------------------------------
create function public.users_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.id <> old.id or new.couple_id <> old.couple_id or new.created_at <> old.created_at then
    raise exception 'IMMUTABLE: profile identity cannot be changed.';
  end if;
  new.display_name := left(btrim(new.display_name), 24);
  new.avatar       := left(btrim(new.avatar), 8);
  new.color        := lower(new.color);
  if new.display_name = '' then raise exception 'INVALID_NAME: name cannot be empty.'; end if;
  return new;
end $$;
create trigger users_guard_t before update on public.users
  for each row execute function public.users_guard();

create function public.couples_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.id <> old.id or new.created_at <> old.created_at or new.invite_code <> old.invite_code then
    raise exception 'IMMUTABLE: room identity cannot be changed.';
  end if;
  if new.frozen and new.frozen_by is null then new.frozen_by := auth.uid(); end if;
  if not new.frozen then new.frozen_by := null; end if;
  return new;
end $$;
create trigger couples_guard_t before update on public.couples
  for each row execute function public.couples_guard();

-- ---------------------------------------------------------------------------
-- Defaults for a fresh room
-- ---------------------------------------------------------------------------
-- Presets and rewards a new room starts with, in the room's language ('en' or 'es').
-- Mirrors src/lib/demo.ts (PRESETS / REWARDS) for the local backend.
create function public.seed_defaults(c uuid, lang text default 'en') returns void
language plpgsql security definer set search_path = public as $$
declare es boolean := lang = 'es';
begin
  insert into public.categories(couple_id, name, emoji, default_points, type, sort) values
    (c, case when es then 'Abrazo'             else 'Hug' end,            '🤗',  2, 'good', 1),
    (c, case when es then 'Preparó café'       else 'Made coffee' end,    '☕',  5, 'good', 2),
    (c, case when es then 'Preparó la cena'    else 'Made dinner' end,    '🍝',  5, 'good', 3),
    (c, case when es then 'Escuchó de verdad'  else 'Listened well' end,  '👂',  3, 'good', 4),
    (c, case when es then 'Hizo las tareas'    else 'Did the chores' end, '🧺',  4, 'good', 5),
    (c, case when es then 'Nota de amor'       else 'Love note' end,      '💌',  3, 'good', 6),
    (c, case when es then 'Regalo sorpresa'    else 'Surprise gift' end,  '🎁',  7, 'good', 7),
    (c, case when es then 'Llegó tarde'        else 'Was late' end,       '⏰', -2, 'bad',  1),
    (c, case when es then 'Me ignoró'          else 'Ignored me' end,     '📵', -3, 'bad',  2),
    (c, case when es then 'Contestó mal'       else 'Snapped' end,        '💢', -4, 'bad',  3),
    (c, case when es then 'Olvidó el plan'     else 'Forgot our plan' end,'🗓️', -3, 'bad', 4),
    (c, case when es then 'Dejó todo sucio'    else 'Left a mess' end,    '🧦', -2, 'bad',  5);
  insert into public.rewards(couple_id, threshold, title, emoji) values
    (c, 100, case when es then 'Quien pierda planea la próxima cita'        else 'Loser plans the next date night' end, '🍷'),
    (c, 250, case when es then 'Desayuno a la cama para quien gane'         else 'Winner gets breakfast in bed' end,     '🥞'),
    (c, 500, case when es then 'Un domingo entero de sofá, sin tareas'      else 'A whole lazy Sunday, no chores' end,   '🛋️');
end $$;

-- ---------------------------------------------------------------------------
-- Pairing (invite-based, max two members)
-- ---------------------------------------------------------------------------
create function public.create_couple(p_display_name text, p_locale text default 'en') returns public.couples
language plpgsql security definer set search_path = public as $$
declare
  c        public.couples;
  attempts int := 0;
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if public.my_couple_id() is not null then raise exception 'ALREADY_PAIRED: you already share a room.'; end if;
  if p_display_name is null or btrim(p_display_name) = '' then raise exception 'INVALID_NAME'; end if;

  loop
    begin
      insert into public.couples default values returning * into c;
      exit;
    exception when unique_violation then           -- invite code collision (1 in ~1 billion)
      attempts := attempts + 1;
      if attempts > 5 then raise; end if;
    end;
  end loop;

  insert into public.users(id, couple_id, display_name)
  values (auth.uid(), c.id, left(btrim(p_display_name), 24));
  perform public.seed_defaults(c.id, case when p_locale = 'es' then 'es' else 'en' end);
  return c;
end $$;

create function public.join_couple(p_invite_code text, p_display_name text) returns public.couples
language plpgsql security definer set search_path = public as $$
declare
  c       public.couples;
  members int;
  v_code  text := upper(btrim(p_invite_code));
begin
  if auth.uid() is null then raise exception 'UNAUTHENTICATED'; end if;
  if public.my_couple_id() is not null then raise exception 'ALREADY_PAIRED: you already share a room.'; end if;
  if p_display_name is null or btrim(p_display_name) = '' then raise exception 'INVALID_NAME'; end if;

  -- Lock the room row so two people cannot race past the two-member limit.
  select * into c from public.couples where invite_code = v_code for update;
  if not found then raise exception 'INVALID_CODE: that code does not match any room.'; end if;
  select count(*) into members from public.users where couple_id = c.id;
  if members >= 2 then raise exception 'ROOM_FULL: this room already has two people.'; end if;

  insert into public.users(id, couple_id, display_name)
  values (auth.uid(), c.id, left(btrim(p_display_name), 24))
  on conflict (id) do update set couple_id = excluded.couple_id, display_name = excluded.display_name;
  return c;
end $$;

grant execute on function public.create_couple(text, text) to authenticated;
grant execute on function public.join_couple(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Peace treaty & season reset (both audited by the couples/rewards triggers)
-- ---------------------------------------------------------------------------
create function public.set_frozen(p_frozen boolean) returns void
language sql security definer set search_path = public as $$
  update public.couples
  set frozen = p_frozen, frozen_by = case when p_frozen then auth.uid() else null end
  where id = public.my_couple_id();
$$;

create function public.reset_season() returns void
language plpgsql security definer set search_path = public as $$
declare c uuid := public.my_couple_id();
begin
  if c is null then raise exception 'NOT_PAIRED'; end if;
  update public.couples set season_start = now(), frozen = false, frozen_by = null where id = c;
  update public.rewards set claimed_by = null, claimed_at = null where couple_id = c;
end $$;

grant execute on function public.set_frozen(boolean) to authenticated;
grant execute on function public.reset_season()      to authenticated;

-- ---------------------------------------------------------------------------
-- Demo data (callable from Settings once both partners have joined)
-- ---------------------------------------------------------------------------
create function public.seed_demo() returns void
language plpgsql security definer set search_path = public as $$
declare
  members  uuid[];
  actor    uuid;
  target   uuid;
  cat      public.categories;
  i        int;
  happened timestamptz;
  good_only boolean;
begin
  select array_agg(id) into members from public.users where couple_id = public.my_couple_id();
  if members is null or array_length(members, 1) < 2 then
    raise exception 'NEEDS_PARTNER: invite your partner first, then load demo data.';
  end if;

  -- Guardrails (daily cap) are relaxed for generated history; see entries_guard.
  perform set_config('lovescore.seed', 'on', true);
  for i in 1..45 loop
    actor := members[1 + (i % 2)];                -- alternate who did what
    target := members[1 + ((i + 1) % 2)];
    good_only := i <= 3;                           -- today's entries are kind ones
    select * into cat from public.categories
    where couple_id = public.my_couple_id() and (not good_only or type = 'good')
    order by random() limit 1;
    happened := case
      when i <= 3 then now() - make_interval(hours => i * 2)
      else now() - make_interval(hours => 14 + i * 16) - (random() * interval '10 hours')
    end;
    insert into public.entries(couple_id, actor_id, target_id, category_id, points, note, created_at)
    values (public.my_couple_id(), actor, target, cat.id, cat.default_points, '🌱 demo entry', happened);
  end loop;
end $$;

create function public.remove_demo() returns int
language sql security definer set search_path = public as $$
  with deleted as (
    delete from public.entries
    where couple_id = public.my_couple_id() and note = '🌱 demo entry'
    returning 1
  )
  select count(*) from deleted
$$;

grant execute on function public.seed_demo()   to authenticated;
grant execute on function public.remove_demo() to authenticated;
