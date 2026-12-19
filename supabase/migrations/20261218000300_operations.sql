-- Every change goes through one of these functions. Each checks the caller's permission, validates its input,
-- makes the whole change in one transaction and writes the activity log. Tables accept no direct writes.
-- Errors carry {"code", "fields"} in their detail, matching ERROR_CODE in src/lib/result.js.

/* Helpers */
create function private.fail(p_code text, p_message text, p_fields jsonb default null) returns void language plpgsql set search_path = '' as $$
begin
  raise exception '%', p_message using detail = jsonb_strip_nulls(jsonb_build_object('code', p_code, 'fields', p_fields))::text;
end $$;

create function private.invalid(p_field text, p_message text) returns void language plpgsql set search_path = '' as $$
begin
  perform private.fail('VALIDATION', 'Check the highlighted fields.', jsonb_build_object(p_field, p_message));
end $$;

create function private.require_allowed(p_allowed boolean, p_message text default 'You do not have permission to do this.') returns void language plpgsql set search_path = '' as $$
begin
  if private.me() is null then perform private.fail('UNAUTHENTICATED', 'Your session has ended. Sign in again.'); end if;
  if p_allowed is not true then perform private.fail('FORBIDDEN', p_message); end if;
end $$;

-- Says the same thing for "not there" and "not yours", so nobody can probe for other projects.
create function private.require_visible(p_visible boolean, p_noun text) returns void language plpgsql set search_path = '' as $$
begin
  if private.me() is null then perform private.fail('UNAUTHENTICATED', 'Your session has ended. Sign in again.'); end if;
  if p_visible is not true then
    perform private.fail('NOT_FOUND', format('This %s does not exist, or you do not have access to it.', p_noun));
  end if;
end $$;

-- The new value when the caller sent one, otherwise the current value.
create function private.pick(p_data jsonb, p_key text, p_current text default '') returns text language sql immutable set search_path = '' as $$
  select case when p_data ? p_key then btrim(coalesce(p_data ->> p_key, '')) else p_current end
$$;
create function private.pick_date(p_data jsonb, p_key text, p_current date default null) returns date language plpgsql immutable set search_path = '' as $$
begin
  return case when p_data ? p_key then nullif(p_data ->> p_key, '')::date else p_current end;
exception when others then
  perform private.invalid(p_key, 'Choose a valid date.');
  return null;
end $$;
create function private.pick_uuid(p_data jsonb, p_key text, p_current uuid default null) returns uuid language plpgsql immutable set search_path = '' as $$
begin
  return case when p_data ? p_key then nullif(p_data ->> p_key, '')::uuid else p_current end;
exception when others then
  perform private.invalid(p_key, 'Choose one from the list.');
  return null;
end $$;

create function private.log(p_action text, p_type text, p_entity uuid, p_summary text, p_client uuid default null, p_project uuid default null, p_requirement uuid default null)
returns void language sql security definer set search_path = '' as $$
  insert into public.activity_logs (actor_id, action, entity_type, entity_id, client_id, project_id, requirement_id, summary)
  values (private.me(), p_action, p_type, p_entity, p_client, p_project, p_requirement, p_summary)
$$;

-- Removes documents with their versions, and returns the stored files the caller should now delete.
create function private.purge_documents(p_ids uuid[]) returns text[] language plpgsql security definer set search_path = '' as $$
declare keys text[];
begin
  select coalesce(array_agg(storage_key), '{}') into keys from public.document_versions where document_id = any (p_ids) and storage_key is not null;
  insert into public.deleted_files (storage_key, deleted_by) select unnest(keys), private.me();
  update public.documents set current_version_id = null where id = any (p_ids);
  delete from public.document_versions where document_id = any (p_ids);
  delete from public.documents where id = any (p_ids);
  return keys;
end $$;

/* People */
create function private.check_person(p_data jsonb, p_except uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if btrim(coalesce(p_data ->> 'name', '')) = '' then perform private.invalid('name', 'Enter their full name.'); end if;
  if coalesce(p_data ->> 'email', '') !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then perform private.invalid('email', 'Enter a valid email, like name@company.com.'); end if;
  if btrim(coalesce(p_data ->> 'jobTitle', '')) = '' then perform private.invalid('jobTitle', 'Enter a role or designation.'); end if;
  if coalesce(p_data ->> 'roleId', '') not in ('admin', 'manager', 'employee') then perform private.invalid('roleId', 'Choose an access role.'); end if;
  if coalesce(p_data ->> 'status', '') not in ('active', 'inactive') then perform private.invalid('status', 'Choose a status.'); end if;
  if exists (select 1 from public.profiles where lower(email) = lower(btrim(p_data ->> 'email')) and id is distinct from p_except) then
    perform private.invalid('email', 'Someone already uses this email.');
  end if;
end $$;

-- Step 1 of adding a person, called with the administrator's own session. Creates no sign-in.
create function public.create_invitation(p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  clean jsonb := jsonb_build_object('name', private.pick(p_data, 'name'), 'email', lower(private.pick(p_data, 'email')), 'phone', private.pick(p_data, 'phone'),
    'jobTitle', private.pick(p_data, 'jobTitle'), 'roleId', private.pick(p_data, 'roleId'), 'status', private.pick(p_data, 'status', 'active'));
  invitation public.invitations;
begin
  perform private.require_allowed(private.has_perm('employee.manage'));
  perform private.check_person(clean, null);
  perform private.require_allowed(clean ->> 'roleId' <> 'admin' or private.is_admin(), 'Only an administrator can add administrators.');
  insert into public.invitations (email, data, created_by) values (clean ->> 'email', clean, private.me()) returning * into invitation;
  return jsonb_build_object('id', invitation.id, 'email', invitation.email);
end $$;

-- Step 2, called by the invite-person Edge Function only. Uses the authorised copy, never values from the request.
create function public.complete_invitation(p_invitation_id uuid, p_user_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  invitation public.invitations;
  person public.profiles;
begin
  select * into invitation from public.invitations
    where id = p_invitation_id and completed_at is null and created_at > now() - interval '10 minutes' for update;
  if not found then perform private.fail('NOT_FOUND', 'This invitation has expired. Add the person again.'); end if;
  if not exists (select 1 from auth.users where id = p_user_id and lower(email) = invitation.email) then
    perform private.fail('CONFLICT', 'The sign-in does not match the invitation.');
  end if;
  perform private.check_person(invitation.data, null);
  insert into public.profiles (id, name, email, phone, job_title, role_id, status)
    values (p_user_id, invitation.data ->> 'name', invitation.email, invitation.data ->> 'phone', invitation.data ->> 'jobTitle', invitation.data ->> 'roleId', invitation.data ->> 'status')
    returning * into person;
  update public.invitations set completed_at = now() where id = invitation.id;
  insert into public.activity_logs (actor_id, action, entity_type, entity_id, summary)
    values (invitation.created_by, 'employee.created', 'user', person.id, 'added ' || person.name || ' to the team');
  return to_jsonb(person);
end $$;

create function public.update_person(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current public.profiles;
  next jsonb;
begin
  perform private.require_allowed(private.has_perm('employee.manage'));
  -- One change at a time, so two administrators cannot remove each other at the same moment.
  lock table public.profiles in share row exclusive mode;
  select * into current from public.profiles where id = p_id;
  perform private.require_visible(found, 'person');
  next := jsonb_build_object('name', private.pick(p_data, 'name', current.name), 'email', private.pick(p_data, 'email', current.email), 'phone', private.pick(p_data, 'phone', current.phone),
    'jobTitle', private.pick(p_data, 'jobTitle', current.job_title), 'roleId', private.pick(p_data, 'roleId', current.role_id), 'status', private.pick(p_data, 'status', current.status));
  perform private.require_allowed(private.is_admin() or (current.role_id <> 'admin' and next ->> 'roleId' <> 'admin'), 'Only an administrator can change administrators.');
  perform private.check_person(next, p_id);
  if lower(next ->> 'email') <> lower(current.email) then
    perform private.invalid('email', 'The sign-in email cannot be changed here.');
  end if;
  if current.role_id = 'admin' and current.status = 'active' and (next ->> 'roleId' <> 'admin' or next ->> 'status' <> 'active')
    and not exists (select 1 from public.profiles where id <> p_id and role_id = 'admin' and status = 'active') then
    perform private.fail('CONFLICT', 'This is the only active administrator. Give someone else that role first.');
  end if;
  update public.profiles set name = next ->> 'name', phone = next ->> 'phone', job_title = next ->> 'jobTitle', role_id = next ->> 'roleId', status = next ->> 'status'
    where id = p_id returning * into current;
  perform private.log('employee.updated', 'user', p_id, 'updated ' || current.name || '’s details');
  return to_jsonb(current);
end $$;

create function public.update_role_permissions(p_grants jsonb) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_allowed(private.is_admin() and private.has_perm('permission.manage'));
  if exists (select 1 from jsonb_each(p_grants) g, jsonb_array_elements_text(g.value) p
    where g.key not in ('admin', 'manager', 'employee') or p not in (select id from public.permissions)
      or (g.key = 'employee' and p = 'project.viewAll') or (g.key <> 'admin' and p = 'permission.manage')) then
    perform private.fail('VALIDATION', 'Employees can only see assigned projects, and only administrators can change permissions.');
  end if;
  delete from public.role_permissions r where p_grants ? r.role_id and not (p_grants -> r.role_id) ? r.permission_id
    and not (r.role_id = 'admin' and r.permission_id = 'permission.manage');
  insert into public.role_permissions (role_id, permission_id)
    select distinct g.key, p from jsonb_each(p_grants) g, jsonb_array_elements_text(g.value) p on conflict do nothing;
  perform private.log('permission.updated', 'permission', null, 'changed role permissions');
end $$;

/* Clients and fiscal years */
create function private.check_client(p_row public.clients) returns void language plpgsql set search_path = '' as $$
begin
  if p_row.name = '' then perform private.invalid('name', 'Enter the legal company name.'); end if;
  if p_row.contact_email <> '' and p_row.contact_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then perform private.invalid('contactEmail', 'Enter a valid email, like name@company.com.'); end if;
  if p_row.status not in ('potential', 'active', 'done', 'rejected') then perform private.invalid('status', 'Choose a status.'); end if;
end $$;

create function public.save_client(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  is_new boolean := p_id is null;
begin
  perform private.require_allowed(private.has_perm('client.manage'));
  if not is_new then
    perform private.require_visible(private.can_view_client(p_id), 'client');
    select * into c from public.clients where id = p_id for update;
    perform private.require_visible(found, 'client');
  end if;
  c.name := private.pick(p_data, 'name', coalesce(c.name, ''));
  c.business_number := private.pick(p_data, 'businessNumber', coalesce(c.business_number, ''));
  c.industry := private.pick(p_data, 'industry', coalesce(c.industry, ''));
  c.address := private.pick(p_data, 'address', coalesce(c.address, ''));
  c.contact_name := private.pick(p_data, 'contactName', coalesce(c.contact_name, ''));
  c.contact_email := private.pick(p_data, 'contactEmail', coalesce(c.contact_email, ''));
  c.contact_phone := private.pick(p_data, 'contactPhone', coalesce(c.contact_phone, ''));
  c.claim_preparer := private.pick(p_data, 'claimPreparer', coalesce(c.claim_preparer, ''));
  c.status := private.pick(p_data, 'status', coalesce(c.status, 'potential'));
  perform private.check_client(c);
  if is_new then
    insert into public.clients (name, business_number, industry, address, contact_name, contact_email, contact_phone, claim_preparer, status)
      values (c.name, c.business_number, c.industry, c.address, c.contact_name, c.contact_email, c.contact_phone, c.claim_preparer, c.status) returning * into c;
  else
    update public.clients set (name, business_number, industry, address, contact_name, contact_email, contact_phone, claim_preparer, status)
      = (c.name, c.business_number, c.industry, c.address, c.contact_name, c.contact_email, c.contact_phone, c.claim_preparer, c.status) where id = p_id returning * into c;
  end if;
  perform private.log(case when is_new then 'client.created' else 'client.updated' end, 'client', c.id,
    case when is_new then 'added the client ' else 'updated ' end || c.name, c.id);
  return to_jsonb(c);
end $$;

-- Clients with projects are kept: deleting one would orphan its files.
create function public.delete_client(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.clients;
  ideas uuid[];
  note_ids uuid[];
  keys text[];
begin
  perform private.require_allowed(private.has_perm('client.delete'));
  perform private.require_visible(private.can_view_client(p_id), 'client');
  select * into c from public.clients where id = p_id for update;
  perform private.require_visible(found, 'client');
  if exists (select 1 from public.projects where client_id = p_id) then
    perform private.fail('CONFLICT', c.name || ' has projects, so it cannot be deleted. Set its status to Done or Rejected instead.');
  end if;
  select coalesce(array_agg(id), '{}') into ideas from public.project_ideas where client_id = p_id;
  select coalesce(array_agg(id), '{}') into note_ids from public.notes
    where (entity_type = 'client' and entity_id = p_id) or (entity_type = 'idea' and entity_id = any (ideas));
  keys := private.purge_documents(array(select id from public.documents where (entity_type = 'client' and entity_id = p_id)
    or (entity_type = 'idea' and entity_id = any (ideas)) or (entity_type = 'note' and entity_id = any (note_ids))));
  delete from public.notes where id = any (note_ids);
  delete from public.project_ideas where id = any (ideas);
  delete from public.fiscal_years where client_id = p_id;
  delete from public.clients where id = p_id;
  perform private.log('client.deleted', 'client', p_id, 'deleted the client ' || c.name);
  return jsonb_build_object('name', c.name, 'storageKeys', to_jsonb(keys));
end $$;

create function public.save_fiscal_year(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  y public.fiscal_years;
  c public.clients;
  other text;
  is_new boolean := p_id is null;
begin
  perform private.require_allowed(private.has_perm('fiscalYear.manage'));
  if is_new then y.client_id := private.pick_uuid(p_data, 'clientId'); else
    select * into y from public.fiscal_years where id = p_id;
    perform private.require_visible(found, 'fiscal year');
  end if;
  perform private.require_visible(private.can_view_client(y.client_id), 'client');
  select * into c from public.clients where id = y.client_id for update; -- one change at a time, so years cannot overlap
  perform private.require_visible(found, 'client');
  y.label := private.pick(p_data, 'label', coalesce(y.label, ''));
  y.start_date := private.pick_date(p_data, 'startDate', y.start_date);
  y.end_date := private.pick_date(p_data, 'endDate', y.end_date);
  if y.label = '' then perform private.invalid('label', 'Enter a label, like FY 2026.'); end if;
  if y.start_date is null then perform private.invalid('startDate', 'Choose a start date.'); end if;
  if y.end_date is null or y.end_date <= y.start_date then perform private.invalid('endDate', 'Choose an end date after the start date.'); end if;
  select label into other from public.fiscal_years
    where client_id = y.client_id and id is distinct from p_id and y.start_date <= end_date and y.end_date >= start_date limit 1;
  if found then perform private.fail('CONFLICT', 'These dates overlap with ' || other || '.'); end if;
  if is_new then
    insert into public.fiscal_years (client_id, label, start_date, end_date) values (y.client_id, y.label, y.start_date, y.end_date) returning * into y;
    perform private.log('fiscalYear.created', 'fiscalYear', y.id, 'added ' || y.label || ' for ' || c.name, c.id);
  else
    update public.fiscal_years set label = y.label, start_date = y.start_date, end_date = y.end_date where id = p_id returning * into y;
    perform private.log('fiscalYear.updated', 'fiscalYear', y.id, 'updated the fiscal year ' || y.label, c.id);
  end if;
  return to_jsonb(y);
end $$;

/* Projects */
create function private.next_code() returns text language sql stable security definer set search_path = '' as $$
  select 'PRJ-' || lpad(n::text, greatest(4, length(n::text)), '0')
  from (select coalesce(max(substring(code from '^PRJ-(\d{1,15})$')::bigint), 0) + 1 as n from public.projects) x
$$;

create function public.next_project_code() returns text language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_allowed(private.has_perm('project.create'));
  return private.next_code();
end $$;

create function private.check_project(p public.projects) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p.name = '' then perform private.invalid('name', 'Enter the project name.'); end if;
  if p.client_id is null then perform private.invalid('clientId', 'Choose a client.'); end if;
  if p.code !~ '^[A-Z0-9][A-Z0-9-]{2,19}$' then perform private.invalid('code', 'Use 3 to 20 letters, numbers or hyphens, like PRJ-0001.'); end if;
  if p.start_date is null then perform private.invalid('startDate', 'Choose a start date.'); end if;
  if p.due_date <= p.start_date then perform private.invalid('dueDate', 'Choose a date after the start date.'); end if;
  if p.completed_date < p.start_date then perform private.invalid('completedDate', 'Choose a date on or after the start date.'); end if;
  if not exists (select 1 from public.fiscal_years where id = p.fiscal_year_id and client_id = p.client_id) then
    perform private.invalid('fiscalYearId', 'Choose a fiscal year that belongs to this client.');
  end if;
  if p.continues_project_id is not null and (p.continues_project_id = p.id
    or not exists (select 1 from public.projects where id = p.continues_project_id and client_id = p.client_id)) then
    perform private.invalid('continuesProjectId', 'Choose another project of this client.');
  end if;
  if exists (select 1 from public.projects where code = p.code and id is distinct from p.id) then
    perform private.invalid('code', p.code || ' is already used by another project.');
  end if;
end $$;

-- A manager holds nearly every grant on the project, so the person must have that role.
create function private.check_manager(p_manager uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles where id = p_manager and status = 'active' and role_id in ('admin', 'manager')) then
    perform private.invalid('managerId', 'Choose an active manager or administrator.');
  end if;
end $$;

create function private.insert_project(p_client uuid, p_idea uuid, p_data jsonb) returns public.projects language plpgsql security definer set search_path = '' as $$
declare p public.projects;
begin
  perform pg_advisory_xact_lock(hashtext('project codes')); -- two people cannot take the same number
  p.client_id := p_client;
  p.name := private.pick(p_data, 'name');
  p.code := coalesce(nullif(upper(private.pick(p_data, 'code')), ''), private.next_code());
  p.fiscal_year_id := private.pick_uuid(p_data, 'fiscalYearId');
  p.manager_id := private.pick_uuid(p_data, 'managerId');
  p.start_date := private.pick_date(p_data, 'startDate');
  p.due_date := private.pick_date(p_data, 'dueDate');
  p.completed_date := private.pick_date(p_data, 'completedDate');
  p.continues_project_id := private.pick_uuid(p_data, 'continuesProjectId');
  perform private.check_project(p);
  perform private.check_manager(p.manager_id);
  insert into public.projects (code, client_id, idea_id, fiscal_year_id, manager_id, name, description, objectives, uncertainties, technology_stack,
      proposed_solution, identification_code, science_code, start_date, due_date, completed_date, continues_project_id)
    values (p.code, p.client_id, p_idea, p.fiscal_year_id, p.manager_id, p.name, private.pick(p_data, 'description'), private.pick(p_data, 'objectives'),
      private.pick(p_data, 'uncertainties'), private.pick(p_data, 'technologyStack'), private.pick(p_data, 'proposedSolution'),
      private.pick(p_data, 'identificationCode'), private.pick(p_data, 'scienceCode'), p.start_date, p.due_date, p.completed_date, p.continues_project_id)
    returning * into p;
  -- A copy of the standard checklist, so later template changes never alter an existing project.
  insert into public.documentation_stages (project_id, key, position)
    select distinct p.id, stage_key, stage_position from public.checklist_template;
  insert into public.checklist_requirements (project_id, documentation_stage_id, item_number, title, position, is_required, is_confidential, is_questionnaire, is_link)
    select p.id, s.id, t.item_number, t.title, t.position, t.is_required, t.is_confidential, t.is_questionnaire, t.is_link
    from public.checklist_template t join public.documentation_stages s on s.project_id = p.id and s.key = t.stage_key;
  return p;
end $$;

create function public.create_project(p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  client uuid := private.pick_uuid(p_data, 'clientId');
  p public.projects;
begin
  perform private.require_allowed(private.has_perm('project.create'));
  if client is null then perform private.invalid('clientId', 'Choose a client.'); end if;
  perform private.require_visible(private.can_view_client(client), 'client');
  p := private.insert_project(client, null, p_data);
  perform private.log('project.created', 'project', p.id, 'created ' || p.code || ' ' || p.name, p.client_id, p.id);
  return to_jsonb(p);
end $$;

create function public.update_project(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  old public.projects;
  p public.projects;
begin
  perform private.require_visible(private.can_view_project(p_id), 'project');
  perform private.require_allowed(private.can_edit_project(p_id));
  select * into old from public.projects where id = p_id for update;
  p := old;
  p.name := private.pick(p_data, 'name', p.name);
  p.code := coalesce(nullif(upper(private.pick(p_data, 'code', p.code)), ''), p.code);
  p.fiscal_year_id := private.pick_uuid(p_data, 'fiscalYearId', p.fiscal_year_id);
  p.manager_id := private.pick_uuid(p_data, 'managerId', p.manager_id);
  p.description := private.pick(p_data, 'description', p.description);
  p.objectives := private.pick(p_data, 'objectives', p.objectives);
  p.uncertainties := private.pick(p_data, 'uncertainties', p.uncertainties);
  p.technology_stack := private.pick(p_data, 'technologyStack', p.technology_stack);
  p.proposed_solution := private.pick(p_data, 'proposedSolution', p.proposed_solution);
  p.identification_code := private.pick(p_data, 'identificationCode', p.identification_code);
  p.science_code := private.pick(p_data, 'scienceCode', p.science_code);
  p.start_date := private.pick_date(p_data, 'startDate', p.start_date);
  p.due_date := private.pick_date(p_data, 'dueDate', p.due_date);
  p.completed_date := private.pick_date(p_data, 'completedDate', p.completed_date);
  p.continues_project_id := private.pick_uuid(p_data, 'continuesProjectId', p.continues_project_id);
  if p.manager_id is distinct from old.manager_id then
    perform private.require_allowed(private.has_perm('project.assign'), 'Only an administrator can change the manager.');
    perform private.check_manager(p.manager_id);
  end if;
  if p.code <> old.code then
    perform private.require_allowed(private.has_perm('project.editId'), 'Only an administrator can change a project ID.');
  end if;
  -- Naming a project reveals that it exists, so it must be one the caller can see.
  if p.continues_project_id is distinct from old.continues_project_id and p.continues_project_id is not null and not private.can_view_project(p.continues_project_id) then
    perform private.invalid('continuesProjectId', 'Choose another project of this client.');
  end if;
  perform private.check_project(p);
  update public.projects set name = p.name, code = p.code, fiscal_year_id = p.fiscal_year_id, manager_id = p.manager_id, description = p.description,
    objectives = p.objectives, uncertainties = p.uncertainties, technology_stack = p.technology_stack, proposed_solution = p.proposed_solution,
    identification_code = p.identification_code, science_code = p.science_code, start_date = p.start_date, due_date = p.due_date,
    completed_date = p.completed_date, continues_project_id = p.continues_project_id where id = p_id returning * into p;
  if p.code <> old.code then
    perform private.log('project.codeChanged', 'project', p_id, format('changed the ID of %s from %s to %s', p.name, old.code, p.code), p.client_id, p_id);
  end if;
  perform private.log('project.updated', 'project', p_id, 'updated the details of ' || p.name, p.client_id, p_id);
  return to_jsonb(p);
end $$;

create function public.update_project_stage(p_id uuid, p_stage text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
  labels constant jsonb := '{"clientOnboarding": "Client Onboarding", "baPlanning": "Business Analysis (BA) and Planning",
    "technicalArchitecture": "Technical Architecture and Design", "applicationDevelopment": "Application Development", "deploymentClosure": "Deployment and Project Closure"}';
begin
  perform private.require_visible(private.can_view_project(p_id), 'project');
  perform private.require_allowed(private.has_perm('project.changeStage') and private.grants_project(p_id, 'changeStage'), 'You do not have permission to move this project.');
  if p_stage is null or not labels ? p_stage then perform private.invalid('stage', 'Choose one of the five stages.'); end if;
  select * into p from public.projects where id = p_id for update;
  if p.stage = p_stage then return to_jsonb(p); end if;
  update public.projects set stage = p_stage where id = p_id returning * into p;
  perform private.log('project.stageChanged', 'project', p_id, 'moved ' || p.name || ' to ' || (labels ->> p_stage), p.client_id, p_id);
  return to_jsonb(p);
end $$;

create function public.assign_employee(p_project_id uuid, p_user_id uuid, p_grants jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
  person public.profiles;
  had public.employee_assignments;
  existed boolean;
  stages jsonb;
  actions text[];
  confidential boolean := coalesce((p_grants ->> 'canViewConfidential')::boolean, false);
begin
  perform private.require_visible(private.can_view_project(p_project_id), 'project');
  perform private.require_allowed(private.has_perm('project.assign'));
  select * into p from public.projects where id = p_project_id for update;
  select * into person from public.profiles where id = p_user_id;
  perform private.require_visible(found, 'person');
  select * into had from public.employee_assignments where project_id = p_project_id and user_id = p_user_id;
  existed := found;
  if not existed and person.status <> 'active' then perform private.invalid('userId', 'This person is inactive.'); end if;
  -- Nobody can hand out confidential access they do not have themselves.
  if confidential and not coalesce(had.can_view_confidential, false) then
    perform private.require_allowed(private.can_view_confidential(p_project_id), 'You cannot allow confidential records, because you do not have access to them.');
  end if;
  -- Keep only known actions, and never an action on a stage that cannot be viewed.
  select coalesce(jsonb_object_agg(s.key, s.allowed), '{}') into stages from (
    select k.key, (select jsonb_agg(a order by n) from unnest(array['view', 'upload', 'edit', 'download', 'delete', 'review']) with ordinality x (a, n)
      where (p_grants -> 'stagePermissions' -> k.key) ? a) as allowed
    from (select distinct stage_key as key from public.checklist_template) k) s where s.allowed ? 'view';
  select coalesce(array_agg(a), '{}') into actions
    from unnest(array['editProject', 'viewNotes', 'addNotes', 'viewQuestionnaire', 'uploadQuestionnaire', 'changeStage']) a where (p_grants -> 'projectPermissions') ? a;
  insert into public.employee_assignments (project_id, user_id, stage_permissions, project_permissions, can_view_confidential)
    values (p_project_id, p_user_id, stages, actions, confidential)
    on conflict (project_id, user_id) do update set stage_permissions = excluded.stage_permissions,
      project_permissions = excluded.project_permissions, can_view_confidential = excluded.can_view_confidential;
  perform private.log(case when existed then 'project.accessChanged' else 'project.assigned' end, 'project', p.id,
    case when existed then format('changed the access of %s on %s', person.name, p.name) else format('assigned %s to %s', person.name, p.name) end, p.client_id, p.id);
  return jsonb_build_object('existed', existed, 'userName', person.name, 'projectName', p.name, 'projectCode', p.code);
end $$;

create function public.unassign_employee(p_project_id uuid, p_user_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.projects;
  person public.profiles;
begin
  perform private.require_visible(private.can_view_project(p_project_id), 'project');
  perform private.require_allowed(private.has_perm('project.assign'));
  select * into p from public.projects where id = p_project_id;
  select * into person from public.profiles where id = p_user_id;
  perform private.require_visible(found, 'person');
  delete from public.employee_assignments where project_id = p_project_id and user_id = p_user_id;
  if found then perform private.log('project.unassigned', 'project', p.id, format('removed %s from %s', person.name, p.name), p.client_id, p.id); end if;
  return jsonb_build_object('userName', person.name, 'projectCode', p.code);
end $$;

/* Ideas */
create function private.open_idea(p_id uuid) returns public.project_ideas language plpgsql security definer set search_path = '' as $$
declare i public.project_ideas;
begin
  perform private.require_visible(private.can_view_idea(p_id), 'idea');
  select * into i from public.project_ideas where id = p_id for update;
  if i.status = 'converted' then perform private.fail('CONFLICT', 'This idea has already been converted to a project.'); end if;
  return i;
end $$;

create function public.save_idea(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i public.project_ideas;
  is_new boolean := p_id is null;
begin
  perform private.require_allowed(private.has_perm('idea.submit'));
  if is_new then
    i.client_id := private.pick_uuid(p_data, 'clientId');
    perform private.require_visible(private.can_view_client(i.client_id) and exists (select 1 from public.clients where id = i.client_id), 'client');
  else i := private.open_idea(p_id); end if;
  i.title := private.pick(p_data, 'title', coalesce(i.title, ''));
  i.description := private.pick(p_data, 'description', coalesce(i.description, ''));
  i.uncertainties := private.pick(p_data, 'uncertainties', coalesce(i.uncertainties, ''));
  i.research_possibilities := private.pick(p_data, 'researchPossibilities', coalesce(i.research_possibilities, ''));
  if i.title = '' then perform private.invalid('title', 'Enter the idea name.'); end if;
  if i.description = '' then perform private.invalid('description', 'Describe the idea in a sentence or two.'); end if;
  if is_new then
    insert into public.project_ideas (client_id, submitted_by_id, title, description, uncertainties, research_possibilities)
      values (i.client_id, private.me(), i.title, i.description, i.uncertainties, i.research_possibilities) returning * into i;
  else
    update public.project_ideas set title = i.title, description = i.description, uncertainties = i.uncertainties, research_possibilities = i.research_possibilities
      where id = p_id returning * into i;
  end if;
  perform private.log(case when is_new then 'idea.created' else 'idea.updated' end, 'projectIdea', i.id,
    case when is_new then 'added the idea ' else 'updated the idea ' end || i.title, i.client_id);
  return to_jsonb(i);
end $$;

create function public.update_idea_status(p_id uuid, p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare i public.project_ideas;
begin
  perform private.require_allowed(private.has_perm('idea.decide'));
  i := private.open_idea(p_id);
  if p_status is null or p_status not in ('potential', 'approved', 'rejected') then perform private.invalid('status', 'Choose a status.'); end if;
  update public.project_ideas set status = p_status, decided_by_id = private.me(), decided_at = now() where id = p_id returning * into i;
  perform private.log('idea.' || p_status, 'projectIdea', i.id, format('marked the idea %s as %s', i.title, initcap(p_status)), i.client_id);
  return to_jsonb(i);
end $$;

-- One transaction, so an idea can never be half converted. Notes become private notes, so the team does not suddenly
-- see early client discussions. Attachments become references instead of second copies.
create function public.convert_idea(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  i public.project_ideas;
  p public.projects;
begin
  perform private.require_allowed(private.has_perm('project.create') and private.has_perm('idea.decide'));
  i := private.open_idea(p_id);
  if i.status = 'rejected' then perform private.fail('CONFLICT', 'This idea was rejected. Mark it as Potential or Approved first.'); end if;
  p := private.insert_project(i.client_id, i.id, p_data);
  insert into public.notes (entity_type, entity_id, project_id, author_id, body, is_pinned, visibility)
    select 'project', p.id, p.id, author_id, body, is_pinned, 'private' from public.notes where entity_type = 'idea' and entity_id = i.id;
  insert into public.documents (entity_type, entity_id, client_id, project_id, source_document_id, kind, category, name, description)
    select 'project', p.id, i.client_id, p.id, coalesce(source_document_id, id), kind, category, name, description
    from public.documents where entity_type = 'idea' and entity_id = i.id;
  update public.project_ideas set status = 'converted', project_id = p.id where id = i.id;
  perform private.log('idea.converted', 'project', p.id, format('converted the idea %s to %s', i.title, p.code), p.client_id, p.id);
  return to_jsonb(p);
end $$;

/* Checklist */
create function private.load_requirement(p_id uuid) returns public.checklist_requirements language plpgsql security definer set search_path = '' as $$
declare r public.checklist_requirements;
begin
  perform private.require_visible(private.can_view_requirement(p_id), 'checklist entry');
  select * into r from public.checklist_requirements where id = p_id for update;
  return r;
end $$;

create function public.update_requirement_status(p_id uuid, p_status text, p_comment text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.checklist_requirements := private.load_requirement(p_id);
  p public.projects;
  has_documents boolean;
  labels constant jsonb := '{"pending": "Pending", "uploaded": "Uploaded", "reviewed": "Reviewed", "revisionRequired": "Revision Required", "notApplicable": "Not Applicable"}';
begin
  perform private.require_allowed(private.document_can('requirement', p_id, 'review'), 'You do not have permission to review this entry.');
  if p_status is null or not labels ? p_status then perform private.invalid('status', 'Choose a status.'); end if;
  select * into p from public.projects where id = r.project_id;
  has_documents := exists (select 1 from public.documents where entity_type = 'requirement' and entity_id = p_id);
  if p_status = 'pending' and has_documents then
    perform private.fail('CONFLICT', 'This entry has documents, so it cannot be Pending. Delete them first.');
  elsif p_status in ('uploaded', 'reviewed', 'revisionRequired') then
    if not has_documents then perform private.fail('CONFLICT', 'Upload a document or add a link before setting this status.'); end if;
    if p_status = 'revisionRequired' and btrim(coalesce(p_comment, '')) = '' then perform private.invalid('comment', 'Say what needs to change.'); end if;
    update public.documents set status = p_status, review_comment = case when p_status = 'revisionRequired' then btrim(p_comment) else '' end,
      reviewed_by_id = case when p_status <> 'uploaded' then private.me() end, reviewed_at = case when p_status <> 'uploaded' then now() end
      where entity_type = 'requirement' and entity_id = p_id;
  end if;
  update public.checklist_requirements set is_not_applicable = (p_status = 'notApplicable') where id = p_id returning * into r;
  perform private.log('requirement.statusChanged', 'checklistRequirement', p_id, format('marked %s as %s in %s', r.title, labels ->> p_status, p.name), p.client_id, p.id, p_id);
  return to_jsonb(r);
end $$;

create function public.create_requirement(p_stage_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.documentation_stages;
  p public.projects;
  r public.checklist_requirements;
begin
  select * into s from public.documentation_stages where id = p_stage_id;
  perform private.require_visible(private.can_view_project(s.project_id), 'stage');
  perform private.require_allowed(private.can_edit_project(s.project_id) and private.grants_stage(s.project_id, s.key, 'view'));
  if private.pick(p_data, 'title') = '' then perform private.invalid('title', 'Enter what needs to be collected.'); end if;
  select * into p from public.projects where id = s.project_id for update;
  select t.item_number, bool_and(t.is_confidential) into r.item_number, r.is_confidential from public.checklist_template t
    where t.stage_key = s.key group by t.item_number order by (t.item_number::text = p_data ->> 'itemNumber') desc nulls last, t.item_number limit 1;
  perform private.require_allowed(not r.is_confidential or private.can_view_confidential(p.id));
  insert into public.checklist_requirements (project_id, documentation_stage_id, item_number, title, description, is_required, is_confidential, position)
    values (p.id, s.id, r.item_number, private.pick(p_data, 'title'), private.pick(p_data, 'description'), coalesce((p_data ->> 'isRequired')::boolean, false), r.is_confidential,
      (select coalesce(max(position), 0) + 1 from public.checklist_requirements where project_id = p.id)) returning * into r;
  perform private.log('requirement.created', 'checklistRequirement', r.id, format('added %s to the checklist of %s', r.title, p.name), p.client_id, p.id, r.id);
  return to_jsonb(r);
end $$;

create function public.update_requirement(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.checklist_requirements := private.load_requirement(p_id);
  p public.projects;
begin
  perform private.require_allowed(private.can_edit_project(r.project_id));
  if private.pick(p_data, 'title', r.title) = '' then perform private.invalid('title', 'Enter what needs to be collected.'); end if;
  update public.checklist_requirements set title = private.pick(p_data, 'title', title), description = private.pick(p_data, 'description', description),
    is_required = coalesce((p_data ->> 'isRequired')::boolean, is_required) where id = p_id returning * into r;
  select * into p from public.projects where id = r.project_id;
  perform private.log('requirement.updated', 'checklistRequirement', p_id, format('updated %s in %s', r.title, p.name), p.client_id, p.id, p_id);
  return to_jsonb(r);
end $$;

create function public.delete_requirement(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.checklist_requirements := private.load_requirement(p_id);
  p public.projects;
  keys text[];
begin
  perform private.require_allowed(private.can_edit_project(r.project_id));
  if exists (select 1 from public.documents where entity_type = 'requirement' and entity_id = p_id) then
    perform private.fail('CONFLICT', 'This entry has documents. Delete them first, or mark it Not Applicable.');
  end if;
  keys := private.purge_documents(array(select d.id from public.documents d join public.notes n on d.entity_type = 'note' and d.entity_id = n.id
    where n.entity_type = 'requirement' and n.entity_id = p_id));
  delete from public.notes where entity_type = 'requirement' and entity_id = p_id;
  delete from public.checklist_requirements where id = p_id;
  select * into p from public.projects where id = r.project_id;
  perform private.log('requirement.deleted', 'checklistRequirement', p_id, 'removed a checklist entry from ' || p.name, p.client_id, p.id);
  return jsonb_build_object('title', r.title, 'storageKeys', to_jsonb(keys));
end $$;

/* Documents */
create type private.document_owner as (client_id uuid, project_id uuid, requirement_id uuid, place text);

-- Finds what a document hangs off, after checking one ability on it.
create function private.require_owner(p_type text, p_id uuid, p_ability text) returns private.document_owner language plpgsql security definer set search_path = '' as $$
declare
  o private.document_owner;
  n public.notes;
begin
  perform private.require_visible(private.document_can(p_type, p_id, 'view'), case p_type when 'requirement' then 'checklist entry' else 'item' end);
  perform private.require_allowed(private.document_can(p_type, p_id, p_ability));
  if p_type = 'note' then
    select * into n from public.notes where id = p_id;
    p_type := n.entity_type;
    p_id := n.entity_id;
  end if;
  if p_type = 'requirement' then
    select p.client_id, p.id, r.id, p.name into o from public.checklist_requirements r join public.projects p on p.id = r.project_id where r.id = p_id;
  elsif p_type = 'project' then
    select client_id, id, null::uuid, name into o from public.projects where id = p_id;
  elsif p_type = 'idea' then
    select client_id, null::uuid, null::uuid, title into o from public.project_ideas where id = p_id;
  else
    select id, null::uuid, null::uuid, name into o from public.clients where id = p_id;
  end if;
  return o;
end $$;

-- The stored file is the authority on size and type. It must be the caller's own upload, in this owner's folder, used once.
create function private.add_version(p_document uuid, p_type text, p_id uuid, p_key text, p_file_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  stored record;
  version uuid;
begin
  select metadata into stored from storage.objects where bucket_id = 'documents' and name = p_key and owner_id = auth.uid()::text
    and split_part(name, '/', 1) = p_type and split_part(name, '/', 2) = p_id::text;
  if not found or exists (select 1 from public.document_versions where storage_key = p_key) or exists (select 1 from public.deleted_files where storage_key = p_key) then
    perform private.fail('CONFLICT', 'The uploaded file could not be found. Upload it again.');
  end if;
  if lower(coalesce(substring(p_file_name from '\.([^.]+)$'), '')) <> all (array['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt', 'md', 'log', 'json', 'xml',
    'yml', 'yaml', 'sql', 'ppt', 'pptx', 'zip', 'png', 'jpg', 'jpeg', 'webp', 'mp4', 'mov', 'webm', 'drawio', 'vsdx']) then
    perform private.fail('VALIDATION', coalesce(p_file_name, 'This file') || ' is not a supported file type.');
  end if;
  if coalesce((stored.metadata ->> 'size')::bigint, 0) not between 1 and 209715200 then
    perform private.fail('VALIDATION', p_file_name || ' is empty or too large.');
  end if;
  insert into public.document_versions (document_id, version_number, file_name, mime_type, size_bytes, storage_key, uploaded_by_id)
    values (p_document, (select coalesce(max(version_number), 0) + 1 from public.document_versions where document_id = p_document), p_file_name,
      coalesce(stored.metadata ->> 'mimetype', ''), (stored.metadata ->> 'size')::bigint, p_key, private.me()) returning id into version;
  return version;
end $$;

-- New evidence means the entry applies after all.
create function private.reopen(p_type text, p_id uuid) returns void language sql security definer set search_path = '' as $$
  update public.checklist_requirements set is_not_applicable = false where p_type = 'requirement' and id = p_id and is_not_applicable
$$;

create function public.add_document(p_entity_type text, p_entity_id uuid, p_storage_key text, p_file_name text, p_category text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o private.document_owner := private.require_owner(p_entity_type, p_entity_id, 'upload');
  d public.documents;
begin
  insert into public.documents (entity_type, entity_id, client_id, project_id, name, category)
    values (p_entity_type, p_entity_id, o.client_id, o.project_id, coalesce(nullif(btrim(regexp_replace(p_file_name, '\.[^.]+$', '')), ''), 'Untitled'), coalesce(p_category, '')) returning * into d;
  update public.documents set current_version_id = private.add_version(d.id, p_entity_type, p_entity_id, p_storage_key, p_file_name) where id = d.id returning * into d;
  perform private.reopen(p_entity_type, p_entity_id);
  perform private.log('document.uploaded', 'document', d.id, format('uploaded %s to %s', p_file_name, o.place), o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

create function private.load_document(p_id uuid, p_ability text) returns public.documents language plpgsql security definer set search_path = '' as $$
declare d public.documents;
begin
  select * into d from public.documents where id = p_id for update;
  perform private.require_visible(found and private.document_can(d.entity_type, d.entity_id, 'view'), 'document');
  perform private.require_allowed(private.document_can(d.entity_type, d.entity_id, p_ability));
  return d;
end $$;

create function public.replace_document(p_id uuid, p_storage_key text, p_file_name text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.documents := private.load_document(p_id, 'upload');
  o private.document_owner := private.require_owner(d.entity_type, d.entity_id, 'upload');
begin
  if d.source_document_id is not null or d.kind = 'link' then perform private.fail('CONFLICT', 'Only uploaded files can be replaced here.'); end if;
  update public.documents set current_version_id = private.add_version(d.id, d.entity_type, d.entity_id, p_storage_key, p_file_name),
    status = 'uploaded', review_comment = '', reviewed_by_id = null, reviewed_at = null where id = p_id returning * into d;
  perform private.log('document.replaced', 'document', d.id, format('replaced %s in %s', d.name, o.place), o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

create function public.add_link(p_requirement_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o private.document_owner := private.require_owner('requirement', p_requirement_id, 'upload');
  d public.documents;
  version uuid;
begin
  if private.pick(p_data, 'url') !~* '^https?://[^\s]+$' then perform private.invalid('url', 'Enter a full web address, starting with https://.'); end if;
  if private.pick(p_data, 'name') = '' then perform private.invalid('name', 'Enter a name for this link.'); end if;
  insert into public.documents (entity_type, entity_id, client_id, project_id, kind, name, description)
    values ('requirement', p_requirement_id, o.client_id, o.project_id, 'link', private.pick(p_data, 'name'), private.pick(p_data, 'description')) returning * into d;
  insert into public.document_versions (document_id, version_number, file_name, url, uploaded_by_id)
    values (d.id, 1, d.name, private.pick(p_data, 'url'), private.me()) returning id into version;
  update public.documents set current_version_id = version where id = d.id returning * into d;
  perform private.reopen('requirement', p_requirement_id);
  perform private.log('document.linked', 'document', d.id, format('added the link %s to %s', d.name, o.place), o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

-- Uses a client document as evidence. Everyone who can view the entry then sees its current version.
create function public.reference_client_document(p_requirement_id uuid, p_document_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o private.document_owner := private.require_owner('requirement', p_requirement_id, 'upload');
  source public.documents := private.load_document(p_document_id, 'view');
  d public.documents;
begin
  if source.entity_type <> 'client' or source.entity_id <> o.client_id then perform private.fail('CONFLICT', 'Choose a document that belongs to this client.'); end if;
  if exists (select 1 from public.documents where entity_type = 'requirement' and entity_id = p_requirement_id and source_document_id = source.id) then
    perform private.fail('CONFLICT', 'This entry already uses that document.');
  end if;
  insert into public.documents (entity_type, entity_id, client_id, project_id, kind, name, source_document_id)
    values ('requirement', p_requirement_id, o.client_id, o.project_id, source.kind, source.name, source.id) returning * into d;
  perform private.reopen('requirement', p_requirement_id);
  perform private.log('document.referenced', 'document', d.id, format('used the client document %s in %s', source.name, o.place), o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

create function public.update_document(p_id uuid, p_data jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.documents := private.load_document(p_id, 'edit');
  o private.document_owner := private.require_owner(d.entity_type, d.entity_id, 'edit');
begin
  if private.pick(p_data, 'name', d.name) = '' then perform private.invalid('name', 'Enter a document name.'); end if;
  update public.documents set name = private.pick(p_data, 'name', name), description = private.pick(p_data, 'description', description),
    category = private.pick(p_data, 'category', category) where id = p_id returning * into d;
  perform private.log('document.updated', 'document', d.id, 'edited the details of ' || d.name, o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

create function public.update_document_status(p_id uuid, p_status text, p_comment text default '') returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.documents := private.load_document(p_id, 'review');
  o private.document_owner := private.require_owner(d.entity_type, d.entity_id, 'review');
  labels constant jsonb := '{"uploaded": "Uploaded", "reviewed": "Reviewed", "revisionRequired": "Revision Required"}';
begin
  if p_status is null or not labels ? p_status then perform private.invalid('status', 'Choose a status.'); end if;
  if p_status = 'revisionRequired' and btrim(coalesce(p_comment, '')) = '' then perform private.invalid('comment', 'Say what needs to change.'); end if;
  update public.documents set status = p_status, review_comment = case when p_status = 'revisionRequired' then btrim(p_comment) else '' end,
    reviewed_by_id = private.me(), reviewed_at = now() where id = p_id returning * into d;
  perform private.log('document.' || p_status, 'document', d.id, format('marked %s as %s in %s', d.name, labels ->> p_status, o.place), o.client_id, o.project_id, o.requirement_id);
  return to_jsonb(d);
end $$;

create function public.delete_document(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d public.documents := private.load_document(p_id, 'delete');
  o private.document_owner := private.require_owner(d.entity_type, d.entity_id, 'delete');
  uses int;
  keys text[];
begin
  select count(*) into uses from public.documents where source_document_id = p_id;
  if uses > 0 then
    perform private.fail('CONFLICT', format('%s is used in %s project %s. Remove it there first.', d.name, uses, case uses when 1 then 'entry' else 'entries' end));
  end if;
  keys := private.purge_documents(array[p_id]);
  perform private.log('document.deleted', 'document', p_id, format('deleted %s from %s', d.name, o.place), o.client_id, o.project_id, o.requirement_id);
  return jsonb_build_object('name', d.name, 'isReference', d.source_document_id is not null, 'storageKeys', to_jsonb(keys));
end $$;

/* Notes */
create function public.create_note(p_entity_type text, p_entity_id uuid, p_body text, p_visibility text default 'team') returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n public.notes;
  project uuid;
  client uuid;
  requirement uuid;
  place text;
begin
  perform private.require_visible(private.can_view_notes(p_entity_type, p_entity_id), 'item');
  perform private.require_allowed(private.can_add_note(p_entity_type, p_entity_id));
  if btrim(coalesce(p_body, '')) = '' then perform private.invalid('body', 'Write something first.'); end if;
  if p_entity_type = 'requirement' then
    select p.id, p.client_id, r.id, r.title into project, client, requirement, place from public.checklist_requirements r join public.projects p on p.id = r.project_id where r.id = p_entity_id;
  elsif p_entity_type = 'project' then select id, client_id, name into project, client, place from public.projects where id = p_entity_id;
  elsif p_entity_type = 'idea' then select client_id, title into client, place from public.project_ideas where id = p_entity_id;
  else select id, name into client, place from public.clients where id = p_entity_id;
    perform private.require_visible(found, 'client');
  end if;
  insert into public.notes (entity_type, entity_id, project_id, author_id, body, visibility)
    values (p_entity_type, p_entity_id, project, private.me(), btrim(p_body), case when p_visibility = 'private' then 'private' else 'team' end) returning * into n;
  if n.visibility = 'team' then
    perform private.log('note.created', p_entity_type, p_entity_id, 'wrote a note on ' || place, client, project, requirement);
  end if;
  return to_jsonb(n);
end $$;

create function private.load_note(p_id uuid) returns public.notes language plpgsql security definer set search_path = '' as $$
declare n public.notes;
begin
  perform private.require_visible(private.can_view_note(p_id), 'note');
  select * into n from public.notes where id = p_id for update;
  return n;
end $$;

create function public.update_note(p_id uuid, p_body text, p_visibility text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.notes := private.load_note(p_id);
begin
  perform private.require_allowed(private.has_perm('note.write') and n.author_id = private.me(), 'You can edit only your own notes.');
  if btrim(coalesce(p_body, '')) = '' then perform private.invalid('body', 'Write something first.'); end if;
  update public.notes set body = btrim(p_body), edited_at = now(),
    visibility = case coalesce(p_visibility, visibility) when 'private' then 'private' else 'team' end where id = p_id returning * into n;
  return to_jsonb(n);
end $$;

create function public.set_note_pinned(p_id uuid, p_pinned boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n public.notes := private.load_note(p_id);
begin
  perform private.require_allowed(private.can_add_note(n.entity_type, n.entity_id));
  update public.notes set is_pinned = coalesce(p_pinned, false) where id = p_id returning * into n;
  return to_jsonb(n);
end $$;

create function public.delete_note(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  n public.notes := private.load_note(p_id);
  keys text[];
begin
  perform private.require_allowed(private.has_perm('note.write') and (n.author_id = private.me() or private.sees_all()), 'You can delete only your own notes.');
  keys := private.purge_documents(array(select id from public.documents where entity_type = 'note' and entity_id = p_id));
  delete from public.notes where id = p_id;
  return jsonb_build_object('storageKeys', to_jsonb(keys));
end $$;

/*
 * The first administrator. Run once by the project owner in the SQL editor, after creating the sign-in in the dashboard:
 *   select private.bootstrap_first_admin('you@example.com', 'Your Name', 'Managing Director');
 * No API role can call it, and it refuses once any administrator exists.
 */
create function private.bootstrap_first_admin(p_email text, p_name text, p_job_title text default 'Administrator') returns uuid language plpgsql security definer set search_path = '' as $$
declare person uuid;
begin
  lock table public.profiles in share row exclusive mode;
  if exists (select 1 from public.profiles where role_id = 'admin') then
    raise exception 'An administrator already exists. Administrators add other administrators in the app.';
  end if;
  select id into person from auth.users where lower(email) = lower(btrim(p_email)) and email_confirmed_at is not null;
  if person is null then
    raise exception 'No confirmed sign-in has this email. Create it first in the dashboard: Authentication, Users.';
  end if;
  insert into public.profiles (id, name, email, job_title, role_id) values (person, btrim(p_name), lower(btrim(p_email)), p_job_title, 'admin');
  insert into public.activity_logs (actor_id, action, entity_type, entity_id, summary) values (person, 'employee.created', 'user', person, 'set up the first administrator');
  return person;
end $$;

/* Who may call what. Helpers in `private` stay closed; signed-in people get the operations; only the Edge Function completes invitations. */
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname in ('fail', 'invalid', 'require_allowed', 'require_visible', 'pick', 'pick_date', 'pick_uuid', 'log', 'purge_documents',
      'check_person', 'check_client', 'next_code', 'check_project', 'check_manager', 'insert_project', 'open_idea', 'load_requirement', 'require_owner',
      'add_version', 'reopen', 'load_document', 'load_note', 'bootstrap_first_admin', 'touch') loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_invitation', 'update_person', 'update_role_permissions', 'save_client', 'delete_client', 'save_fiscal_year',
      'next_project_code', 'create_project', 'update_project', 'update_project_stage', 'assign_employee', 'unassign_employee', 'save_idea', 'update_idea_status',
      'convert_idea', 'update_requirement_status', 'create_requirement', 'update_requirement', 'delete_requirement', 'add_document', 'replace_document', 'add_link',
      'reference_client_document', 'update_document', 'update_document_status', 'delete_document', 'create_note', 'update_note', 'set_note_pinned', 'delete_note') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke all on function public.complete_invitation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.complete_invitation(uuid, uuid) to service_role;
