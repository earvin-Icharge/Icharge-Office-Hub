-- Version 1.0.20 (owner's go-ahead, 14 Dec 2026): an ordinary "Upload file" is listed only when the file really arrived in storage,
-- the same check a new version already gets (LESSONS L-009). Until now the app's server wrote the row itself and trusted the path.
-- Adds only: the live pages do not call this until the new pages are published.

-- Records a newly uploaded file as version 1. Called by the app's server only, after it has checked that the person may add files to
-- that record. It checks the rest itself: the file sits in that record's own folder and the upload really arrived in storage.
create or replace function public.add_attachment(p_entity text, p_entity_id uuid, p_path text, p_name text, p_size int, p_mime text, p_by uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_folder text; v_id uuid;
begin
  perform public.require(p_entity in ('task', 'project', 'issue', 'meeting', 'client', 'discipline') and p_entity_id is not null, 'Not allowed.');
  v_folder := p_entity || '/' || p_entity_id || '/';
  perform public.require(left(coalesce(p_path, ''), length(v_folder)) = v_folder, 'Not allowed.');
  perform public.require(length(trim(coalesce(p_name, ''))) > 0, 'The file has no name.');
  perform public.require(p_size >= 0 and p_size <= 20971520, 'File too large (max 20 MB).');
  perform public.require(exists (select 1 from storage.objects o where o.bucket_id = 'attachments' and o.name = p_path), 'The upload did not finish. Please try again.');
  insert into public.attachments (entity, entity_id, path, name, size_bytes, mime, uploaded_by)
  values (p_entity, p_entity_id, p_path, left(trim(p_name), 200), p_size, nullif(p_mime, ''), p_by)
  returning id into v_id;
  return v_id;
end $$;
revoke all on function public.add_attachment(text, uuid, text, text, int, text, uuid) from public, anon, authenticated;
grant execute on function public.add_attachment(text, uuid, text, text, int, text, uuid) to service_role;
