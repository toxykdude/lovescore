-- 0005: deleting a room was impossible: every child table's DELETE trigger
-- wrote an audit row referencing the couple that was being removed (FK
-- violation). The audit function now skips DELETEs that are part of a room's
-- cascade, and keeps auditing direct deletes. Re-applies the function for
-- projects that already ran 0001-0004.
create or replace function public.audit_record() returns trigger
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
