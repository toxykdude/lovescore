-- LoveScore — 0003: private photo bucket for entry photos.
-- Objects live at photos/<couple_id>/<entry_id>.jpg so the couple id can be
-- read straight from the path and checked with the same membership helper.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Safe parse of the first path segment (null when it is not a uuid).
create function public.photo_couple(obj_name text) returns uuid
language plpgsql immutable as $$
declare f text[] := storage.foldername(obj_name);
begin
  if f is null or array_length(f, 1) < 1
     or f[1] !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return null;
  end if;
  return f[1]::uuid;
end $$;

grant usage on schema storage to authenticated;
grant select, insert on storage.objects to authenticated;
grant execute on function public.photo_couple(text) to authenticated;

create policy photos_read on storage.objects
  for select to authenticated
  using (bucket_id = 'photos' and public.is_member(public.photo_couple(name)));

create policy photos_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'photos'
    and owner = auth.uid()
    and public.is_member(public.photo_couple(name))
  );
