-- LoveScore — 0004: enable Realtime on the couple's tables.
-- Supabase projects already have the `supabase_realtime` publication; this
-- adds our tables whether or not it exists, and is safe to re-run.
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['couples', 'users', 'categories', 'entries', 'rewards'] loop
    if not exists (
      select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
