-- Who may read what. The same rules as src/domain/permissions.js, enforced by the database.
-- Two layers: the role permission is the ceiling, and inside a project people who cannot view every project
-- also need a grant on their assignment. A project's manager holds every grant, except confidential records.
--
-- These helpers are SECURITY DEFINER so policies can look at other tables without recursion. They live in the
-- private schema, which the API does not expose, and they only answer questions about the caller.
-- An inactive person, or a sign-in without a profile, gets no from all of them.

create function private.me() returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.profiles where id = auth.uid() and status = 'active'
$$;

create function private.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role_id = 'admin')
$$;

create function private.has_perm(p_permission text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join public.role_permissions g on g.role_id = p.role_id
    where p.id = auth.uid() and p.status = 'active' and g.permission_id = p_permission)
$$;

create function private.sees_all() returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_perm('project.viewAll')
$$;

-- True only when no row-by-row check could say no. Keeps large reads fast for administrators.
create function private.reads_everything() returns boolean language sql stable security definer set search_path = '' as $$
  select private.sees_all() and private.has_perm('project.edit') and private.has_perm('client.view')
    and private.has_perm('client.confidential') and private.has_perm('idea.view') and private.has_perm('document.history')
$$;

/* Projects */
create function private.is_manager(p_project uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects where id = p_project and manager_id = private.me())
$$;

create function private.visible_project_ids() returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.id), '{}') from public.projects p
  where private.sees_all() or (private.has_perm('project.viewAssigned') and (
    p.manager_id = private.me()
    or exists (select 1 from public.employee_assignments a where a.project_id = p.id and a.user_id = private.me())))
$$;

create function private.can_view_project(p_project uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.projects where id = p_project) and (
    private.sees_all() or (private.has_perm('project.viewAssigned') and (
      private.is_manager(p_project)
      or exists (select 1 from public.employee_assignments where project_id = p_project and user_id = private.me()))))
$$;

create function private.grants_project(p_project uuid, p_action text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.sees_all() or private.is_manager(p_project) or exists (
    select 1 from public.employee_assignments
    where project_id = p_project and user_id = private.me() and p_action = any (project_permissions))
$$;

create function private.grants_stage(p_project uuid, p_stage text, p_action text) returns boolean language sql stable security definer set search_path = '' as $$
  select private.sees_all() or private.is_manager(p_project) or exists (
    select 1 from public.employee_assignments
    where project_id = p_project and user_id = private.me() and (stage_permissions -> p_stage) ? p_action)
$$;

create function private.can_edit_project(p_project uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_view_project(p_project) and private.has_perm('project.edit') and private.grants_project(p_project, 'editProject')
$$;

create function private.can_view_confidential(p_project uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_perm('client.confidential') or (not private.is_manager(p_project) and exists (
    select 1 from public.employee_assignments where project_id = p_project and user_id = private.me() and can_view_confidential))
$$;

create function private.can_view_requirement(p_requirement uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.checklist_requirements r join public.documentation_stages s on s.id = r.documentation_stage_id
    where r.id = p_requirement and private.can_view_project(r.project_id)
      and (not r.is_confidential or private.can_view_confidential(r.project_id))
      and case when r.is_questionnaire then private.grants_project(r.project_id, 'viewQuestionnaire')
               else private.grants_stage(r.project_id, s.key, 'view') end)
$$;

/* Clients and ideas */
create function private.can_view_client(p_client uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_perm('client.view') and (private.sees_all() or exists (
    select 1 from public.projects where client_id = p_client and private.can_view_project(id)))
$$;

create function private.can_view_idea(p_idea uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_perm('idea.view') and exists (
    select 1 from public.project_ideas where id = p_idea and private.can_view_client(client_id))
$$;

/* Notes */
create function private.can_view_notes(p_type text, p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select case p_type
    when 'requirement' then private.can_view_requirement(p_id)
    when 'project' then private.can_view_project(p_id) and private.grants_project(p_id, 'viewNotes')
    when 'idea' then private.can_view_idea(p_id)
    when 'client' then private.can_view_client(p_id)
    else false end
$$;

create function private.can_add_note(p_type text, p_id uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_view_notes(p_type, p_id) and private.has_perm('note.write')
    and (p_type <> 'project' or private.grants_project(p_id, 'addNotes'))
$$;

create function private.can_view_note(p_note uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.notes n where n.id = p_note and private.can_view_notes(n.entity_type, n.entity_id)
      and (n.visibility <> 'private' or n.author_id = private.me() or private.sees_all()))
$$;

/* Documents. p_ability: view, download, upload, edit, delete, review, history */
create function private.document_can(p_type text, p_id uuid, p_ability text) returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  can_view boolean;
  can_manage boolean;
  r record;
begin
  if p_type = 'requirement' then
    if not private.can_view_requirement(p_id) then return false; end if;
    if p_ability = 'view' then return true; end if;
    if p_ability not in ('upload', 'download', 'edit', 'review', 'delete', 'history') or not private.has_perm('document.' || p_ability) then return false; end if;
    if p_ability = 'history' then return true; end if;
    select q.project_id, q.is_questionnaire, s.key into r
      from public.checklist_requirements q join public.documentation_stages s on s.id = q.documentation_stage_id where q.id = p_id;
    if p_ability = 'upload' and r.is_questionnaire then return private.grants_project(r.project_id, 'uploadQuestionnaire'); end if;
    return private.grants_stage(r.project_id, r.key, p_ability);
  elsif p_type = 'note' then
    can_view := private.can_view_note(p_id);
    can_manage := can_view and private.has_perm('note.write')
      and exists (select 1 from public.notes where id = p_id and author_id = private.me());
  elsif p_type = 'idea' then
    can_view := private.can_view_idea(p_id);
    can_manage := can_view and private.has_perm('idea.submit');
  elsif p_type = 'client' then
    can_view := private.can_view_client(p_id) and private.has_perm('client.confidential');
    can_manage := can_view and private.has_perm('client.manage');
  elsif p_type = 'project' then
    can_view := private.can_edit_project(p_id);
    can_manage := can_view;
  else
    return false;
  end if;
  return case p_ability
    when 'view' then can_view
    when 'download' then can_view and private.has_perm('document.download')
    when 'history' then can_view and private.has_perm('document.history')
    when 'upload' then can_manage
    when 'edit' then can_manage
    when 'delete' then can_manage
    else false end;
end $$;

-- A version opens through its own document, or through a reference to it. Older versions also need 'history'.
create function private.version_can(p_version uuid, p_ability text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.document_versions v
      join public.documents source on source.id = v.document_id
      join public.documents d on d.id = source.id or d.source_document_id = source.id
    where v.id = p_version and private.document_can(d.entity_type, d.entity_id, p_ability)
      and (v.id = source.current_version_id or private.document_can(d.entity_type, d.entity_id, 'history')))
$$;

-- An entry is visible only when the thing it describes is. If that thing is gone, only people who could see everything keep it.
create function private.can_view_activity(p_type text, p_entity uuid, p_client uuid, p_project uuid, p_requirement uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.has_perm('activity.view') and (private.reads_everything() or case
    when p_requirement is not null then private.can_view_requirement(p_requirement)
    when p_type = 'document' then exists (select 1 from public.documents d where d.id = p_entity and private.document_can(d.entity_type, d.entity_id, 'view'))
    when p_type in ('projectIdea', 'idea') then private.can_view_idea(p_entity)
    when p_project is not null then private.can_view_project(p_project)
    when p_client is not null then private.can_view_client(p_client)
    else private.has_perm('employee.view') end)
$$;

/* The caller's own access, in the shape of the Access type in src/models/index.js. Null without an active profile. */
create function private.access() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'user', jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email, 'phone', p.phone, 'jobTitle', p.job_title, 'roleId', p.role_id, 'status', p.status),
    'permissions', (select coalesce(jsonb_agg(permission_id), '[]') from public.role_permissions where role_id = p.role_id),
    'assignments', (select coalesce(jsonb_agg(item), '[]') from (
      select jsonb_build_object('projectId', id, 'clientId', client_id, 'isManager', true, 'stagePermissions', '{}'::jsonb,
        'projectPermissions', '[]'::jsonb, 'canViewConfidential', false) as item
      from public.projects where manager_id = p.id
      union all
      select jsonb_build_object('projectId', a.project_id, 'clientId', q.client_id, 'isManager', false, 'stagePermissions', a.stage_permissions,
        'projectPermissions', a.project_permissions, 'canViewConfidential', a.can_view_confidential)
      from public.employee_assignments a join public.projects q on q.id = a.project_id where a.user_id = p.id and q.manager_id <> p.id) list))
  from public.profiles p where p.id = private.me()
$$;

/*
 * The few facts about other rows that everyone on a project sees: client name, fiscal year label, the size of each
 * stage, and the names of people they work with. Full client, fiscal year and people rows stay behind their own policies.
 */
create function private.reference_names() returns jsonb language sql stable security definer set search_path = '' as $$
  with visible as (select unnest(private.visible_project_ids()) as id),
  mine as (select p.* from public.projects p join visible v on v.id = p.id),
  people as (
    select private.me() as id
    union select manager_id from mine
    union select a.user_id from public.employee_assignments a join visible v on v.id = a.project_id
    union select n.author_id from public.notes n where private.can_view_note(n.id)
    union select unnest(array[d.reviewed_by_id, w.uploaded_by_id]) from public.documents d join visible v on v.id = d.project_id
      left join public.document_versions w on w.document_id = coalesce(d.source_document_id, d.id)
      where private.document_can(d.entity_type, d.entity_id, 'view')
    union select unnest(array[i.submitted_by_id, i.decided_by_id]) from public.project_ideas i where private.can_view_idea(i.id)
    union select l.actor_id from public.activity_logs l where private.can_view_activity(l.entity_type, l.entity_id, l.client_id, l.project_id, l.requirement_id))
  select jsonb_build_object(
    'users', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'jobTitle', job_title, 'roleId', role_id, 'status', status)), '[]')
      from public.profiles where private.me() is not null and (private.has_perm('employee.view') or id in (select id from people))),
    'clients', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]') from public.clients where id in (select client_id from mine)),
    'fiscalYears', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'clientId', client_id, 'label', label)), '[]')
      from public.fiscal_years where id in (select fiscal_year_id from mine)),
    -- Only how many entries each stage has, so a hidden stage reads "Restricted" and not "Not applicable".
    'stageTotals', (select coalesce(jsonb_agg(jsonb_build_object('id', stage, 'total', total)), '[]') from (
      select r.documentation_stage_id as stage, count(*) as total from public.checklist_requirements r join visible v on v.id = r.project_id group by 1) t))
$$;

/* Read policies. There are deliberately no write policies. `(select ...)` runs the check once per query, not per row. */
create policy "own profile, or the employee list" on public.profiles for select to authenticated
  using (id = (select private.me()) or (select private.has_perm('employee.view')));
create policy "the permission matrix" on public.role_permissions for select to authenticated
  using ((select private.has_perm('permission.manage')));
create policy "clients" on public.clients for select to authenticated using (private.can_view_client(id));
create policy "fiscal years of visible clients" on public.fiscal_years for select to authenticated using (private.can_view_client(client_id));
create policy "managed and assigned projects" on public.projects for select to authenticated
  using (id = any ((select private.visible_project_ids())::uuid[]));
create policy "stages of visible projects" on public.documentation_stages for select to authenticated
  using (project_id = any ((select private.visible_project_ids())::uuid[]));
create policy "team of visible projects" on public.employee_assignments for select to authenticated
  using (project_id = any ((select private.visible_project_ids())::uuid[]));
create policy "ideas" on public.project_ideas for select to authenticated using (private.can_view_idea(id));
create policy "granted checklist entries" on public.checklist_requirements for select to authenticated
  using ((select private.reads_everything()) or (project_id = any ((select private.visible_project_ids())::uuid[]) and private.can_view_requirement(id)));
create policy "documents of visible owners" on public.documents for select to authenticated
  using ((select private.reads_everything()) or private.document_can(entity_type, entity_id, 'view'));
create policy "versions of visible documents" on public.document_versions for select to authenticated
  using ((select private.reads_everything()) or private.version_can(id, 'view'));
create policy "notes" on public.notes for select to authenticated using (private.can_view_note(id));
create policy "activity" on public.activity_logs for select to authenticated
  using ((select private.has_perm('activity.view')) and private.can_view_activity(entity_type, entity_id, client_id, project_id, requirement_id));

grant select on public.profiles, public.role_permissions, public.clients, public.fiscal_years, public.projects, public.documentation_stages,
  public.employee_assignments, public.project_ideas, public.checklist_requirements, public.documents, public.document_versions,
  public.notes, public.activity_logs to authenticated;

/* API for reading */
create function public.get_access() returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.access()
$$;

/*
 * Several tables in one consistent read. SECURITY INVOKER: the policies above decide which rows come back.
 * With p_project_id, tables that belong to a project are limited to that one.
 */
create function public.read_data(p_tables text[], p_project_id uuid default null) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  t text;
  rows jsonb;
  tables jsonb := '{}';
  filter text;
begin
  if private.me() is null then
    raise exception 'Your session has ended. Sign in again.' using detail = '{"code":"UNAUTHENTICATED"}';
  end if;
  foreach t in array p_tables loop
    if t <> all (array['profiles', 'role_permissions', 'clients', 'fiscal_years', 'projects', 'documentation_stages', 'employee_assignments',
      'project_ideas', 'checklist_requirements', 'documents', 'document_versions', 'notes', 'activity_logs']) then
      raise exception 'Unknown table.';
    end if;
    filter := case
      when p_project_id is null then ''
      when t in ('documentation_stages', 'employee_assignments', 'checklist_requirements', 'documents', 'notes', 'activity_logs') then ' where project_id = $1'
      when t = 'document_versions' then ' where document_id in (select coalesce(source_document_id, id) from public.documents where project_id = $1)'
      else '' end;
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]'') from (select * from public.%I', t) || filter
      || case when t = 'activity_logs' then ' order by created_at desc limit 5000) t' else ') t' end into rows using p_project_id;
    tables := tables || jsonb_build_object(t, rows);
  end loop;
  return jsonb_build_object('access', private.access(), 'names', private.reference_names(), 'tables', tables);
end $$;

grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.me(), private.is_admin(), private.has_perm(text), private.sees_all(), private.reads_everything(),
  private.is_manager(uuid), private.visible_project_ids(), private.can_view_project(uuid), private.grants_project(uuid, text),
  private.grants_stage(uuid, text, text), private.can_edit_project(uuid), private.can_view_confidential(uuid), private.can_view_requirement(uuid),
  private.can_view_client(uuid), private.can_view_idea(uuid), private.can_view_notes(text, uuid), private.can_add_note(text, uuid),
  private.can_view_note(uuid), private.document_can(text, uuid, text), private.version_can(uuid, text),
  private.can_view_activity(text, uuid, uuid, uuid, uuid), private.access(), private.reference_names() to authenticated;
revoke all on function public.get_access(), public.read_data(text[], uuid) from public, anon;
grant execute on function public.get_access(), public.read_data(text[], uuid) to authenticated;
