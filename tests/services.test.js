import { unzipSync } from 'fflate';
import { beforeEach, describe, expect, it } from 'vitest';
import * as services from '@/services';
import { DOCUMENTATION_STAGES, DOCUMENT_STATUS, NOTE_VISIBILITY, PERMISSION, REQUIREMENT_STATUS, ROLE, STAGE } from '@/config';
import { countRequirements, missingClientInformation, nextProjectCode, requirementStatus } from '@/domain/workflow';

const {
  activityService, authService, checklistService, clientService, dashboardService, documentService, downloadService,
  employeeService, fiscalYearService, notesService, permissionService, projectIdeaService, projectService, searchService,
} = services;

const signIn = async (roleId) => (await authService.login(authService.getDemoAccounts().find((item) => item.roleId === roleId))).data;
const pdf = (name = 'report.pdf') => new File(['content'], name, { type: 'application/pdf' });
const entries = async (projectId) => (await checklistService.getChecklist(projectId)).data.flatMap((stage) => stage.requirements);
const firstPending = async (projectId) => (await entries(projectId)).find((item) => item.status === 'pending' && !item.isLink);
const zipPaths = async (scope) => {
  const result = await downloadService.getBundle(scope);
  return result.ok ? Object.keys(unzipSync(new Uint8Array(await result.data.blob.arrayBuffer()))) : result.error;
};

beforeEach(() => authService.resetDemoData());

describe('original requirements', () => {
  it('has the five stages, in order, with their full names', () => {
    expect(DOCUMENTATION_STAGES.map((stage) => stage.label)).toEqual([
      'Client Onboarding', 'Business Analysis (BA) and Planning', 'Technical Architecture and Design',
      'Application Development', 'Deployment and Project Closure',
    ]);
  });
  it('keeps the item numbers, without items 5, 7 and 11', () => {
    expect(DOCUMENTATION_STAGES.map((stage) => stage.items.map((item) => item.number))).toEqual([[1, 2, 3], [4], [6], [8, 9], [10]]);
  });
  it('uses the five documentation statuses', () => {
    expect(Object.values(REQUIREMENT_STATUS)).toEqual(['pending', 'uploaded', 'reviewed', 'revisionRequired', 'notApplicable']);
  });
});

describe('authentication', () => {
  it('signs in all three roles', async () => {
    for (const role of Object.values(ROLE)) expect((await signIn(role)).user.roleId).toBe(role);
  });
  it('rejects a wrong password and reports blank fields', async () => {
    expect((await authService.login({ email: 'admin@dastra.demo', password: 'no' })).error.code).toBe('UNAUTHENTICATED');
    expect((await authService.login({ email: '', password: '' })).error.fields).toHaveProperty('email');
  });
  it('refuses data when signed out', async () => {
    expect((await clientService.getClients()).error.code).toBe('UNAUTHENTICATED');
  });
  it('blocks inactive people, and keeps one administrator', async () => {
    await signIn(ROLE.ADMIN);
    expect((await employeeService.updateEmployee('usr_ananya', { status: 'inactive' })).error.code).toBe('CONFLICT');
    await employeeService.updateEmployee('usr_arjun', { status: 'inactive' });
    expect(await signIn(ROLE.EMPLOYEE)).toBeUndefined();
  });
});

describe('permissions', () => {
  it('limits employees to assigned projects everywhere', async () => {
    const { assignments } = await signIn(ROLE.EMPLOYEE);
    const allowed = new Set(assignments.map((item) => item.projectId));
    expect((await projectService.getProjects()).data.map((project) => project.id).sort()).toEqual([...allowed].sort());
    expect((await documentService.getAllDocuments()).data.every((doc) => allowed.has(doc.projectId))).toBe(true);
    expect((await projectService.getProjectById('prj_triage')).error.code).toBe('FORBIDDEN');
    expect((await searchService.search('triage')).data).toEqual([]);
    expect((await permissionService.getPermissionMatrix()).error.code).toBe('FORBIDDEN');
    expect((await employeeService.getEmployees()).error.code).toBe('FORBIDDEN');
  });
  it('gives employees and managers only the client name', async () => {
    for (const role of [ROLE.EMPLOYEE, ROLE.MANAGER]) {
      await signIn(role);
      expect((await clientService.getClients()).data).toEqual([]);
      expect((await clientService.getClientById('cli_harbour')).error.code).toBe('FORBIDDEN');
      expect((await notesService.getNotes('client', 'cli_harbour')).error.code).toBe('FORBIDDEN');
      expect((await documentService.getAttachments('client', 'cli_harbour')).error.code).toBe('FORBIDDEN');
      expect((await projectService.getProjectById('prj_dental')).data.client).toEqual({ id: 'cli_harbour', name: 'Harbourline Dental Inc.' });
    }
  });
  it('hides confidential entries from documents, dashboards, search, activity and downloads', async () => {
    for (const role of [ROLE.EMPLOYEE, ROLE.MANAGER]) {
      await signIn(role);
      expect((await entries('prj_dental')).some((entry) => entry.isConfidential)).toBe(false);
      expect((await documentService.getAllDocuments()).data.some((doc) => doc.requirement.isConfidential)).toBe(false);
      expect((await dashboardService.getDashboard()).data.tasks.some((task) => task.stageKey === STAGE.ONBOARDING)).toBe(false);
      expect((await searchService.search('memorandum')).data).toEqual([]);
      expect((await zipPaths({ projectId: 'prj_dental' })).some((path) => path.includes('01 Client Onboarding'))).toBe(false);
    }
  });
  it('applies access per stage', async () => {
    await signIn(ROLE.ADMIN);
    await projectService.assignEmployee('prj_dental', { userId: 'usr_arjun', stagePermissions: { [STAGE.ARCHITECTURE]: ['view'], [STAGE.CLOSURE]: ['upload'] } });
    await signIn(ROLE.EMPLOYEE);
    const visible = await entries('prj_dental');
    expect(new Set(visible.map((entry) => entry.stageKey))).toEqual(new Set([STAGE.ARCHITECTURE]));
    expect((await documentService.uploadDocument(visible[0].id, [pdf()])).error.code).toBe('FORBIDDEN');
    expect((await projectService.updateProjectStage('prj_dental', STAGE.CLOSURE)).error.code).toBe('FORBIDDEN');
    expect((await notesService.getNotes('project', 'prj_dental')).error.code).toBe('FORBIDDEN');
  });
  it('opens confidential entries only with both grants', async () => {
    await signIn(ROLE.ADMIN);
    const stagePermissions = { [STAGE.ONBOARDING]: ['view'] };
    await projectService.assignEmployee('prj_dental', { userId: 'usr_arjun', stagePermissions });
    await signIn(ROLE.EMPLOYEE);
    expect(await entries('prj_dental')).toEqual([]);
    await signIn(ROLE.ADMIN);
    await projectService.assignEmployee('prj_dental', { userId: 'usr_arjun', stagePermissions, canViewConfidential: true });
    await signIn(ROLE.EMPLOYEE);
    expect((await entries('prj_dental')).length).toBeGreaterThan(0);
  });
  it('applies role changes and keeps the administrator lock', async () => {
    await signIn(ROLE.ADMIN);
    const { data } = await permissionService.getPermissionMatrix();
    const saved = await permissionService.updatePermissionMatrix({ ...data.grants, admin: [], employee: [] });
    expect(saved.data.grants.admin).toEqual([PERMISSION.PERMISSION_MANAGE]);
    await signIn(ROLE.EMPLOYEE);
    expect((await projectService.getProjects()).data).toEqual([]);
  });
  it('shows private project notes only to their author and administrators', async () => {
    await signIn(ROLE.MANAGER);
    const { data: note } = await notesService.createNote('project', 'prj_dental', { body: 'Private thought', visibility: NOTE_VISIBILITY.PRIVATE });
    await signIn(ROLE.EMPLOYEE);
    const { data: seen } = await notesService.getNotes('project', 'prj_dental');
    expect(seen.every((item) => item.visibility === NOTE_VISIBILITY.TEAM)).toBe(true);
    expect((await notesService.updateNote(note.id, { body: 'x' })).error.code).toBe('FORBIDDEN');
    await signIn(ROLE.ADMIN);
    expect((await notesService.getNotes('project', 'prj_dental')).data.some((item) => item.id === note.id)).toBe(true);
  });
});

describe('stages and documentation are independent', () => {
  it('moves to any stage without touching documents', async () => {
    await signIn(ROLE.MANAGER);
    const before = await entries('prj_dental');
    expect((await projectService.updateProjectStage('prj_dental', STAGE.CLOSURE)).data.stage).toBe(STAGE.CLOSURE);
    expect(await entries('prj_dental')).toEqual(before);
    expect((await projectService.updateProjectStage('prj_dental', 'done')).error.code).toBe('VALIDATION');
  });
  it('never changes the stage on upload or review', async () => {
    await signIn(ROLE.MANAGER);
    const entry = await firstPending('prj_dental');
    await documentService.uploadDocument(entry.id, [pdf()]);
    await checklistService.updateRequirementStatus(entry.id, REQUIREMENT_STATUS.REVIEWED);
    expect((await projectService.getProjectById('prj_dental')).data.stage).toBe(STAGE.DEVELOPMENT);
  });
  it('rolls documents up and leaves Not Applicable out of the total', () => {
    const reviewed = { status: DOCUMENT_STATUS.REVIEWED };
    expect(requirementStatus({}, [])).toBe('pending');
    expect(requirementStatus({}, [reviewed, { status: DOCUMENT_STATUS.UPLOADED }])).toBe('uploaded');
    expect(requirementStatus({}, [reviewed, { status: DOCUMENT_STATUS.REVISION_REQUIRED }])).toBe('revisionRequired');
    expect(countRequirements([{ status: 'reviewed' }, { status: 'notApplicable' }])).toMatchObject({ total: 1, percent: 100 });
  });
  it('lets a reviewer set each status by hand', async () => {
    await signIn(ROLE.MANAGER);
    const { id } = await firstPending('prj_dental');
    expect((await checklistService.updateRequirementStatus(id, 'reviewed')).error.code).toBe('CONFLICT');
    expect((await checklistService.updateRequirementStatus(id, 'notApplicable')).data.status).toBe('notApplicable');
    expect((await checklistService.updateRequirementStatus(id, 'pending')).data.status).toBe('pending');
    await documentService.uploadDocument(id, [pdf()]);
    expect((await checklistService.updateRequirementStatus(id, 'revisionRequired')).error.fields).toHaveProperty('comment');
    expect((await checklistService.updateRequirementStatus(id, 'revisionRequired', { comment: 'Add dates' })).data.status).toBe('revisionRequired');
  });
});

describe('documents', () => {
  it('uploads, returns, replaces and reviews, with history for administrators only', async () => {
    await signIn(ROLE.EMPLOYEE);
    const requirement = await firstPending('prj_dental');
    const steps = [];
    const { data: [document] } = await documentService.uploadDocument(requirement.id, [pdf()], { onProgress: (value) => steps.push(value) });
    expect(steps.at(-1)).toBe(100);
    expect(document.status).toBe(DOCUMENT_STATUS.UPLOADED);
    expect((await documentService.updateDocumentStatus(document.id, DOCUMENT_STATUS.REVIEWED)).error.code).toBe('FORBIDDEN');

    await signIn(ROLE.MANAGER);
    await documentService.updateDocumentStatus(document.id, DOCUMENT_STATUS.REVISION_REQUIRED, { comment: 'Sign page 2' });

    await signIn(ROLE.EMPLOYEE);
    const { data: replaced } = await documentService.replaceDocument(document.id, pdf('report-v2.pdf'));
    expect(replaced).toMatchObject({ status: DOCUMENT_STATUS.UPLOADED, reviewComment: '' });
    expect((await downloadService.getVersionFile(document.id, replaced.currentVersionId)).data).toMatchObject({ fileName: 'report-v2.pdf', isSample: false });
    expect((await downloadService.getVersionFile(document.id, document.currentVersionId)).error.code).toBe('FORBIDDEN');
    expect((await documentService.getDocumentVersions(document.id)).error.code).toBe('FORBIDDEN');

    await signIn(ROLE.ADMIN);
    expect((await documentService.getDocumentVersions(document.id)).data).toHaveLength(2);
  });
  it('rejects unsupported files without storing any of the batch', async () => {
    await signIn(ROLE.EMPLOYEE);
    const requirement = await firstPending('prj_dental');
    expect((await documentService.uploadDocument(requirement.id, [pdf(), new File(['x'], 'run.exe')])).error.code).toBe('VALIDATION');
    expect((await documentService.getDocuments(requirement.id)).data).toEqual([]);
  });
  it('accepts web links only', async () => {
    await signIn(ROLE.EMPLOYEE);
    const requirement = await firstPending('prj_dental');
    expect((await documentService.addLink(requirement.id, { name: 'x', url: 'javascript:alert(1)' })).error.fields).toHaveProperty('url');
    expect((await documentService.addLink(requirement.id, { name: 'Repo', url: 'https://example.com/repo' })).data.kind).toBe('link');
  });
  it('references a client document instead of copying it', async () => {
    await signIn(ROLE.ADMIN);
    const requirement = await firstPending('prj_yield');
    const [source] = (await documentService.getAttachments('client', 'cli_prairie')).data;
    const { data: reference } = await documentService.referenceClientDocument(requirement.id, { documentId: source.id });
    expect(reference.currentVersion.id).toBe(source.currentVersionId);
    expect((await documentService.deleteDocument(source.id)).error.code).toBe('CONFLICT');
    const [foreign] = (await documentService.getAttachments('client', 'cli_lumen')).data;
    expect((await documentService.referenceClientDocument(requirement.id, { documentId: foreign.id })).error.code).toBe('CONFLICT');
  });
  it('builds ZIPs in the required folders, for every scope', async () => {
    await signIn(ROLE.ADMIN);
    const requirement = await firstPending('prj_dental');
    const { data: [document] } = await documentService.uploadDocument(requirement.id, [pdf('old.pdf')]);
    await documentService.replaceDocument(document.id, pdf('new.pdf'));
    const paths = await zipPaths({ projectId: 'prj_dental' });
    expect(paths.every((path) => /^Harbourline Dental Inc\/FY \d{4}\/PRJ-\d{4} - AI Dental Screening\/0[1-5] /.test(path))).toBe(true);
    expect(paths.some((path) => path.endsWith('/new.pdf'))).toBe(true);
    expect(paths.some((path) => path.endsWith('/old.pdf'))).toBe(false);
    const { data: project } = await projectService.getProjectById('prj_dental');
    const stage = await zipPaths({ projectId: 'prj_dental', stageKey: STAGE.ARCHITECTURE });
    expect(stage.every((path) => path.includes('/03 Technical Architecture and Design/'))).toBe(true);
    expect(await zipPaths({ requirementId: requirement.id })).toHaveLength(1);
    expect((await zipPaths({ fiscalYearId: project.fiscalYearId })).length).toBeGreaterThan(paths.length);
    expect((await zipPaths({ clientId: 'cli_harbour' })).some((path) => path.includes('/Client Documents/'))).toBe(true);
  });
});

describe('client information in Item 1', () => {
  const load = async () => {
    const project = (await projectService.getProjectById('prj_dental')).data;
    const client = (await clientService.getClientById(project.clientId)).data;
    const year = (await fiscalYearService.getFiscalYears({ clientId: client.id })).data.find((item) => item.id === project.fiscalYearId);
    return { project, client, year, values: { ...client, label: year.label, startDate: year.startDate, endDate: year.endDate } };
  };

  it('is complete once the required details are filled, without a file', () => {
    const client = { name: 'A', businessNumber: '1', contactName: 'B', contactPhone: '2' };
    const year = { label: 'FY 2026', startDate: '2026-01-01', endDate: '2026-12-31' };
    expect(missingClientInformation(client, year)).toEqual([]);
    expect(missingClientInformation({ ...client, businessNumber: '', contactPhone: '' }, year)).toEqual(['businessNumber', 'contactEmail']);
    expect(requirementStatus({}, [], true)).toBe('reviewed');
    expect(requirementStatus({}, [{ status: 'uploaded' }], true)).toBe('uploaded');
    expect(requirementStatus({ isNotApplicable: true }, [], true)).toBe('notApplicable');
  });
  it('saves to the client and the fiscal year', async () => {
    await signIn(ROLE.ADMIN);
    const { client, year, values } = await load();
    expect((await clientService.saveClientInformation(client, year, { ...values, businessNumber: '12345 6789 RC0001', label: 'Tax year X' })).ok).toBe(true);
    const next = await load();
    expect(next.client).toMatchObject({ businessNumber: '12345 6789 RC0001', name: client.name, industry: client.industry, status: client.status });
    expect(next.year).toEqual({ ...year, label: 'Tax year X', updatedAt: next.year.updatedAt });
  });
  it('changes nothing when a box is invalid or the dates overlap another year', async () => {
    await signIn(ROLE.ADMIN);
    const { client, year, values } = await load();
    const invalid = await clientService.saveClientInformation(client, year, { ...values, name: '', contactEmail: 'x', endDate: '' });
    expect(Object.keys(invalid.error.fields).sort()).toEqual(['contactEmail', 'endDate', 'name']);
    expect((await clientService.saveClientInformation(client, year, { ...values, name: 'New', startDate: '2000-01-01' })).error.code).toBe('CONFLICT');
    expect((await load()).client.name).toBe(client.name);
  });
  it('refuses people who cannot manage clients', async () => {
    await signIn(ROLE.ADMIN);
    const { client, year, values } = await load();
    await signIn(ROLE.MANAGER);
    expect((await clientService.saveClientInformation(client, year, { ...values, name: 'New' })).error.code).toBe('FORBIDDEN');
  });
});

describe('clients, projects and ideas', () => {
  const draft = async (clientId) => ({
    clientId, name: 'New work', managerId: 'usr_vikram', startDate: '2030-01-01',
    fiscalYearId: (await fiscalYearService.getFiscalYears({ clientId })).data[0].id,
  });
  it('protects clients that have projects', async () => {
    await signIn(ROLE.ADMIN);
    expect((await clientService.deleteClient('cli_harbour')).error.code).toBe('CONFLICT');
    const { data: client } = await clientService.createClient({ name: 'New Co' });
    expect(client.status).toBe('potential');
    expect((await clientService.updateClient(client.id, { status: 'active' })).data.status).toBe('active');
    expect((await clientService.deleteClient(client.id)).ok).toBe(true);
    expect((await clientService.getClientById(client.id)).error.code).toBe('NOT_FOUND');
  });
  it('accepts any fiscal year dates, but not overlapping ones', async () => {
    await signIn(ROLE.ADMIN);
    const { data: client } = await clientService.createClient({ name: 'New Co' });
    expect((await fiscalYearService.createFiscalYear({ clientId: client.id, label: 'FY A', startDate: '2030-04-15', endDate: '2031-04-14' })).ok).toBe(true);
    expect((await fiscalYearService.createFiscalYear({ clientId: client.id, label: 'FY B', startDate: '2031-01-01', endDate: '2031-12-31' })).error.code).toBe('CONFLICT');
  });
  it('numbers projects, and allows only unique IDs changed by administrators', async () => {
    expect(nextProjectCode([])).toBe('PRJ-0001');
    expect(nextProjectCode(['PRJ-0009', 'CUSTOM-1'])).toBe('PRJ-0010');
    await signIn(ROLE.ADMIN);
    const { data: next } = await projectService.getNextProjectCode();
    const { data: project } = await projectService.createProject(await draft('cli_harbour'));
    expect(project).toMatchObject({ code: next, stage: STAGE.ONBOARDING });
    expect(project.stages).toHaveLength(5);
    expect(project.progress.reviewed).toBe(1); // Item 1: this client's details are already on file
    expect((await projectService.createProject({ ...(await draft('cli_harbour')), code: next.toLowerCase() })).error.fields.code).toContain(next);
    expect((await projectService.updateProject('prj_dental', { code: next })).error.fields).toHaveProperty('code');
    expect((await projectService.updateProject('prj_dental', { code: 'prj-9000' })).data.code).toBe('PRJ-9000');
    await signIn(ROLE.MANAGER);
    expect((await projectService.updateProject('prj_dental', { code: 'PRJ-9001' })).error.code).toBe('FORBIDDEN');
    expect((await projectService.updateProject('prj_dental', { managerId: 'usr_meera' })).error.code).toBe('FORBIDDEN');
    expect((await projectService.updateProject('prj_dental', { objectives: 'Better recall' })).data.objectives).toBe('Better recall');
  });
  it('converts an idea once, with its notes and attachments', async () => {
    await signIn(ROLE.ADMIN);
    await documentService.uploadAttachment('idea', 'idea_glove', [pdf('sketch.pdf')]);
    const { data: project } = await projectIdeaService.convertIdeaToProject('idea_glove', { ...(await draft('cli_tamarack')), uncertainties: 'Mapping hands' });
    expect(project).toMatchObject({ ideaId: 'idea_glove', stage: STAGE.ONBOARDING, uncertainties: 'Mapping hands' });
    expect((await notesService.getNotes('project', project.id)).data).toHaveLength(1);
    const [copy] = (await documentService.getAttachments('project', project.id)).data;
    expect(copy.name).toBe('sketch');
    expect((await downloadService.getVersionFile(copy.id, copy.currentVersion.id)).data.fileName).toBe('sketch.pdf');
    const [idea] = (await projectIdeaService.getIdeas({ clientId: 'cli_tamarack' })).data;
    expect(idea).toMatchObject({ status: 'converted', projectId: project.id });
    expect((await projectIdeaService.convertIdeaToProject('idea_glove', await draft('cli_tamarack'))).error.code).toBe('CONFLICT');
  });
  it('filters projects and records activity', async () => {
    await signIn(ROLE.ADMIN);
    const ids = async (filters) => (await projectService.getProjects(filters)).data.map((project) => project.id);
    expect((await ids({ clientId: 'cli_harbour' })).sort()).toEqual(['prj_dental', 'prj_triage']);
    expect(await ids({ query: 'gripper' })).toEqual(['prj_grip']);
    expect(await ids({ stage: STAGE.ONBOARDING })).toEqual(['prj_yield']);
    expect(await ids({ memberId: 'usr_arjun' })).toHaveLength(3);
    await projectService.updateProjectStage('prj_grip', STAGE.DEVELOPMENT);
    expect((await activityService.getActivity({ projectId: 'prj_grip' })).data[0]).toMatchObject({ action: 'project.stageChanged' });
  });
});
