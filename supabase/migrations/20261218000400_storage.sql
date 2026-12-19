-- Private file storage. Paths are <owner type>/<owner id>/<random id>, so a path alone says whose rules apply.
-- Files never change once registered: a replacement is a new file and a new version.

insert into storage.buckets (id, name, public, file_size_limit) values ('documents', 'documents', false, 209715200)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

create function private.can_upload_to(p_name text) returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name !~ '^(requirement|client|idea|note|project)/[0-9a-f-]{36}/[0-9a-f-]{36}$' then return false; end if;
  return private.document_can(split_part(p_name, '/', 1), split_part(p_name, '/', 2)::uuid, 'upload');
exception when invalid_text_representation then return false;
end $$;

create function private.can_download_file(p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.document_versions where storage_key = p_name and private.version_can(id, 'download'))
$$;

-- The caller's own upload that never became a document, or a file whose document the caller just deleted.
create function private.can_clean_up(p_name text, p_owner text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.me() is not null and not exists (select 1 from public.document_versions where storage_key = p_name)
    and (p_owner = private.me()::text or exists (select 1 from public.deleted_files where storage_key = p_name and deleted_by = private.me()))
$$;

revoke all on function private.can_upload_to(text), private.can_download_file(text), private.can_clean_up(text, text) from public, anon;
grant execute on function private.can_upload_to(text), private.can_download_file(text), private.can_clean_up(text, text) to authenticated;

create policy "upload where allowed" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and private.can_upload_to(name));
create policy "download where allowed" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (private.can_download_file(name) or private.can_clean_up(name, owner_id)));
create policy "remove leftovers" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and private.can_clean_up(name, owner_id));
