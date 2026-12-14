-- Version 1.0.19 (owner's choice, 14 Dec 2026): an uploaded file can get a new version, so an edited copy takes the place of the file
-- instead of sitting beside it as a duplicate. There is one current file; older versions are kept and stay open to the same people.
-- Adds only: the live pages read none of this until the new pages are published.

alter table public.attachments
  add column file_key uuid not null default gen_random_uuid(),      -- all versions of one file share this key
  add column version int not null default 1 check (version >= 1),
  add column superseded_at timestamptz;                             -- set on a version when a newer one takes its place
create unique index attachments_file_version_key on public.attachments (file_key, version);
create unique index attachments_one_current_key on public.attachments (file_key) where superseded_at is null;   -- never two current versions

-- Puts a newly uploaded file in the place of the current version. Called by the app's server only, after it has checked that the person
-- may add files to that record (the same rule as for a new upload). It checks the rest itself: the file being replaced is the current
-- version, the new file sits in that record's own folder, and the upload really arrived in storage (LESSONS L-009).
create or replace function public.replace_attachment(p_old uuid, p_path text, p_name text, p_size int, p_mime text, p_by uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare a public.attachments; v_folder text; v_id uuid;
begin
  select * into a from public.attachments where id = p_old for update;
  perform public.require(found and a.deleted_at is null, 'This file is not there any more. Reload the page.');
  perform public.require(a.superseded_at is null, 'This file already has a newer version. Reload the page, then replace the newest one.');
  v_folder := a.entity || '/' || a.entity_id || '/';
  perform public.require(left(coalesce(p_path, ''), length(v_folder)) = v_folder, 'Not allowed.');
  perform public.require(length(trim(coalesce(p_name, ''))) > 0, 'The file has no name.');
  perform public.require(p_size >= 0 and p_size <= 20971520, 'File too large (max 20 MB).');
  perform public.require(exists (select 1 from storage.objects o where o.bucket_id = 'attachments' and o.name = p_path), 'The upload did not finish. Please try again.');
  update public.attachments set superseded_at = now() where id = a.id;
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by, file_key, version)
  values (a.entity, a.entity_id, p_path, left(trim(p_name), 200), p_size, nullif(p_mime, ''), p_by, a.file_key, a.version + 1)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.replace_attachment(uuid, text, text, int, text, uuid) from public, anon, authenticated;
grant execute on function public.replace_attachment(uuid, text, text, int, text, uuid) to service_role;
