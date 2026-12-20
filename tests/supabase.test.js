/**
 * The Supabase mode, against a real Postgres with the real migrations: first the raw API surface a hostile browser
 * could reach, then the app's own services on top of it. Nothing here contacts the hosted project.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, DOCUMENTATION_STAGES, PERMISSIONS, STAGE } from '@/config';
import { startPostgres } from './support/postgres';
import { createFakeSupabase } from './support/supabase';

const holder = vi.hoisted(() => ({ client: null }));
vi.mock('@/lib/supabase', () => ({ get supabase() { return holder.client; } }));

const CONTRIBUTE = ['view', 'upload', 'edit', 'download'];
const pdf = (name = 'report.pdf', type = 'application/pdf') => new File(['content'], name, { type });
const TABLES = ['profiles', 'invitations', 'permissions', 'role_permissions', 'clients', 'fiscal_years', 'projects', 'project_ideas', 'checklist_template',
  'documentation_stages', 'checklist_requirements', 'employee_assignments', 'documents', 'document_versions', 'notes', 'activity_logs', 'deleted_files'];

let database; let fake; let s;
/** Fictional people and records, set up once. `ids` holds what the tests refer to. */
const ids = {};
const good = (result) => { if (!result.ok) throw new Error(JSON.stringify(result.error)); return result.data; };
const as = (person) => fake.become(ids[person]);
const code = async (promise) => (await promise).error?.code;
const sql = (person, text, params) => database.asUser(ids[person], text, params);
const visible = async (person, table) => (await sql(person, `select * from public.${table}`));
const rpcError = (person, name, args) => database.rpc('authenticated', ids[person], name, args).then(() => null, (error) => JSON.parse(error.detail ?? '{}').code ?? error.code);
const entries = async (projectId) => good(await s.checklistService.getChecklist(projectId)).flatMap((stage) => stage.requirements);
const entry = async (projectId, title) => (await entries(projectId)).find((item) => item.title === title);

beforeAll(async () => {
  database = await startPostgres();
  fake = createFakeSupabase(database);
  holder.client = fake.client;
  vi.stubEnv('VITE_DEMO_MODE', 'false');
  vi.resetModules();
  s = await import('@/services');

  ids.admin = await database.addSignIn('admin@example.test');
  await database.pg.query("select private.bootstrap_first_admin('admin@example.test', 'Ada Admin', 'Director')");
  as('admin');
  for (const [key, name, roleId] of [['manager', 'Max Manager', 'manager'], ['other', 'Olga Other', 'manager'], ['employee', 'Emil Employee', 'employee'], ['outsider', 'Uma Unassigned', 'employee']]) {
    ids[key] = good(await s.employeeService.createEmployee({ name, email: `${key}@example.test`, jobTitle: 'Tester', roleId, status: 'active' })).id;
  }
  ids.stranger = await database.addSignIn('stranger@example.test'); // a sign-in without a profile
  for (const key of ['A', 'B']) {
    const client = good(await s.clientService.createClient({ name: `Client ${key}`, businessNumber: `BN-${key}`, contactEmail: `c@${key}.test` }));
    const year = good(await s.fiscalYearService.createFiscalYear({ clientId: client.id, label: `FY ${key}`, startDate: '2030-01-01', endDate: '2030-12-31' }));
    ids[`client${key}`] = client.id;
    ids[`year${key}`] = year.id;
    ids[`project${key}`] = good(await s.projectService.createProject({
      name: `Project ${key}`, clientId: client.id, fiscalYearId: year.id, managerId: key === 'A' ? ids.manager : ids.other, startDate: '2030-01-01',
    })).id;
    good(await s.notesService.createNote('project', ids[`project${key}`], { body: `Team note ${key}`, visibility: 'team' }));
    good(await s.notesService.createNote('project', ids[`project${key}`], { body: `Private note ${key}`, visibility: 'private' }));
    good(await s.documentService.addLink((await entry(ids[`project${key}`], 'GitHub repository link')).id, { name: `Repo ${key}`, url: 'https://example.com/x' }));
    good(await s.documentService.uploadAttachment('client', client.id, [pdf(`agreement-${key}.pdf`)]));
  }
  good(await s.projectService.assignEmployee(ids.projectA, {
    userId: ids.employee, stagePermissions: { [STAGE.DEVELOPMENT]: CONTRIBUTE, [STAGE.CLOSURE]: ['view'] }, projectPermissions: ['viewNotes', 'addNotes', 'editProject'],
  }));
}, 60_000);

beforeEach(() => { fake.become(null); });

describe('reference data matches the app', () => {
  it('has the same permissions, default grants and checklist', async () => {
    const rows = async (text) => (await database.pg.query(text)).rows;
    expect((await rows('select id from permissions')).map((row) => row.id).sort()).toEqual(PERMISSIONS.map((item) => item.id).sort());
    const grants = (await rows('select role_id, permission_id from role_permissions')).map((row) => `${row.role_id}:${row.permission_id}`).sort();
    expect(grants).toEqual(Object.entries(DEFAULT_ROLE_PERMISSIONS).flatMap(([role, list]) => list.map((id) => `${role}:${id}`)).sort());
    expect((await rows('select stage_key, item_number, title, is_required, is_confidential, is_questionnaire, is_link from checklist_template order by position')).map(Object.values))
      .toEqual(DOCUMENTATION_STAGES.flatMap((stage) => stage.items.flatMap((item) => item.requirements.map((r) =>
        [stage.key, item.number, r.title, r.isRequired, Boolean(r.isConfidential), Boolean(r.isQuestionnaire), Boolean(r.isLink)]))));
  });
});

describe('the raw API surface', () => {
  it('has row level security on every table', async () => {
    const { rows } = await database.pg.query("select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'");
    expect(rows.map((row) => row.relname).sort()).toEqual([...TABLES].sort());
    expect(rows.every((row) => row.relrowsecurity)).toBe(true);
  });
  it('gives visitors nothing at all', async () => {
    for (const table of TABLES) await expect(database.asAnon(`select * from public.${table}`)).rejects.toThrow(/permission denied/);
    const { rows } = await database.pg.query("select p.oid::regprocedure::text as f from pg_proc p where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')");
    expect(rows).toEqual([]);
  });
  it('accepts no direct writes, even from an administrator', async () => {
    for (const table of TABLES) {
      const { rows: [can] } = await database.pg.query(`select has_table_privilege('authenticated', 'public.${table}', 'insert') i, has_table_privilege('authenticated', 'public.${table}', 'update') u,
        has_table_privilege('authenticated', 'public.${table}', 'delete') d, has_table_privilege('authenticated', 'public.${table}', 'truncate') t`);
      expect(can).toEqual({ i: false, u: false, d: false, t: false });
    }
    await expect(sql('admin', "update public.profiles set role_id = 'admin'")).rejects.toThrow(/permission denied/);
  });
  it('opens no internal function, including the bootstrap, to signed-in people', async () => {
    await expect(sql('employee', "select private.bootstrap_first_admin('employee@example.test', 'x')")).rejects.toThrow(/permission denied/);
    await expect(sql('employee', 'select public.complete_invitation(gen_random_uuid(), gen_random_uuid())')).rejects.toThrow(/permission denied/);
    await expect(sql('employee', "select private.log('x', 'x', null, 'x')")).rejects.toThrow(/permission denied/);
  });
  it('gives a sign-in without a profile nothing, since public sign-up may be open', async () => {
    for (const table of ['profiles', 'clients', 'projects', 'documents', 'notes', 'activity_logs']) expect(await visible('stranger', table)).toEqual([]);
    expect(await database.rpc('authenticated', ids.stranger, 'get_access')).toBeNull();
    expect(await rpcError('stranger', 'read_data', { p_tables: ['projects'] })).toBe('UNAUTHENTICATED');
    expect(await rpcError('stranger', 'create_invitation', { p_data: { name: 'x', email: 'x@x.test', jobTitle: 'x', roleId: 'admin' } })).toBe('UNAUTHENTICATED');
  });
});

describe('assigned and unassigned projects', () => {
  it('shows administrators every project, and everyone else only their own', async () => {
    const seen = async (person) => (await visible(person, 'projects')).map((row) => row.name).sort();
    expect(await seen('admin')).toEqual(['Project A', 'Project B']);
    expect(await seen('manager')).toEqual(['Project A']);
    expect(await seen('employee')).toEqual(['Project A']);
    expect(await seen('outsider')).toEqual([]);
  });
  it('keeps every project-related row inside that boundary', async () => {
    for (const person of ['employee', 'manager']) {
      for (const table of ['documentation_stages', 'employee_assignments', 'checklist_requirements', 'documents', 'notes', 'activity_logs']) {
        expect((await visible(person, table)).filter((row) => row.project_id !== ids.projectA), `${person} ${table}`).toEqual([]);
      }
    }
    for (const table of TABLES.filter((name) => !['invitations', 'permissions', 'checklist_template', 'deleted_files', 'profiles'].includes(name))) {
      expect(await visible('outsider', table), table).toEqual([]);
    }
    expect((await visible('outsider', 'profiles')).map((row) => row.id)).toEqual([ids.outsider]);
  });
  it('lets an assigned employee update, and an unassigned one not', async () => {
    const edit = { p_id: ids.projectA, p_data: { objectives: 'Changed' } };
    expect(await rpcError('employee', 'update_project', edit)).toBeNull();
    expect(await rpcError('outsider', 'update_project', edit)).toBe('NOT_FOUND');
    expect(await rpcError('employee', 'update_project', { ...edit, p_id: ids.projectB })).toBe('NOT_FOUND');
    as('admin');
    const other = await entry(ids.projectB, 'README');
    for (const [name, args] of [
      ['update_project_stage', { p_id: ids.projectB, p_stage: STAGE.CLOSURE }], ['update_requirement', { p_id: other.id, p_data: { title: 'x' } }],
      ['update_requirement_status', { p_id: other.id, p_status: 'notApplicable' }], ['add_link', { p_requirement_id: other.id, p_data: { name: 'x', url: 'https://x.test' } }],
      ['create_note', { p_entity_type: 'project', p_entity_id: ids.projectB, p_body: 'x' }], ['delete_requirement', { p_id: other.id }],
    ]) expect(await rpcError('employee', name, args), name).toBe('NOT_FOUND');
  });
  it('answers the same for a project that is not theirs and one that does not exist', async () => {
    const message = (id) => database.rpc('authenticated', ids.employee, 'update_project', { p_id: id, p_data: {} }).catch((error) => error.message);
    expect(await message(ids.projectB)).toBe(await message(crypto.randomUUID()));
  });
  it('ends access as soon as someone is unassigned, including to their own notes', async () => {
    as('admin');
    good(await s.projectService.assignEmployee(ids.projectB, { userId: ids.outsider, stagePermissions: {}, projectPermissions: ['viewNotes', 'addNotes'] }));
    as('outsider');
    const note = good(await s.notesService.createNote('project', ids.projectB, { body: 'Mine', visibility: 'team' }));
    expect(good(await s.notesService.updateNote(note.id, { body: 'Mine, edited' })).body).toBe('Mine, edited');
    as('admin');
    good(await s.projectService.unassignEmployee(ids.projectB, ids.outsider));
    expect(await visible('outsider', 'projects')).toEqual([]);
    expect(await rpcError('outsider', 'update_note', { p_id: note.id, p_body: 'Still here' })).toBe('NOT_FOUND');
    expect(await rpcError('outsider', 'delete_note', { p_id: note.id })).toBe('NOT_FOUND');
  });
  it('ends access as soon as someone is deactivated', async () => {
    as('admin');
    good(await s.employeeService.updateEmployee(ids.employee, { status: 'inactive' }));
    expect(await visible('employee', 'projects')).toEqual([]);
    expect(await database.rpc('authenticated', ids.employee, 'get_access')).toBeNull();
    expect(await rpcError('employee', 'update_project', { p_id: ids.projectA, p_data: {} })).toBe('UNAUTHENTICATED');
    good(await s.employeeService.updateEmployee(ids.employee, { status: 'active' }));
  });
});

describe('limits inside an assigned project', () => {
  it('follows the grants for each stage', async () => {
    as('employee');
    const list = await entries(ids.projectA);
    expect(new Set(list.map((item) => item.stageKey))).toEqual(new Set([STAGE.DEVELOPMENT, STAGE.CLOSURE]));
    const readOnly = list.find((item) => item.stageKey === STAGE.CLOSURE);
    expect(await code(s.documentService.uploadDocument(readOnly.id, [pdf()]))).toBe('FORBIDDEN');
    expect(await code(s.projectService.updateProjectStage(ids.projectA, STAGE.CLOSURE))).toBe('FORBIDDEN');
    expect(await code(s.checklistService.updateRequirementStatus(list[0].id, 'notApplicable'))).toBe('FORBIDDEN');
    expect(await code(s.projectService.assignEmployee(ids.projectA, { userId: ids.employee, stagePermissions: {}, canViewConfidential: true }))).toBe('FORBIDDEN');
    expect(await code(s.projectService.updateProject(ids.projectA, { managerId: ids.admin }))).toBe('FORBIDDEN');
    expect(await code(s.projectService.updateProject(ids.projectA, { code: 'MINE-1' }))).toBe('FORBIDDEN');
    expect(await code(s.projectService.createProject({ name: 'x', clientId: ids.clientA, fiscalYearId: ids.yearA, managerId: ids.manager, startDate: '2030-01-01' }))).toBe('FORBIDDEN');
  });
  it('gives managers and employees the client name only', async () => {
    for (const person of ['manager', 'employee']) {
      as(person);
      expect(await visible(person, 'clients')).toEqual([]);
      expect(await visible(person, 'fiscal_years')).toEqual([]);
      const project = good(await s.projectService.getProjectById(ids.projectA));
      expect(project.client).toEqual({ id: ids.clientA, name: 'Client A' });
      expect(project.fiscalYear).toEqual({ id: ids.yearA, label: 'FY A' });
      expect(await code(s.clientService.getClientById(ids.clientA))).toBe('FORBIDDEN');
      const raw = JSON.stringify(await database.rpc('authenticated', ids[person], 'read_data', { p_tables: ['clients', 'projects', 'profiles', 'documents', 'notes'] }));
      for (const secret of ['BN-A', 'c@A.test', 'Client B', 'Project B', 'agreement-A', 'admin@example.test']) expect(raw).not.toContain(secret);
    }
  });
  it('hides confidential entries until they are granted separately, but says that they exist', async () => {
    for (const person of ['manager', 'employee']) expect((await visible(person, 'checklist_requirements')).some((row) => row.is_confidential)).toBe(false);
    as('manager');
    const [onboarding] = good(await s.checklistService.getChecklist(ids.projectA));
    expect(onboarding).toMatchObject({ requirements: [], restrictedCount: 10 });

    as('admin');
    const grants = { userId: ids.outsider, stagePermissions: { [STAGE.ONBOARDING]: ['view'] }, projectPermissions: [] };
    good(await s.projectService.assignEmployee(ids.projectA, grants));
    expect(await visible('outsider', 'checklist_requirements')).toEqual([]);
    good(await s.projectService.assignEmployee(ids.projectA, { ...grants, canViewConfidential: true }));
    expect(await visible('outsider', 'checklist_requirements')).toHaveLength(10);
    good(await s.projectService.unassignEmployee(ids.projectA, ids.outsider));
  });
  it('shows private notes only to their author and administrators', async () => {
    const bodies = async (person) => (await visible(person, 'notes')).map((row) => row.body);
    expect(await bodies('employee')).toEqual(['Team note A']);
    expect(await bodies('manager')).toEqual(['Team note A']);
    expect(await bodies('admin')).toContain('Private note A');
  });
  it('does not hand out confidential access the giver lacks', async () => {
    as('admin');
    const { grants } = good(await s.permissionService.getPermissionMatrix());
    good(await s.permissionService.updatePermissionMatrix({ ...grants, manager: [...grants.manager, 'project.assign'] }));
    const args = { p_project_id: ids.projectA, p_user_id: ids.outsider, p_grants: { stagePermissions: { [STAGE.ONBOARDING]: ['view'] }, canViewConfidential: true } };
    expect(await rpcError('manager', 'assign_employee', args)).toBe('FORBIDDEN');
    expect(await rpcError('manager', 'assign_employee', { ...args, p_project_id: ids.projectB })).toBe('NOT_FOUND');
    as('admin');
    good(await s.permissionService.updatePermissionMatrix(grants));
  });
});

describe('administrators and people', () => {
  const person = (roleId, email) => ({ name: 'New Person', email, jobTitle: 'Tester', roleId, status: 'active' });
  it('lets administrators add another administrator, who then sees everything', async () => {
    as('admin');
    const second = good(await s.employeeService.createEmployee(person('admin', 'second@example.test')));
    expect(fake.emails).toContain('second@example.test');
    ids.second = second.id;
    expect(await visible('second', 'projects')).toHaveLength(2);
    good(await s.employeeService.updateEmployee(second.id, { status: 'inactive' }));
  });
  it('lets nobody else add people, change roles or edit permissions', async () => {
    for (const who of ['manager', 'employee', 'outsider']) {
      as(who);
      const before = fake.emails.length;
      expect(await code(s.employeeService.createEmployee(person('admin', 'sneaky@example.test')))).toBe('FORBIDDEN');
      expect(fake.emails).toHaveLength(before);
      expect(await code(s.employeeService.updateEmployee(ids[who], { roleId: 'admin' }))).toBe('FORBIDDEN');
      expect(await rpcError(who, 'update_role_permissions', { p_grants: { [who === 'manager' ? 'manager' : 'employee']: ['project.viewAll'] } })).toBe('FORBIDDEN');
    }
  });
  it('keeps administrator accounts with administrators, even when managers may manage people', async () => {
    as('admin');
    const { grants } = good(await s.permissionService.getPermissionMatrix());
    good(await s.permissionService.updatePermissionMatrix({ ...grants, manager: [...grants.manager, 'employee.manage', 'employee.view'] }));
    as('manager');
    good(await s.employeeService.createEmployee(person('employee', 'byManager@example.test')));
    expect(await code(s.employeeService.createEmployee(person('admin', 'sneaky@example.test')))).toBe('FORBIDDEN');
    expect(await code(s.employeeService.updateEmployee(ids.manager, { roleId: 'admin' }))).toBe('FORBIDDEN');
    expect(await code(s.employeeService.updateEmployee(ids.admin, { status: 'inactive' }))).toBe('FORBIDDEN');
    as('admin');
    good(await s.permissionService.updatePermissionMatrix(grants));
  });
  it('never lets the matrix show employees every project, or hand over the matrix', async () => {
    expect(await rpcError('admin', 'update_role_permissions', { p_grants: { employee: ['project.viewAll'] } })).toBe('VALIDATION');
    expect(await rpcError('admin', 'update_role_permissions', { p_grants: { manager: ['permission.manage'] } })).toBe('VALIDATION');
    await expect(database.pg.query("insert into role_permissions values ('employee', 'project.viewAll')")).rejects.toThrow(/employees_see_assigned/);
    expect(await rpcError('admin', 'update_role_permissions', { p_grants: { admin: DEFAULT_ROLE_PERMISSIONS.admin.filter((id) => id !== 'permission.manage') } })).toBeNull();
    expect((await database.rpc('authenticated', ids.admin, 'get_access')).permissions).toContain('permission.manage');
  });
  it('keeps one active administrator, and bootstraps only once', async () => {
    as('admin');
    expect(await code(s.employeeService.updateEmployee(ids.admin, { status: 'inactive' }))).toBe('CONFLICT');
    expect(await code(s.employeeService.updateEmployee(ids.admin, { roleId: 'employee' }))).toBe('CONFLICT');
    await expect(database.pg.query("select private.bootstrap_first_admin('stranger@example.test', 'x')")).rejects.toThrow(/already exists/);
  });
  it('rejects duplicate emails and cleans up when an existing sign-in is in the way', async () => {
    as('admin');
    expect((await s.employeeService.createEmployee(person('employee', 'EMPLOYEE@example.test'))).error.fields).toHaveProperty('email');
    expect((await s.employeeService.createEmployee(person('employee', 'stranger@example.test'))).error.fields).toHaveProperty('email');
    expect(await visible('stranger', 'profiles')).toEqual([]);
  });
});

describe('client information in Item 1', () => {
  it('turns complete when the boxes are saved, and back when one is cleared', async () => {
    as('admin');
    const read = async () => {
      const client = good(await s.clientService.getClientById(ids.clientB));
      const [year] = good(await s.fiscalYearService.getFiscalYears({ clientId: ids.clientB }));
      return { client, year, values: { ...client, label: year.label, startDate: year.startDate, endDate: year.endDate } };
    };
    const before = await read();
    expect((await entry(ids.projectB, 'Client information')).status).toBe('pending');
    good(await s.clientService.saveClientInformation(before.client, before.year, { ...before.values, contactName: 'Cora Contact', endDate: '2030-12-30' }));
    const after = await read();
    expect([after.client.contactName, after.client.businessNumber, after.year.endDate]).toEqual(['Cora Contact', 'BN-B', '2030-12-30']);
    expect((await entry(ids.projectB, 'Client information')).status).toBe('reviewed');
    expect(good(await s.projectService.getProjectById(ids.projectB)).progress.reviewed).toBe(1);
    good(await s.clientService.saveClientInformation(after.client, after.year, before.values));
    expect((await entry(ids.projectB, 'Client information')).status).toBe('pending');
  });
});

describe('signing in', () => {
  it('returns the person with their access, and refuses everyone without an active profile', async () => {
    fake.setPassword('employee@example.test', 'a long test phrase');
    fake.setPassword('stranger@example.test', 'a long test phrase');
    const access = good(await s.authService.login({ email: 'employee@example.test', password: 'a long test phrase' }));
    expect(access.user).toMatchObject({ roleId: 'employee', name: 'Emil Employee' });
    expect(access.assignments.map((item) => item.projectId)).toEqual([ids.projectA]);
    await s.authService.logout();
    expect((await s.authService.getCurrentAccess()).data).toBeNull();
    for (const attempt of [{ email: 'employee@example.test', password: 'wrong' }, { email: 'stranger@example.test', password: 'a long test phrase' }]) {
      expect(await code(s.authService.login(attempt))).toBe('UNAUTHENTICATED');
      expect((await s.authService.getCurrentAccess()).data).toBeNull();
    }
    expect((await s.authService.getDemoAccounts())).toEqual([]);
  });
  it('refuses data when signed out', async () => {
    expect(await code(s.projectService.getProjects())).toBe('UNAUTHENTICATED');
    expect(await code(s.clientService.createClient({ name: 'x' }))).toBe('UNAUTHENTICATED');
  });
});

describe('files', () => {
  const put = (who, key) => database.asUser(ids[who], "insert into storage.objects (bucket_id, name, owner_id, metadata) values ('documents', $1, $2, '{\"size\": 5}')", [key, ids[who]]);
  it('uploads, reviews, replaces and deletes, with history for administrators only', async () => {
    as('employee');
    const { id } = await entry(ids.projectA, 'Test cases');
    const [document] = good(await s.documentService.uploadDocument(id, [pdf('cases.pdf')]));
    const file = good(await s.downloadService.getVersionFile(document.id, document.currentVersionId));
    expect(file.fileName).toBe('cases.pdf');
    expect(await file.blob.text()).toBe('content');
    expect(await code(s.documentService.updateDocumentStatus(document.id, 'reviewed'))).toBe('FORBIDDEN');
    expect(await code(s.documentService.deleteDocument(document.id))).toBe('FORBIDDEN');
    as('manager');
    good(await s.documentService.updateDocumentStatus(document.id, 'revisionRequired', { comment: 'Sign it' }));
    as('employee');
    expect((await entry(ids.projectA, 'Test cases')).documents[0]).toMatchObject({ reviewComment: 'Sign it', reviewedBy: { name: 'Max Manager' } });
    const replaced = good(await s.documentService.replaceDocument(document.id, pdf('cases-2.pdf')));
    expect(replaced).toMatchObject({ status: 'uploaded', reviewComment: '' });
    expect((await visible('employee', 'document_versions')).filter((row) => row.document_id === document.id)).toHaveLength(1);
    expect(await code(s.downloadService.getVersionFile(document.id, document.currentVersionId))).toBe('NOT_FOUND');
    as('admin');
    expect(good(await s.documentService.getDocumentVersions(document.id))).toHaveLength(2);
    const before = fake.files.size;
    good(await s.documentService.deleteDocument(document.id));
    expect(fake.files.size).toBe(before - 2);
  });
  it('checks every storage path on the server', async () => {
    as('admin');
    const other = await entry(ids.projectB, 'README');
    const random = () => crypto.randomUUID();
    for (const key of [`requirement/${other.id}/${random()}`, `client/${ids.clientA}/${random()}`, `project/${ids.projectB}/${random()}`, `requirement/${random()}/${random()}`, 'anything.pdf', `../${random()}/${random()}`]) {
      await expect(put('employee', key), key).rejects.toThrow(/row-level security/);
    }
    const agreements = (await sql('admin', "select name from storage.objects where name like 'client/%'")).map((row) => row.name);
    expect(agreements).toHaveLength(2);
    for (const who of ['manager', 'employee', 'outsider', 'stranger']) expect((await sql(who, 'select name from storage.objects')).some((row) => agreements.includes(row.name)), who).toBe(false);
    expect(await sql('employee', 'delete from storage.objects returning name')).toEqual([]);
  });
  it('registers only the caller’s own upload, once, and for the entry it was uploaded to', async () => {
    as('employee');
    const a = await entry(ids.projectA, 'Test cases');
    const b = await entry(ids.projectA, 'README');
    const key = `requirement/${a.id}/${crypto.randomUUID()}`;
    await put('employee', key);
    const add = (who, entityId, name = 'x.pdf') => rpcError(who, 'add_document', { p_entity_type: 'requirement', p_entity_id: entityId, p_storage_key: key, p_file_name: name });
    expect(await add('manager', a.id)).toBe('CONFLICT');
    expect(await add('employee', b.id)).toBe('CONFLICT');
    expect(await add('employee', a.id, 'x.exe')).toBe('VALIDATION');
    expect(await add('employee', a.id)).toBeNull();
    expect(await add('employee', a.id)).toBe('CONFLICT');
  });
  it('never opens an upload as a web page, whatever type it claims', async () => {
    as('employee');
    const target = await entry(ids.projectA, 'README');
    const [document] = good(await s.documentService.uploadDocument(target.id, [pdf('notes.txt', 'text/html')]));
    expect(good(await s.downloadService.getVersionFile(document.id, document.currentVersionId)).blob.type).toBe('text/plain');
  });
  it('shares a referenced client document without opening the client', async () => {
    as('admin');
    const target = await entry(ids.projectA, 'README');
    const [agreement] = good(await s.documentService.getAttachments('client', ids.clientA));
    const reference = good(await s.documentService.referenceClientDocument(target.id, { documentId: agreement.id }));
    const [foreign] = good(await s.documentService.getAttachments('client', ids.clientB));
    expect(await code(s.documentService.referenceClientDocument(target.id, { documentId: foreign.id }))).toBe('CONFLICT');
    expect(await code(s.documentService.deleteDocument(agreement.id))).toBe('CONFLICT');
    as('employee');
    const seen = (await entry(ids.projectA, 'README')).documents.find((item) => item.id === reference.id);
    expect(seen).toMatchObject({ isReference: true, currentVersion: { fileName: 'agreement-A.pdf' } });
    expect((await s.downloadService.getVersionFile(reference.id, seen.currentVersion.id)).ok).toBe(true);
    expect(await code(s.documentService.getAttachments('client', ids.clientA))).toBe('FORBIDDEN');
    as('admin');
    good(await s.documentService.deleteDocument(reference.id));
  });
});

describe('the rest of the app on Supabase', () => {
  it('reads every screen for every role', async () => {
    for (const who of ['admin', 'manager', 'employee', 'outsider']) {
      as(who);
      const dashboard = good(await s.dashboardService.getDashboard());
      expect(dashboard.projects).toHaveLength({ admin: 2, manager: 1, employee: 1, outsider: 0 }[who]);
      good(await s.documentService.getAllDocuments());
      good(await s.projectIdeaService.getIdeas());
      const titles = good(await s.searchService.search('project')).find((group) => group.type === 'project')?.items.map((item) => item.title) ?? [];
      expect(titles.includes('Project B')).toBe(who === 'admin');
      expect(await code(s.activityService.getActivity())).toBe(['admin', 'manager'].includes(who) ? undefined : 'FORBIDDEN');
      expect(await code(s.employeeService.getEmployees())).toBe(who === 'admin' ? undefined : 'FORBIDDEN');
    }
    as('admin');
    expect((await s.downloadService.getBundle({ clientId: ids.clientA })).ok).toBe(true);
    expect((await s.downloadService.getChecklistReport(ids.projectA)).ok).toBe(true);
    expect(good(await s.activityService.getActivity({ projectId: ids.projectA })).every((item) => item.projectId === ids.projectA)).toBe(true);
    expect(await code(s.projectService.getProjectById('not-an-id'))).toBe('NOT_FOUND');
  });
  it('numbers projects, keeps IDs unique and fiscal years apart', async () => {
    as('admin');
    expect(good(await s.projectService.getNextProjectCode())).toBe('PRJ-0003');
    expect((await s.projectService.updateProject(ids.projectA, { code: 'prj-0002' })).error.fields).toHaveProperty('code');
    expect(await code(s.fiscalYearService.createFiscalYear({ clientId: ids.clientA, label: 'Overlap', startDate: '2030-06-01', endDate: '2031-05-31' }))).toBe('CONFLICT');
    expect((await s.projectService.updateProject(ids.projectA, { fiscalYearId: ids.yearB })).error.fields).toHaveProperty('fiscalYearId');
    expect((await s.projectService.updateProject(ids.projectA, { managerId: ids.outsider })).error.fields).toHaveProperty('managerId');
  });
  it('converts an idea once, privately, without copying files', async () => {
    as('admin');
    const idea = good(await s.projectIdeaService.createIdea({ clientId: ids.clientB, title: 'Idea', description: 'Text' }));
    good(await s.notesService.createNote('idea', idea.id, { body: 'Early talk', visibility: 'team' }));
    good(await s.documentService.uploadAttachment('idea', idea.id, [pdf('sketch.pdf')]));
    const draft = { clientId: '', name: 'From idea', fiscalYearId: ids.yearB, managerId: ids.other, startDate: '2030-02-01' };
    const project = good(await s.projectIdeaService.convertIdeaToProject(idea.id, draft));
    expect(await code(s.projectIdeaService.convertIdeaToProject(idea.id, draft))).toBe('CONFLICT');
    expect(good(await s.notesService.getNotes('project', project.id))).toMatchObject([{ body: 'Early talk', visibility: 'private' }]);
    as('other'); // the new project's manager
    const [file] = good(await s.documentService.getAttachments('project', project.id));
    expect((await s.downloadService.getVersionFile(file.id, file.currentVersion.id)).ok).toBe(true);
    expect(good(await s.notesService.getNotes('project', project.id))).toEqual([]);
  });
  it('edits the checklist and protects clients that have projects', async () => {
    as('admin');
    const stage = good(await s.checklistService.getChecklist(ids.projectA))[0];
    const added = good(await s.checklistService.createRequirement(stage.id, { title: 'Extra', itemNumber: 3 }));
    expect(added).toMatchObject({ isConfidential: true, itemNumber: 3, isRequired: false });
    good(await s.checklistService.updateRequirement(added.id, { title: 'Renamed' }));
    expect(good(await s.checklistService.updateRequirementStatus(added.id, 'notApplicable')).isNotApplicable).toBe(true);
    good(await s.checklistService.deleteRequirement(added.id));
    expect(await code(s.clientService.deleteClient(ids.clientA))).toBe('CONFLICT');
    const client = good(await s.clientService.createClient({ name: 'Short lived' }));
    good(await s.documentService.uploadAttachment('client', client.id, [pdf()]));
    const before = fake.files.size;
    good(await s.clientService.deleteClient(client.id));
    expect(fake.files.size).toBe(before - 1);
  });
});
