/**
 * The app against a real Postgres with the real migrations: first the raw API surface a hostile browser
 * could reach, then the app's own services on top of it. Nothing here contacts the hosted project.
 */
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { DEFAULT_ROLE_PERMISSIONS, DOCUMENTATION_STAGES, PERMISSIONS, QUESTIONNAIRE, QUESTIONS, STAGE, STAGE_BY_KEY, isProjectDetail } from '@/config';
import { countWords } from '@/domain/validation';
import { startPostgres } from './support/postgres';
import { createFakeSupabase } from './support/supabase';

const holder = vi.hoisted(() => ({ client: null }));
vi.mock('@/lib/supabase', () => ({ get supabase() { return holder.client; } }));

const CONTRIBUTE = ['view', 'upload', 'edit', 'download'];
const pdf = (name = 'report.pdf', type = 'application/pdf') => new File(['content'], name, { type });
const TABLES = ['profiles', 'invitations', 'permissions', 'role_permissions', 'clients', 'fiscal_years', 'projects', 'project_ideas', 'checklist_template',
  'documentation_stages', 'checklist_requirements', 'employee_assignments', 'documents', 'document_versions', 'notes', 'activity_logs', 'deleted_files', 'questionnaire_answers'];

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
    good(await s.clientService.saveClientInformation(before.client, before.year, { ...before.values, contactName: 'Cora Contact', contactPhone: '416-555-0100', endDate: '2030-12-30' }));
    const after = await read();
    expect([after.client.contactName, after.client.businessNumber, after.year.endDate]).toEqual(['Cora Contact', 'BN-B', '2030-12-30']);
    expect((await entry(ids.projectB, 'Client information')).status).toBe('reviewed');
    expect(good(await s.projectService.getProjectById(ids.projectB)).progress.reviewed).toBe(1);
    good(await s.clientService.saveClientInformation(after.client, after.year, before.values));
    expect((await entry(ids.projectB, 'Client information')).status).toBe('pending');
  });

  const details = (key) => ({
    name: `Onboarded ${key}`, businessNumber: `BN ${key}`, label: `FY ${key}`, startDate: '2031-04-01', endDate: '2032-03-31', contactName: `Contact ${key}`,
    contactEmail: `${key}@onboarded.test`, contactPhone: '+1 (416) 555-0100 x12', claimPreparer: `Preparer ${key}`, claimPreparerBusinessNumber: `PBN ${key}`, billingArrangement: `Hourly ${key}`,
  });
  /** What the tables really hold: one row per tax year of the client. */
  const stored = async (clientId) => (await database.pg.query(`select c.name, business_number as "businessNumber", label, start_date::text as "startDate", end_date::text as "endDate",
    contact_name as "contactName", contact_email as "contactEmail", contact_phone as "contactPhone", claim_preparer as "claimPreparer",
    claim_preparer_business_number as "claimPreparerBusinessNumber", billing_arrangement as "billingArrangement"
    from clients c left join fiscal_years y on y.client_id = c.id where c.id = $1`, [clientId])).rows;
  const projectFor = async (client) => {
    const [year] = good(await s.fiscalYearService.getFiscalYears({ clientId: client.id }));
    return good(await s.projectService.createProject({ name: client.name, clientId: client.id, fiscalYearId: year.id, managerId: ids.manager, startDate: '2031-04-01' }));
  };
  /** Leaves the shared records as the other tests expect them. */
  const remove = async (...projects) => {
    for (const project of projects) {
      for (const table of ['checklist_requirements', 'documentation_stages']) await database.pg.query(`delete from ${table} where project_id = $1`, [project.id]);
      await database.pg.query('delete from projects where id = $1', [project.id]);
      good(await s.clientService.deleteClient(project.clientId));
    }
  };

  it('keeps what onboarding collected, per client, and shows Item 1 as complete without asking again', async () => {
    as('admin');
    const projects = [];
    for (const key of ['one', 'two']) projects.push(await projectFor(good(await s.clientService.createClient({ ...details(key), status: 'active' }))));
    for (const [index, key] of ['one', 'two'].entries()) {
      expect(await stored(projects[index].clientId)).toEqual([details(key)]);
      expect((await entry(projects[index].id, 'Client information')).status).toBe('reviewed');
      expect(good(await s.projectService.getProjectById(projects[index].id)).progress.reviewed).toBe(1);
    }
    const client = good(await s.clientService.getClientById(projects[0].clientId));
    const [year] = good(await s.fiscalYearService.getFiscalYears({ clientId: client.id }));
    const changed = { ...details('one'), billingArrangement: 'Fixed fee', claimPreparerBusinessNumber: 'PBN new', label: 'FY changed' };
    good(await s.clientService.saveClientInformation(client, year, { ...client, ...changed }));
    expect(await stored(projects[0].clientId)).toEqual([changed]); // updated in place, no second record
    expect(await stored(projects[1].clientId)).toEqual([details('two')]);
    await remove(...projects);
  });
  it('stays pending until the missing details are saved, whatever files were uploaded', async () => {
    as('admin');
    const client = good(await s.clientService.createClient({ name: 'Partial', label: 'FY P', startDate: '2031-01-01', endDate: '2031-12-31' }));
    const project = await projectFor(client);
    const item = await entry(project.id, 'Client information');
    expect(item.status).toBe('pending');
    const [file] = good(await s.documentService.uploadDocument(item.id, [pdf('sheet.pdf')]));
    good(await s.documentService.updateDocumentStatus(file.id, 'reviewed'));
    expect((await entry(project.id, 'Client information')).status).toBe('pending');
    const [year] = good(await s.fiscalYearService.getFiscalYears({ clientId: client.id }));
    good(await s.clientService.saveClientInformation(client, year, { ...client, label: year.label, startDate: year.startDate, endDate: year.endDate, businessNumber: 'BN P', contactName: 'Pat', contactEmail: 'pat@p.test', contactPhone: '4165550100' }));
    expect((await entry(project.id, 'Client information')).status).toBe('reviewed');
    good(await s.documentService.deleteDocument(file.id));
    await remove(project);
  });
  it('saves everything or nothing, and checks on the server too', async () => {
    as('admin');
    const count = async () => (await database.pg.query('select count(*)::int as n from clients')).rows[0].n;
    const before = await count();
    expect((await s.clientService.createClient({ name: 'Half a year', label: 'FY' })).error.fields).toHaveProperty('startDate');
    expect(await rpcError('admin', 'save_client_information', { p_client_id: null, p_year_id: null, p_data: { name: 'Bad year', label: 'FY', startDate: '2031-01-02', endDate: '2031-01-01' } })).toBe('VALIDATION');
    expect(await count()).toBe(before);
    expect(await rpcError('admin', 'save_client_information', { p_client_id: ids.clientA, p_year_id: ids.yearB, p_data: { label: 'Not mine' } })).toBe('NOT_FOUND');
    expect(await rpcError('admin', 'save_client_information', { p_client_id: ids.clientA, p_year_id: null, p_data: { contactPhone: 'call me' } })).toBe('VALIDATION');
    for (const person of ['manager', 'employee', 'outsider']) {
      expect(await rpcError(person, 'save_client_information', { p_client_id: ids.clientA, p_year_id: ids.yearA, p_data: { label: 'x', name: 'x' } }), person).toBe('FORBIDDEN');
    }
    expect((await stored(ids.clientA))[0]).toMatchObject({ name: 'Client A', label: 'FY A' });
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

describe('the SR&ED Word questionnaire', () => {
  const WORD = 'SR&ED Word questionnaire';
  const EXCEL = 'SR&ED Excel workbook';
  const open = async (key) => good(await s.questionnaireService.getQuestionnaire(ids[key]));
  const save = (key, texts, was = {}) => s.questionnaireService.saveAnswers(ids[key], Object.fromEntries(Object.entries(texts).map(([name, answer]) => [name, { was: was[name] ?? '', answer }])));
  const rows = async (key) => (await database.pg.query('select question_key, answer from questionnaire_answers where project_id = $1 order by 1', [ids[key]])).rows;
  const raw = (key, change) => ({ p_project_id: ids[key], p_answers: change });
  const one = { 'goal.objectives': { was: '', answer: 'x' } };

  const wordsOf = (count, word = 'word') => Array(count).fill(word).join(' ');

  it('has the same questions and word limits in the app and the database', async () => {
    const { rows: [{ rule }] } = await database.pg.query("select pg_get_constraintdef(oid) as rule from pg_constraint where conrelid = 'questionnaire_answers'::regclass and pg_get_constraintdef(oid) like '%question_key%goal%'");
    const accepted = [...rule.matchAll(/'([a-zA-Z]+\.[a-zA-Z]+)'/g)].map((match) => match[1]);
    expect(accepted).toEqual(expect.arrayContaining(QUESTIONS.map(({ key }) => key).filter((key) => !isProjectDetail(key))));
    expect(QUESTIONNAIRE.map(({ questions }) => questions.length)).toEqual([8, 8, 8]);
    expect(new Set(QUESTIONS.map(({ key }) => key)).size).toBe(24);
    expect(QUESTIONNAIRE.map(({ questions }) => questions.map(({ maxWords }) => maxWords ?? null))).toEqual([Array(8).fill(null), [1000, 1000, 1000, 1000, 1000, 350, 700, 350], Array(8).fill(1000)]);
    expect(QUESTIONS.filter(({ craLine }) => craLine).map(({ craLine, maxWords }) => [craLine, maxWords])).toEqual([[242, 350], [244, 700], [246, 350]]);
    expect(QUESTIONNAIRE[2].questions.every(({ isOptional }) => isOptional)).toBe(true);
    for (const { key, maxWords } of QUESTIONS) expect((await database.pg.query('select private.answer_word_limit($1) as n', [key])).rows[0].n, key).toBe(maxWords ?? null);
  });
  it('counts words the same way in the app and the database', async () => {
    for (const [text, count] of [['', 0], ['   ', 0], ['one', 1], ['  two   words  ', 2], ['a\n\n b\tc', 3], ['non\u00a0breaking\u2003space\u3000s', 4], ['state-of-the-art, “quoted” — 50%', 4], ['été 😀 x', 3]]) {
      expect(countWords(text), JSON.stringify(text)).toBe(count);
      expect((await database.pg.query('select private.count_words($1) as n', [text])).rows[0].n, JSON.stringify(text)).toBe(count);
    }
  });
  it('accepts exactly the limit and refuses one word more, in the app and on the server, keeping what was saved', async () => {
    as('admin');
    for (const { key, maxWords } of QUESTIONS.filter((question) => question.maxWords)) {
      const full = wordsOf(maxWords);
      expect(good(await save('projectA', { [key]: full })).saved[key], key).toBe(full);
      const over = { [key]: `${full} extra` };
      expect((await save('projectA', over, { [key]: full })).error.fields[key], key).toContain('remove 1 word ');
      expect(await rpcError('admin', 'save_questionnaire_answers', raw('projectA', { [key]: { was: full, answer: over[key] } })), key).toBe('VALIDATION');
      expect((await open('projectA')).answers[key], key).toBe(full);
      good(await save('projectA', { [key]: '' }, { [key]: full }));
    }
    await database.pg.query('delete from questionnaire_answers where project_id = $1', [ids.projectA]);
  });
  it('saves the short answers to the project and its tax year, and checks the dates together', async () => {
    as('admin');
    const before = (await open('projectA')).answers;
    expect(before).toMatchObject({ 'project.taxYearStart': '2030-01-01', 'project.taxYearEnd': '2030-12-31', 'project.startDate': '2030-01-01', 'project.completionDate': '', 'claim.previouslyClaimed': '' });
    const texts = { 'project.identificationCode': 'ID-7', 'project.taxYearStart': '2031-02-01', 'project.taxYearEnd': '2032-01-31', 'project.startDate': '2031-03-01', 'project.completionDate': '2031-09-30', 'claim.previouslyClaimed': 'Yes', 'project.scienceCode': '2.02.09' };
    const original = Object.fromEntries(Object.keys(texts).map((key) => [key, before[key]]));
    good(await save('projectA', texts, before)); // the new start is after the old end, so they only fit together
    expect((await open('projectA')).answers).toMatchObject(texts);
    expect(good(await s.projectService.getProjectById(ids.projectA))).toMatchObject({ startDate: '2031-03-01', dueDate: '2031-09-30', completedDate: null, identificationCode: 'ID-7' });

    expect((await save('projectA', { 'project.completionDate': '2031-03-01' }, texts)).error.fields).toHaveProperty(['project.completionDate']);
    expect((await save('projectA', { 'project.startDate': '2032-03-01' }, texts)).error.fields).toHaveProperty(['project.startDate']);
    expect((await save('projectA', { 'project.taxYearEnd': '2031-01-01' }, texts)).error.fields).toHaveProperty(['project.taxYearEnd']);
    expect((await save('projectA', { 'project.startDate': '0203-01-01', 'project.taxYearStart': '', 'claim.previouslyClaimed': 'Maybe' }, texts)).error.fields).toEqual({ 'project.startDate': expect.any(String), 'project.taxYearStart': 'Choose a date.', 'claim.previouslyClaimed': expect.any(String) });
    for (const change of [{ 'claim.previouslyClaimed': 'Maybe' }, { 'project.startDate': '' }, { 'project.startDate': 'soon' }, { 'project.taxYearEnd': '2031-02-30' }]) {
      const [[key, answer]] = Object.entries(change);
      expect(await rpcError('admin', 'save_questionnaire_answers', raw('projectA', { [key]: { was: texts[key], answer } })), answer).toBe('VALIDATION');
    }
    const other = good(await s.fiscalYearService.createFiscalYear({ clientId: ids.clientA, label: 'FY next', startDate: '2033-01-01', endDate: '2033-12-31' }));
    expect((await save('projectA', { 'project.taxYearEnd': '2033-02-01' }, texts)).error.fields['project.taxYearEnd']).toContain('overlap with FY next');
    await database.pg.query('delete from fiscal_years where id = $1', [other.id]);

    good(await s.projectService.updateProject(ids.projectA, { completedDate: '2031-08-01' })); // finished: the actual date is the answer
    expect((await open('projectA')).answers['project.completionDate']).toBe('2031-08-01');
    good(await save('projectA', { 'project.completionDate': '2031-08-02' }, { 'project.completionDate': '2031-08-01' }));
    expect(good(await s.projectService.getProjectById(ids.projectA))).toMatchObject({ completedDate: '2031-08-02', dueDate: '2031-09-30' });
    good(await s.projectService.updateProject(ids.projectA, { completedDate: null }));

    as('manager'); // may edit the project, but not the client's fiscal years
    expect((await open('projectA')).answers['project.taxYearStart']).toBe('2031-02-01');
    expect(await code(save('projectA', { 'project.taxYearStart': '2031-02-02' }, texts))).toBe('FORBIDDEN');
    good(await save('projectA', { 'project.completionDate': '' }, texts));
    as('admin');
    good(await save('projectA', original, { ...texts, 'project.completionDate': '' }));
    await database.pg.query('delete from questionnaire_answers where project_id = $1', [ids.projectA]);
  });
  it('keeps answers with their paragraphs, per project, one row per question, and updates them in place', async () => {
    as('admin');
    const text = 'First line\nSecond line\n\n  Indented paragraph — “quotes” & <tags> 😀';
    expect(good(await save('projectA', { 'goal.objectives': `  ${text.replaceAll('\n', '\r\n')}\u0000  `, 'project.overview': 'An overview' })).saved['goal.objectives']).toBe(text);
    expect((await open('projectA')).answers).toMatchObject({ 'goal.objectives': text, 'project.overview': 'An overview', 'project.name': 'Project A', 'conclusions.state': '' });
    expect((await open('projectB')).answers).toMatchObject({ 'goal.objectives': '', 'project.overview': '' });
    expect((await open('projectA')).project.fiscalYear.label).toBe('FY A');
    good(await save('projectA', { 'goal.objectives': 'Edited' }, { 'goal.objectives': text }));
    expect(await rows('projectA')).toEqual([{ question_key: 'goal.objectives', answer: 'Edited' }]);
    const long = 'A long paragraph. '.repeat(333).trim();
    good(await save('projectA', { 'approaches.hypotheses': long }));
    expect((await open('projectA')).answers['approaches.hypotheses']).toBe(long);
  });
  it('never overwrites an answer somebody else changed in the meantime', async () => {
    as('manager');
    const { conflicts, saved } = good(await save('projectA', { 'goal.objectives': 'Old view', 'challenges.limitations': 'Fine' }));
    expect(conflicts).toEqual({ 'goal.objectives': { answer: 'Edited', editedBy: 'Ada Admin' } });
    expect(saved).toEqual({ 'challenges.limitations': 'Fine' });
    expect((await open('projectA')).answers).toMatchObject({ 'goal.objectives': 'Edited', 'challenges.limitations': 'Fine' });
    expect(good(await save('projectA', { 'goal.objectives': 'Edited' })).conflicts).toEqual({}); // the same text is not a conflict
    good(await save('projectA', { 'goal.objectives': 'Agreed' }, { 'goal.objectives': 'Edited' }));
    expect((await rows('projectA')).filter((row) => row.question_key === 'goal.objectives')).toEqual([{ question_key: 'goal.objectives', answer: 'Agreed' }]);
  });
  it('checks answers on the server too', async () => {
    for (const change of [{ 'no.question': { was: '', answer: 'x' } }, { 'project.code': { was: '', answer: 'x' } }, { 'goal.objectives': 'x' }, { 'goal.objectives': { was: '', answer: null } }, [], null,
      { 'goal.objectives': { was: '', answer: 'x'.repeat(50_001) } }, { 'project.name': { was: 'Project A', answer: ' ' } }, { 'project.scienceCode': { was: '', answer: 'x'.repeat(301) } }]) {
      expect(await rpcError('admin', 'save_questionnaire_answers', raw('projectA', change)), JSON.stringify(change)?.slice(0, 60)).toBe('VALIDATION');
    }
    as('admin');
    expect((await save('projectA', { 'conclusions.state': 'x'.repeat(50_001), 'project.name': '' })).error.fields).toEqual({ 'conclusions.state': expect.any(String), 'project.name': 'Enter the project name.' });
  });
  it('follows the questionnaire permissions of the project', async () => {
    const stagePermissions = { [STAGE.DEVELOPMENT]: CONTRIBUTE, [STAGE.CLOSURE]: ['view'] };
    const grant = async (projectPermissions, extra = {}) => { as('admin'); good(await s.projectService.assignEmployee(ids.projectA, { userId: ids.employee, stagePermissions: { ...stagePermissions, ...extra }, projectPermissions })); as('employee'); };
    const ask = (key, change = one) => rpcError('employee', 'save_questionnaire_answers', raw(key, change));

    await grant(['editProject']); // on the project, but not on the questionnaire
    expect(await visible('employee', 'questionnaire_answers')).toEqual([]);
    expect(await ask('projectA')).toBe('NOT_FOUND');
    expect(await code(s.questionnaireService.getQuestionnaire(ids.projectA))).toBe('NOT_FOUND');
    expect(await ask('projectB')).toBe('NOT_FOUND');
    expect(await rpcError('outsider', 'save_questionnaire_answers', raw('projectA', one))).toBe('NOT_FOUND');
    expect(await rpcError('stranger', 'save_questionnaire_answers', raw('projectA', one))).toBe('UNAUTHENTICATED');

    await grant(['viewQuestionnaire']);
    expect((await open('projectA')).answers['goal.objectives']).toBe('Agreed');
    expect(new Set((await visible('employee', 'questionnaire_answers')).map((row) => row.project_id))).toEqual(new Set([ids.projectA]));
    expect(await ask('projectA')).toBe('FORBIDDEN');
    expect(await code(s.downloadService.getQuestionnaireDocument(ids.projectA))).toBe('FORBIDDEN');

    await grant(['viewQuestionnaire', 'uploadQuestionnaire'], { [STAGE.PLANNING]: ['view', 'download'] });
    expect(await ask('projectA', { 'conclusions.state': { was: '', answer: 'By Emil' } })).toBeNull();
    expect(await ask('projectA', { 'project.overview': { was: 'An overview', answer: 'x' } })).toBe('FORBIDDEN');
    expect((await s.downloadService.getQuestionnaireDocument(ids.projectA)).ok).toBe(true);
  });
  it('is complete only when the needed answers are saved, and leaves the Excel workbook to its file', async () => {
    as('admin');
    const before = await entry(ids.projectB, WORD);
    expect(before).toMatchObject({ status: 'pending', answered: { done: 4, total: 15 } }); // the name, start date and tax year, which every project has
    const [file] = good(await s.documentService.uploadDocument(before.id, [pdf('old.docx')]));
    good(await s.documentService.updateDocumentStatus(file.id, 'reviewed'));
    expect(await entry(ids.projectB, WORD)).toMatchObject({ status: 'pending', documents: [{ id: file.id }] }); // a file answers nothing
    const progress = async () => good(await s.projectService.getProjectById(ids.projectB)).progress.reviewed;
    const reviewed = await progress();
    const { answers } = await open('projectB');
    const needed = QUESTIONS.filter(({ key, isOptional }) => !isOptional && !answers[key]).map(({ key }) => key);
    const last = needed.pop();
    good(await save('projectB', Object.fromEntries(needed.map((key) => [key, { 'project.completionDate': '2030-06-30', 'claim.previouslyClaimed': 'No' }[key] ?? `Answer to ${key}`]))));
    expect(await entry(ids.projectB, WORD)).toMatchObject({ status: 'pending', answered: { done: 14, total: 15 } });
    good(await save('projectB', { [last]: 'Not applicable' }));
    expect((await entry(ids.projectB, WORD)).status).toBe('reviewed');
    expect(await progress()).toBe(reviewed + 1);
    expect(good(await s.projectService.getProjects()).find((project) => project.id === ids.projectB).progress.reviewed).toBe(reviewed + 1);
    good(await save('projectB', { [last]: '' }, { [last]: 'Not applicable' }));
    expect((await entry(ids.projectB, WORD)).status).toBe('pending');
    good(await save('projectB', { [last]: 'Paused' }));

    const excel = await entry(ids.projectB, EXCEL);
    expect(excel).toMatchObject({ status: 'pending', answered: undefined });
    const [sheet] = good(await s.documentService.uploadDocument(excel.id, [pdf('book.xlsx')]));
    expect((await entry(ids.projectB, EXCEL)).status).toBe('uploaded');
    good(await s.documentService.updateDocumentStatus(sheet.id, 'reviewed'));
    expect((await entry(ids.projectB, EXCEL)).status).toBe('reviewed');
  });
  it('saves the other answers when the database refuses one without saying which', async () => {
    as('admin');
    const client = holder.client;
    const { rpc } = client;
    // A database without the newest migration: it does not know this question, and names no question in the error.
    client.rpc = (name, args) => (name === 'save_questionnaire_answers' && 'claim.previouslyClaimed' in args.p_answers
      ? Promise.resolve({ data: null, error: { code: 'P0001', message: 'This question is not part of the questionnaire.', details: JSON.stringify({ code: 'VALIDATION' }) } }) : rpc(name, args));
    const before = (await open('projectA')).answers;
    const texts = { 'claim.previouslyClaimed': 'Yes', 'uncertainties.attempted': 'Line 242', 'experiments.design': 'Optional' };
    const result = good(await save('projectA', texts, before));
    client.rpc = rpc;
    expect(result).toEqual({ saved: { 'uncertainties.attempted': 'Line 242', 'experiments.design': 'Optional' }, conflicts: {}, refused: { 'claim.previouslyClaimed': 'This question is not part of the questionnaire.' } });
    expect((await open('projectA')).answers).toMatchObject({ 'claim.previouslyClaimed': '', 'uncertainties.attempted': 'Line 242', 'experiments.design': 'Optional' });
    expect(good(await save('projectA', { 'claim.previouslyClaimed': 'Yes' })).refused).toEqual({}); // once the database knows it
  });
  it('saves, reloads and edits every one of the 24 questions', async () => {
    as('admin');
    const before = (await open('projectA')).answers;
    const dates = { 'project.taxYearStart': ['2030-02-01', '2030-02-02'], 'project.taxYearEnd': ['2030-11-30', '2030-11-29'], 'project.startDate': ['2030-03-01', '2030-03-02'], 'project.completionDate': ['2030-10-01', '2030-10-02'], 'claim.previouslyClaimed': ['No', 'Yes'] };
    let was = before;
    for (const round of [0, 1]) {
      const texts = Object.fromEntries(QUESTIONS.map(({ key }) => [key, dates[key]?.[round] ?? `${key} answer ${round}`]));
      for (const [key, text] of Object.entries(texts)) expect(good(await save('projectA', { [key]: text }, was)), key).toEqual({ saved: { [key]: text }, conflicts: {}, refused: {} });
      expect((await open('projectA')).answers).toEqual(texts);
      was = texts;
    }
    good(await save('projectA', { ...before, 'claim.previouslyClaimed': 'Yes' }, was));
  });
  it('puts the project information and the three CRA questions in the Word document, and nothing else', async () => {
    as('admin');
    const [information, main, optional] = QUESTIONNAIRE;
    const [left, cra] = [main.questions.slice(0, 5), main.questions.slice(5)];
    good(await save('projectB', { 'project.identificationCode': 'CODE-42', 'experiments.performed': 'Line one\nLine two & <three>\n\nNew paragraph' }, { 'project.identificationCode': (await open('projectB')).answers['project.identificationCode'], 'experiments.performed': 'Answer to experiments.performed' }));
    good(await save('projectB', Object.fromEntries(optional.questions.map(({ key }, index) => [key, `SECRET-OPTIONAL-${index}`]))));
    const current = (await open('projectB')).answers;
    good(await save('projectB', Object.fromEntries(left.map(({ key }, index) => [key, `SECRET-MAIN-${index}`])), current));
    const { blob, fileName } = good(await s.downloadService.getQuestionnaireDocument(ids.projectB));
    expect(fileName).toBe('PRJ-0002 Project B - FY B - SR&ED Project Documentation.docx');
    const parts = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const decode = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    const everything = decode(Object.entries(parts).filter(([name]) => name.endsWith('.xml')).map(([, bytes]) => strFromU8(bytes)).join('\n'));
    for (const text of ['SECRET-', 'Part 1', 'Part 2', 'CRA', 'Maximum', 'SR&ED Project Description', main.title, optional.title, ...[...left, ...optional.questions].map((question) => question.text), 'PRJ-0002', 'Client B', ids.projectB]) expect(everything, text).not.toContain(text);

    const lines = [...strFromU8(parts['word/document.xml']).matchAll(/<w:p>.*?<\/w:p>/gs)].map(([p]) => ({ style: /<w:pStyle w:val="(\w+)"/.exec(p)?.[1], text: decode([...p.matchAll(/<w:br\/>|<w:t(?: [^>]*)?>([^<]*)</g)].map((m) => m[1] ?? '\n').join('')) }));
    const styled = (style) => lines.filter((line) => line.style === style).map((line) => line.text);
    const { answers } = await open('projectB');
    expect(styled('Title')).toEqual(['SR&ED Project Documentation']);
    expect(styled('Heading1')).toEqual(['Project Information', 'SR&ED Questionnaire']);
    expect(styled('Question')).toEqual([...information.questions.map(({ text }, index) => `${index + 1}. ${text}`), ...cra.map(({ text }, index) => `${index + 1}. ${text}`)]);
    expect(everything).not.toMatch(/\b(350|700)\b|\d words/);
    const answered = styled('Answer');
    expect(answered).toHaveLength(12); // one each, and a second paragraph for line 244
    for (const text of ['Project B', 'CODE-42', 'No', 'Line one\nLine two & <three>', 'New paragraph', ...cra.filter(({ key }) => key !== 'experiments.performed').map(({ key }) => answers[key])]) expect(answered).toContain(text);
    expect(lines.filter((line) => !line.style)).toEqual([]); // nothing beside the title, headings, questions and answers
  });
  it('adds only the chosen questions to the Word document, in order, and never changes an answer', async () => {
    as('admin');
    const [information, main, optional] = QUESTIONNAIRE;
    const before = await rows('projectB');
    const { answers } = await open('projectB');
    const read = async (...chosen) => {
      const { blob } = good(await s.downloadService.getQuestionnaireDocument(ids.projectB, ...chosen));
      const xml = strFromU8(unzipSync(new Uint8Array(await blob.arrayBuffer()))['word/document.xml']).replace(/&amp;/g, '&');
      const lines = [...xml.matchAll(/<w:p>.*?<\/w:p>/gs)].map(([p]) => [/<w:pStyle w:val="(\w+)"/.exec(p)[1], [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)</g)].map((m) => m[1]).join('')]);
      return { xml, lines };
    };
    const plain = await read();
    expect((await read([])).xml).toBe(plain.xml);
    expect((await read(['project.name', 'uncertainties.attempted', 'no.question'])).xml).toBe(plain.xml);
    const cra = main.questions.slice(5);
    const extra = [...main.questions.slice(0, 5), ...optional.questions];
    const choices = [...extra.map(({ key }) => [key]), ['conclusions.state', 'approaches.considered', 'approaches.hypotheses', 'project.overview'], extra.map(({ key }) => key)];
    for (const chosen of choices) {
      const { xml, lines } = await read(chosen);
      const pick = ({ questions }) => questions.filter(({ key }) => chosen.includes(key));
      const groups = [['Project Information', information.questions], ['SR&ED Questionnaire', [...pick(main), ...cra]], ['Optional Technical Investigation', pick(optional)]].filter(([, questions]) => questions.length);
      expect(lines.filter(([style]) => style === 'Heading1' || style === 'Question').map(([, text]) => text), chosen.join())
        .toEqual(groups.flatMap(([title, questions]) => [title, ...questions.map(({ text }, index) => `${index + 1}. ${text}`)]));
      for (const { key, text } of extra) {
        const at = lines.findIndex(([style, line]) => style === 'Question' && line.endsWith(`. ${text}`));
        if (chosen.includes(key)) expect(lines[at + 1], key).toEqual(['Answer', answers[key]]);
        else expect(xml, key).not.toContain(answers[key]);
      }
      expect(xml).not.toMatch(/CRA|Maximum|\d words|Part \d/);
    }
    expect(await rows('projectB')).toEqual(before);
  });
  it('logs a stretch of typing once, and refuses to remove an entry that has answers', async () => {
    as('admin');
    expect(good(await s.activityService.getActivity({ projectId: ids.projectB })).filter((item) => item.action === 'questionnaire.updated')).toHaveLength(1);
    const { id, documents: [file] } = await entry(ids.projectB, WORD);
    good(await s.documentService.deleteDocument(file.id));
    expect(await code(s.checklistService.deleteRequirement(id))).toBe('CONFLICT');
    expect(good(await s.checklistService.updateRequirementStatus(id, 'notApplicable')).isNotApplicable).toBe(true);
    expect(await rows('projectB')).toHaveLength(16);
  });
  it('keeps the app working on a database that does not have the new migration yet', async () => {
    as('admin');
    const client = holder.client;
    const { rpc } = client;
    client.rpc = async (name, args) => {
      if (name !== 'read_data') return rpc(name, args);
      if (args.p_tables.includes('questionnaire_answers')) return { data: null, error: { code: 'P0001', message: 'Unknown table.', details: '' } };
      const result = await rpc(name, args);
      delete result.data.tables.questionnaire_answers;
      return result;
    };
    expect((await entry(ids.projectA, WORD))).toMatchObject({ status: 'pending', answered: undefined });
    expect(await code(s.questionnaireService.getQuestionnaire(ids.projectA))).toBe('NOT_CONFIGURED');
    client.rpc = rpc;
  });
});

describe('lists, checks and downloads', () => {
  const unzip = async (scope) => unzipSync(new Uint8Array(await good(await s.downloadService.getBundle(scope)).blob.arrayBuffer()));
  const names = async (filters) => good(await s.projectService.getProjects(filters)).map((project) => project.name);

  it('filters projects', async () => {
    as('admin');
    expect(await names({ clientId: ids.clientA })).toEqual(['Project A']);
    expect(await names({ query: 'project b' })).toEqual(['Project B']);
    expect(await names({ memberId: ids.employee })).toEqual(['Project A']);
    expect(await names({ query: 'no such project' })).toEqual([]);
  });
  it('checks boxes, links and files before anything is sent', async () => {
    as('admin');
    const client = good(await s.clientService.getClientById(ids.clientA));
    const [year] = good(await s.fiscalYearService.getFiscalYears({ clientId: ids.clientA }));
    const invalid = await s.clientService.saveClientInformation(client, year, { ...client, ...year, name: '', contactEmail: 'x', contactPhone: 'call me', endDate: '' });
    expect(Object.keys(invalid.error.fields).sort()).toEqual(['contactEmail', 'contactPhone', 'endDate', 'name']);
    as('employee');
    const item = await entry(ids.projectA, 'README');
    const before = [item.documents.length, fake.files.size];
    expect(await code(s.documentService.uploadDocument(item.id, [pdf(), new File(['x'], 'run.exe')]))).toBe('VALIDATION');
    expect((await s.documentService.addLink(item.id, { name: 'x', url: 'javascript:alert(1)' })).error.fields).toHaveProperty('url');
    expect([(await entry(ids.projectA, 'README')).documents.length, fake.files.size]).toEqual(before);
  });
  it('lets a reviewer set each status by hand, and move the stage without touching documents', async () => {
    as('admin');
    const { id } = (await entries(ids.projectA)).find((item) => item.status === 'pending' && item.stageKey === STAGE.ARCHITECTURE);
    const set = (...args) => s.checklistService.updateRequirementStatus(id, ...args);
    expect(await code(set('reviewed'))).toBe('CONFLICT');
    good(await set('notApplicable'));
    good(await set('pending'));
    const [file] = good(await s.documentService.uploadDocument(id, [pdf()]));
    expect(await code(set('pending'))).toBe('CONFLICT');
    expect((await set('revisionRequired')).error.fields).toHaveProperty('comment');
    good(await set('revisionRequired', { comment: 'Add dates' }));
    const before = await entries(ids.projectA);
    const { stage } = good(await s.projectService.getProjectById(ids.projectA));
    good(await s.projectService.updateProjectStage(ids.projectA, STAGE.CLOSURE));
    expect(await entries(ids.projectA)).toEqual(before);
    good(await s.projectService.updateProjectStage(ids.projectA, stage));
    good(await s.documentService.deleteDocument(file.id));
  });
  it('builds ZIPs of the current files in the required folders, for every scope', async () => {
    as('admin');
    const item = await entry(ids.projectA, 'Test cases');
    const [document] = good(await s.documentService.uploadDocument(item.id, [pdf('old.pdf')]));
    good(await s.documentService.replaceDocument(document.id, pdf('new.pdf')));
    const confidential = (await entries(ids.projectA)).find((other) => other.isConfidential && !other.isLink);
    const [secret] = good(await s.documentService.uploadDocument(confidential.id, [pdf('secret.pdf')]));
    const files = await unzip({ projectId: ids.projectA });
    const paths = Object.keys(files);
    expect(paths.every((path) => /^Client A\/FY A\/PRJ-0001 - Project A\/0[1-5] /.test(path))).toBe(true);
    expect(strFromU8(files[paths.find((path) => path.endsWith('/new.pdf'))])).toBe('content');
    expect(paths.some((path) => path.endsWith('/old.pdf'))).toBe(false);
    expect(Object.keys(await unzip({ projectId: ids.projectA, stageKey: item.stageKey })).every((path) => path.includes(`/${STAGE_BY_KEY[item.stageKey].folder}/`))).toBe(true);
    expect(Object.keys(await unzip({ requirementId: item.id })).some((path) => path.endsWith('/new.pdf'))).toBe(true);
    expect(Object.keys(await unzip({ fiscalYearId: ids.yearA })).length).toBeGreaterThanOrEqual(paths.length);
    expect(Object.keys(await unzip({ clientId: ids.clientA })).some((path) => path.includes('/Client Documents/'))).toBe(true);
    as('employee');
    expect(Object.keys(await unzip({ projectId: ids.projectA })).some((path) => path.endsWith('/secret.pdf'))).toBe(false);
    as('admin');
    for (const { id } of [document, secret]) good(await s.documentService.deleteDocument(id));
  });
  it('reports a file that is missing from storage, and never puts a placeholder in its place', async () => {
    as('admin');
    const item = await entry(ids.projectA, 'Test cases');
    const [document] = good(await s.documentService.uploadDocument(item.id, [pdf('gone.pdf')]));
    await database.pg.query('delete from storage.objects where name = $1', [document.currentVersion?.storageKey ?? (await database.pg.query('select storage_key from document_versions where id = $1', [document.currentVersionId])).rows[0].storage_key]);
    expect(await code(s.downloadService.getVersionFile(document.id, document.currentVersionId))).toBe('NOT_FOUND');
    expect(await code(s.downloadService.getBundle({ requirementId: item.id }))).toBe('NOT_FOUND');
    good(await s.documentService.deleteDocument(document.id));
  });
  it('applies a changed role at once', async () => {
    as('admin');
    const { grants } = good(await s.permissionService.getPermissionMatrix());
    good(await s.permissionService.updatePermissionMatrix({ ...grants, employee: [] }));
    as('employee');
    expect(await names()).toEqual([]);
    as('admin');
    good(await s.permissionService.updatePermissionMatrix(grants));
  });
});

describe('when Supabase does not answer', () => {
  it('returns an error for every read and write, never other data', async () => {
    as('admin');
    const { client } = holder;
    const { rpc } = client;
    client.rpc = async () => ({ data: null, error: { code: '', message: 'TypeError: Failed to fetch', details: '' } });
    try {
      for (const result of [
        await s.authService.getCurrentAccess(), await s.dashboardService.getDashboard(), await s.projectService.getProjects(), await s.clientService.getClients(),
        await s.documentService.getAllDocuments(), await s.employeeService.getEmployees(), await s.clientService.createClient({ name: 'x' }),
        await s.projectService.updateProject(ids.projectA, { objectives: 'x' }), await s.clientService.deleteClient(ids.clientA),
      ]) {
        expect(result).toMatchObject({ ok: false, error: { code: 'NETWORK' } });
        expect(result).not.toHaveProperty('data');
      }
    } finally { client.rpc = rpc; }
    expect((await s.projectService.getProjects()).ok).toBe(true); // works again without a restart
  });
  it('does not mistake a session that could not be renewed for being signed out', async () => {
    const { auth } = holder.client;
    const { getSession } = auth;
    auth.getSession = async () => ({ data: { session: null }, error: { name: 'AuthRetryableFetchError', status: 0 } });
    expect(await code(s.authService.getCurrentAccess())).toBe('NETWORK');
    auth.getSession = async () => ({ data: { session: null }, error: { name: 'AuthApiError', status: 400 } });
    expect((await s.authService.getCurrentAccess())).toMatchObject({ ok: true, data: null });
    auth.getSession = getSession;
  });
});
