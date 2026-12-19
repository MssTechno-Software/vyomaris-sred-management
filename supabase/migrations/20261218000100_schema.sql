-- Tables, constraints and fixed reference data.
-- Row level security is switched on here with no policies, so nothing is readable until the next migration.
-- The browser never gets INSERT, UPDATE or DELETE on any table: see 20261218000300_operations.sql.

create schema if not exists private;
revoke all on schema private from public;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 200),
  email text not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  phone text not null default '',
  job_title text not null default '',
  role_id text not null check (role_id in ('admin', 'manager', 'employee')),
  status text not null default 'active' check (status in ('active', 'inactive')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_key on public.profiles (lower(email));

-- Created by an authorised person, completed by the invite-person Edge Function.
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  data jsonb not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table public.permissions (id text primary key);

create table public.role_permissions (
  role_id text not null check (role_id in ('admin', 'manager', 'employee')),
  permission_id text not null references public.permissions (id),
  primary key (role_id, permission_id),
  -- Employees only ever see projects they are assigned to, whatever the permission matrix says.
  constraint employees_see_assigned_projects_only check (not (role_id = 'employee' and permission_id = 'project.viewAll')),
  -- Anyone who can edit the matrix can give themselves everything, so that stays with administrators.
  constraint only_admins_manage_permissions check (permission_id <> 'permission.manage' or role_id = 'admin')
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 300),
  business_number text not null default '',
  industry text not null default '',
  address text not null default '',
  contact_name text not null default '',
  contact_email text not null default '',
  contact_phone text not null default '',
  claim_preparer text not null default '',
  status text not null default 'potential' check (status in ('potential', 'active', 'done', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.fiscal_years (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  label text not null check (length(btrim(label)) between 1 and 100),
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date > start_date),
  unique (id, client_id)
);
create index on public.fiscal_years (client_id);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9][A-Z0-9-]{2,19}$'),
  client_id uuid not null references public.clients (id),
  fiscal_year_id uuid not null,
  manager_id uuid not null references public.profiles (id),
  name text not null check (length(btrim(name)) between 1 and 300),
  description text not null default '',
  objectives text not null default '',
  uncertainties text not null default '',
  technology_stack text not null default '',
  proposed_solution text not null default '',
  identification_code text not null default '',
  science_code text not null default '',
  stage text not null default 'clientOnboarding' check (stage in
    ('clientOnboarding', 'baPlanning', 'technicalArchitecture', 'applicationDevelopment', 'deploymentClosure')),
  start_date date not null,
  due_date date,
  completed_date date,
  continues_project_id uuid,
  idea_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (due_date > start_date),
  check (completed_date >= start_date),
  check (continues_project_id <> id),
  unique (id, client_id),
  foreign key (fiscal_year_id, client_id) references public.fiscal_years (id, client_id),
  foreign key (continues_project_id, client_id) references public.projects (id, client_id)
);
create unique index projects_code_key on public.projects (code);
create index on public.projects (client_id);
create index on public.projects (manager_id);

create table public.project_ideas (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id),
  submitted_by_id uuid not null references public.profiles (id),
  title text not null check (length(btrim(title)) between 1 and 300),
  description text not null,
  uncertainties text not null default '',
  research_possibilities text not null default '',
  status text not null default 'potential' check (status in ('potential', 'approved', 'rejected', 'converted')),
  decided_by_id uuid references public.profiles (id),
  decided_at timestamptz,
  project_id uuid references public.projects (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.project_ideas (client_id);
alter table public.projects add foreign key (idea_id) references public.project_ideas (id);

create table public.checklist_template (
  position int primary key,
  stage_key text not null,
  stage_position int not null,
  item_number int not null,
  title text not null,
  is_required boolean not null,
  is_confidential boolean not null,
  is_questionnaire boolean not null,
  is_link boolean not null
);

create table public.documentation_stages (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  key text not null,
  position int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, key),
  unique (id, project_id)
);

create table public.checklist_requirements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  documentation_stage_id uuid not null,
  item_number int not null,
  title text not null check (length(btrim(title)) between 1 and 500),
  description text not null default '',
  position int not null,
  is_required boolean not null default false,
  is_confidential boolean not null default false,
  is_questionnaire boolean not null default false,
  is_link boolean not null default false,
  is_not_applicable boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (documentation_stage_id, project_id) references public.documentation_stages (id, project_id)
);
create index on public.checklist_requirements (project_id);

create table public.employee_assignments (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects (id),
  user_id uuid not null references public.profiles (id),
  stage_permissions jsonb not null default '{}' check (jsonb_typeof(stage_permissions) = 'object'),
  project_permissions text[] not null default '{}',
  can_view_confidential boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (project_id, user_id)
);
create index on public.employee_assignments (user_id);

-- entity_type + entity_id say what a document hangs off. A reference has source_document_id and no versions of its own.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('requirement', 'client', 'idea', 'note', 'project')),
  entity_id uuid not null,
  client_id uuid references public.clients (id),
  project_id uuid references public.projects (id),
  source_document_id uuid references public.documents (id),
  kind text not null default 'file' check (kind in ('file', 'link')),
  category text not null default '',
  name text not null check (length(btrim(name)) between 1 and 500),
  description text not null default '',
  status text not null default 'uploaded' check (status in ('uploaded', 'reviewed', 'revisionRequired')),
  current_version_id uuid,
  review_comment text not null default '',
  reviewed_by_id uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.documents (entity_type, entity_id);
create index on public.documents (project_id);
create index on public.documents (source_document_id);

create table public.document_versions (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents (id),
  version_number int not null check (version_number > 0),
  file_name text not null,
  mime_type text not null default '',
  size_bytes bigint not null default 0,
  storage_key text unique,
  url text check (url ~* '^https?://[^\s]+$'),
  uploaded_by_id uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(storage_key, url) = 1),
  unique (document_id, version_number),
  unique (id, document_id)
);
alter table public.documents add foreign key (current_version_id, id) references public.document_versions (id, document_id);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('client', 'project', 'idea', 'requirement')),
  entity_id uuid not null,
  project_id uuid references public.projects (id),
  author_id uuid not null references public.profiles (id),
  body text not null check (length(btrim(body)) between 1 and 20000),
  visibility text not null default 'team' check (visibility in ('team', 'private')),
  is_pinned boolean not null default false,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notes (entity_type, entity_id);
create index on public.notes (project_id);

-- History outlives what it describes, so only the actor is a foreign key.
create table public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles (id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  client_id uuid,
  project_id uuid,
  requirement_id uuid,
  summary text not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now()
);
create index on public.activity_logs (project_id, created_at desc);
create index on public.activity_logs (created_at desc);

-- Files whose rows are gone. Lets the person who deleted them, and nobody else, remove the stored bytes.
create table public.deleted_files (
  storage_key text primary key,
  deleted_by uuid not null references public.profiles (id),
  deleted_at timestamptz not null default now()
);

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'clients', 'fiscal_years', 'projects', 'project_ideas', 'documentation_stages',
    'checklist_requirements', 'employee_assignments', 'documents', 'document_versions', 'notes'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
  end loop;
  foreach t in array array['profiles', 'invitations', 'permissions', 'role_permissions', 'clients', 'fiscal_years', 'projects',
    'project_ideas', 'checklist_template', 'documentation_stages', 'checklist_requirements', 'employee_assignments',
    'documents', 'document_versions', 'notes', 'activity_logs', 'deleted_files'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- Reference data. Mirrors src/config/permissions.js and src/config/documentation.js; tests fail if they drift apart.
insert into public.permissions (id) values
  ('client.view'),
  ('client.confidential'),
  ('client.manage'),
  ('client.delete'),
  ('fiscalYear.manage'),
  ('idea.view'),
  ('idea.submit'),
  ('idea.decide'),
  ('project.viewAll'),
  ('project.viewAssigned'),
  ('project.create'),
  ('project.edit'),
  ('project.editId'),
  ('project.changeStage'),
  ('project.assign'),
  ('document.upload'),
  ('document.download'),
  ('document.edit'),
  ('document.review'),
  ('document.delete'),
  ('document.history'),
  ('note.write'),
  ('activity.view'),
  ('employee.view'),
  ('employee.manage'),
  ('permission.manage');

insert into public.role_permissions (role_id, permission_id) values
  ('admin', 'client.view'),
  ('admin', 'client.confidential'),
  ('admin', 'client.manage'),
  ('admin', 'client.delete'),
  ('admin', 'fiscalYear.manage'),
  ('admin', 'idea.view'),
  ('admin', 'idea.submit'),
  ('admin', 'idea.decide'),
  ('admin', 'project.viewAll'),
  ('admin', 'project.viewAssigned'),
  ('admin', 'project.create'),
  ('admin', 'project.edit'),
  ('admin', 'project.editId'),
  ('admin', 'project.changeStage'),
  ('admin', 'project.assign'),
  ('admin', 'document.upload'),
  ('admin', 'document.download'),
  ('admin', 'document.edit'),
  ('admin', 'document.review'),
  ('admin', 'document.delete'),
  ('admin', 'document.history'),
  ('admin', 'note.write'),
  ('admin', 'activity.view'),
  ('admin', 'employee.view'),
  ('admin', 'employee.manage'),
  ('admin', 'permission.manage'),
  ('manager', 'project.viewAssigned'),
  ('manager', 'project.edit'),
  ('manager', 'project.changeStage'),
  ('manager', 'document.upload'),
  ('manager', 'document.download'),
  ('manager', 'document.edit'),
  ('manager', 'document.review'),
  ('manager', 'document.delete'),
  ('manager', 'note.write'),
  ('manager', 'activity.view'),
  ('employee', 'project.viewAssigned'),
  ('employee', 'project.edit'),
  ('employee', 'project.changeStage'),
  ('employee', 'document.upload'),
  ('employee', 'document.download'),
  ('employee', 'document.edit'),
  ('employee', 'document.review'),
  ('employee', 'document.delete'),
  ('employee', 'note.write');

insert into public.checklist_template
  (position, stage_key, stage_position, item_number, title, is_required, is_confidential, is_questionnaire, is_link) values
  (1, 'clientOnboarding', 1, 1, 'Client information', true, true, false, false),
  (2, 'clientOnboarding', 1, 2, 'Signed Memorandum of Understanding (MOU)', true, true, false, false),
  (3, 'clientOnboarding', 1, 2, 'Statement of Work (SOW)', true, true, false, false),
  (4, 'clientOnboarding', 1, 2, 'Client Services Agreement (CSA)', true, true, false, false),
  (5, 'clientOnboarding', 1, 2, 'Funding agreements', false, true, false, false),
  (6, 'clientOnboarding', 1, 2, 'Contractor or subcontractor agreements', false, true, false, false),
  (7, 'clientOnboarding', 1, 2, 'Collaboration agreements', false, true, false, false),
  (8, 'clientOnboarding', 1, 2, 'Amendments or change orders', false, true, false, false),
  (9, 'clientOnboarding', 1, 3, 'Timesheets and resource allocation', true, true, false, false),
  (10, 'clientOnboarding', 1, 3, 'Financial supporting records', false, true, false, false),
  (11, 'baPlanning', 2, 4, 'Project planning document', true, false, false, false),
  (12, 'baPlanning', 2, 4, 'Supporting planning records', false, false, false, false),
  (13, 'baPlanning', 2, 4, 'SR&ED Word questionnaire', true, false, true, false),
  (14, 'baPlanning', 2, 4, 'SR&ED Excel workbook', true, false, true, false),
  (15, 'technicalArchitecture', 3, 6, 'System architecture diagram', true, false, false, false),
  (16, 'technicalArchitecture', 3, 6, 'High-Level Design (HLD)', true, false, false, false),
  (17, 'technicalArchitecture', 3, 6, 'Low-Level Design (LLD)', true, false, false, false),
  (18, 'technicalArchitecture', 3, 6, 'Data flow diagram', true, false, false, false),
  (19, 'technicalArchitecture', 3, 6, 'Database schema and Entity Relationship Diagram (ERD)', true, false, false, false),
  (20, 'technicalArchitecture', 3, 6, 'API and integration architecture', true, false, false, false),
  (21, 'technicalArchitecture', 3, 6, 'Technical discussion notes or meeting minutes', false, false, false, false),
  (22, 'applicationDevelopment', 4, 8, 'GitHub repository link', true, false, false, true),
  (23, 'applicationDevelopment', 4, 8, 'Source code and version history', true, false, false, false),
  (24, 'applicationDevelopment', 4, 8, 'Git commit history', true, false, false, false),
  (25, 'applicationDevelopment', 4, 8, 'Jira development tickets', true, false, false, false),
  (26, 'applicationDevelopment', 4, 8, 'README', true, false, false, false),
  (27, 'applicationDevelopment', 4, 8, 'Debugging or error logs', true, false, false, false),
  (28, 'applicationDevelopment', 4, 8, 'CI/CD execution logs', true, false, false, false),
  (29, 'applicationDevelopment', 4, 8, 'Experimental code and unsuccessful implementations', true, false, false, false),
  (30, 'applicationDevelopment', 4, 9, 'Test cases', true, false, false, false),
  (31, 'applicationDevelopment', 4, 9, 'Test data and datasets', true, false, false, false),
  (32, 'applicationDevelopment', 4, 9, 'Test execution logs, results and analysis', true, false, false, false),
  (33, 'applicationDevelopment', 4, 9, 'Performance benchmarking reports', true, false, false, false),
  (34, 'applicationDevelopment', 4, 9, 'Failed attempts and observations', true, false, false, false),
  (35, 'applicationDevelopment', 4, 9, 'Before-and-after performance comparisons', true, false, false, false),
  (36, 'applicationDevelopment', 4, 9, 'Technical findings and conclusions', true, false, false, false),
  (37, 'deploymentClosure', 5, 10, 'UAT deployment link', true, false, false, true),
  (38, 'deploymentClosure', 5, 10, 'Production deployment link', true, false, false, true),
  (39, 'deploymentClosure', 5, 10, 'Deployment history', true, false, false, false),
  (40, 'deploymentClosure', 5, 10, 'Release notes', true, false, false, false),
  (41, 'deploymentClosure', 5, 10, 'Client UAT feedback and sign-off', true, false, false, false);
