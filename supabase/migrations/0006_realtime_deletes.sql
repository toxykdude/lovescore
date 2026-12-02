-- 0006: Realtime delivers DELETE events only when the removed row is in the WAL.
-- With the default REPLICA IDENTITY only the primary key is logged, so the
-- SELECT policy (which filters on couple_id) cannot be evaluated and deletes
-- never reach the other phone. These tables are tiny; FULL costs nothing.
alter table public.entries    replica identity full;
alter table public.categories replica identity full;
alter table public.rewards    replica identity full;
alter table public.users      replica identity full;
alter table public.couples    replica identity full;
