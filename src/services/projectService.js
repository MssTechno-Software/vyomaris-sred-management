import { DOCUMENTATION_STAGES, PERMISSION, PROJECT_ACTIONS, STAGE, STAGE_ACTIONS, STAGE_BY_KEY } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, pick, requireAllowed, requireFound, requireValid } from '@/data/mock/mockAction';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { projectView } from '@/data/mock/views';
import { canAssignProject, canChangeProjectStage, canEditProject, canViewProject, hasPermission } from '@/domain/permissions';
import { validateProject } from '@/domain/validation';
import { DUE_FILTERS, needsAttention, nextProjectCode } from '@/domain/workflow';
import { ok } from '@/lib/result';

const FIELDS = [
  'name', 'fiscalYearId', 'managerId', 'description', 'objectives', 'uncertainties', 'technologyStack', 'proposedSolution',
  'identificationCode', 'scienceCode', 'startDate', 'dueDate', 'completedDate', 'continuesProjectId',
];
const EMPTY = {
  description: '', objectives: '', uncertainties: '', technologyStack: '', proposedSolution: '', identificationCode: '',
  scienceCode: '', dueDate: null, completedDate: null, continuesProjectId: null, ideaId: null,
};
const target = (project) => ({ entityType: 'project', entityId: project.id, projectId: project.id, clientId: project.clientId });

function requireYearOfClient(data) {
  if (db.get('fiscalYears', data.fiscalYearId)?.clientId !== data.clientId) {
    requireValid({ fiscalYearId: 'Choose a fiscal year that belongs to this client.' });
  }
}
/** A database unique index must enforce this too, so simultaneous requests cannot clash. */
function requireUniqueCode(code, exceptId) {
  const [taken] = db.list('projects', (p) => p.id !== exceptId && p.code.toLowerCase() === code.toLowerCase());
  if (taken) requireValid({ code: `${taken.code} is already used by ${taken.name}.` });
}

/** Copies the master checklist, so later template changes never alter an existing project. */
function createChecklist(project) {
  let position = 0;
  DOCUMENTATION_STAGES.forEach((template) => {
    const stage = db.insert('documentationStages', 'stg', { projectId: project.id, key: template.key, position: template.position });
    template.items.forEach((item) => item.requirements.forEach((source) => {
      position += 1;
      db.insert('checklistRequirements', 'req', {
        projectId: project.id, documentationStageId: stage.id, itemNumber: item.number, title: source.title, description: '', position,
        isRequired: source.isRequired, isConfidential: Boolean(source.isConfidential), isQuestionnaire: Boolean(source.isQuestionnaire),
        isLink: Boolean(source.isLink), isNotApplicable: false,
      });
    }));
  });
}

/** Shared by "New project" and "Convert to project". Always starts in Client Onboarding. */
export function createProjectRecord(data) {
  requireValid(validateProject(data));
  requireYearOfClient(data);
  const code = data.code?.trim().toUpperCase() || nextProjectCode(db.list('projects').map((p) => p.code));
  requireUniqueCode(code);
  const project = db.insert('projects', 'prj', {
    ...EMPTY, ...pick(data, [...FIELDS, 'clientId', 'ideaId']), dueDate: data.dueDate || null, completedDate: data.completedDate || null,
    continuesProjectId: data.continuesProjectId || null, code, stage: STAGE.ONBOARDING,
  });
  createChecklist(project);
  return project;
}

/** Keep only known actions, and never an action on a stage that cannot be viewed. */
function cleanGrants({ stagePermissions = {}, projectPermissions = [], canViewConfidential = false }) {
  const actions = STAGE_ACTIONS.map((action) => action.id);
  return {
    stagePermissions: Object.fromEntries(DOCUMENTATION_STAGES
      .map(({ key }) => [key, actions.filter((action) => stagePermissions[key]?.includes(action))])
      .filter(([, allowed]) => allowed.includes('view'))),
    projectPermissions: PROJECT_ACTIONS.map((action) => action.id).filter((id) => projectPermissions.includes(id)),
    canViewConfidential: Boolean(canViewConfidential),
  };
}

export const projectService = {
  /** `fiscalYear` filters by label, because each client has its own fiscal year rows. */
  getProjects: readAction(PROJECT_TABLES, ({ access, views }, { clientId, fiscalYear, stage, memberId, due, attention, query } = {}) => {
    const text = query?.trim().toLowerCase();
    return views.visibleProjects(access).map((project) => views.projectView(access, project)).filter((project) =>
      (!clientId || project.clientId === clientId)
      && (!fiscalYear || project.fiscalYear.label === fiscalYear)
      && (!stage || project.stage === stage)
      && (!memberId || project.managerId === memberId || project.team.some((member) => member.userId === memberId))
      && (!due || DUE_FILTERS.find((filter) => filter.id === due)?.matches(project))
      && (!attention || needsAttention(project))
      && (!text || `${project.name} ${project.code}`.toLowerCase().includes(text)))
      .sort((a, b) => b.code.localeCompare(a.code, undefined, { numeric: true }));
  }),

  getProjectById: readAction(PROJECT_TABLES, ({ access, views, requireFound: find }, id) => {
    const project = find('projects', id, 'project');
    requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
    return views.projectView(access, project);
  }, (id) => id),

  /** The ID a new project would get. It is only reserved once the project is created. */
  getNextProjectCode: writeAction(() => nextProjectCode(db.list('projects').map((project) => project.code)), () => rpc('next_project_code')),

  createProject: writeAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.PROJECT_CREATE));
    const project = createProjectRecord(data);
    logActivity(access, 'project.created', target(project), `created ${project.code} ${project.name}`);
    return ok(projectView(access, project), `${project.code} created in Client Onboarding.`);
  }, async (data) => {
    requireValid(validateProject(data));
    const project = await rpc('create_project', { p_data: pick(data, [...FIELDS, 'clientId', 'code']) });
    return ok(project, `${project.code} created in Client Onboarding.`);
  }),

  updateProject: writeAction((access, id, data) => {
    const current = requireFound('projects', id, 'project');
    requireAllowed(canEditProject(access, current));
    const next = { ...current, ...pick(data, [...FIELDS, 'code']) };
    requireValid(validateProject(next));
    requireYearOfClient(next);
    requireAllowed(next.managerId === current.managerId || canAssignProject(access, current), 'Only an administrator can change the manager.');
    const code = next.code.trim().toUpperCase() || current.code;
    if (code !== current.code) {
      requireAllowed(hasPermission(access, PERMISSION.PROJECT_EDIT_ID), 'Only an administrator can change a project ID.');
      requireUniqueCode(code, id);
    }
    const project = db.update('projects', id, {
      ...pick(data, FIELDS), code, dueDate: next.dueDate || null, completedDate: next.completedDate || null, continuesProjectId: next.continuesProjectId || null,
    });
    if (code !== current.code) logActivity(access, 'project.codeChanged', target(project), `changed the ID of ${project.name} from ${current.code} to ${code}`);
    logActivity(access, 'project.updated', target(project), `updated the details of ${project.name}`);
    return ok(projectView(access, project), 'Project saved.');
  }, async (id, data) => ok(await rpc('update_project', { p_id: id, p_data: pick(data, [...FIELDS, 'code']) }), 'Project saved.')),

  /** Moves the card only. Documents and their statuses are never touched. */
  updateProjectStage: writeAction((access, id, stage) => {
    const current = requireFound('projects', id, 'project');
    if (current.stage === stage) return projectView(access, current);
    requireAllowed(canChangeProjectStage(access, current), 'You do not have permission to move this project.');
    if (!STAGE_BY_KEY[stage]) requireValid({ stage: 'Choose one of the five stages.' });
    const project = db.update('projects', id, { stage });
    logActivity(access, 'project.stageChanged', target(project), `moved ${project.name} to ${STAGE_BY_KEY[stage].label}`);
    return ok(projectView(access, project), `${project.name} moved to ${STAGE_BY_KEY[stage].label}.`);
  }, async (id, stage) => {
    const project = await rpc('update_project_stage', { p_id: id, p_stage: stage });
    return ok(project, `${project.name} moved to ${STAGE_BY_KEY[stage].label}.`);
  }),

  /** Adds a person, or changes the access of someone already on the project. */
  assignEmployee: writeAction((access, projectId, { userId, ...grants }) => {
    if (!projectId) requireValid({ projectId: 'Choose a project.' });
    const project = requireFound('projects', projectId, 'project');
    requireAllowed(canAssignProject(access, project));
    if (!userId) requireValid({ userId: 'Choose a person.' });
    const user = requireFound('users', userId, 'person');
    const clean = cleanGrants(grants);
    const [existing] = db.list('employeeAssignments', (a) => a.projectId === projectId && a.userId === userId);
    if (existing) db.update('employeeAssignments', existing.id, clean);
    else db.insert('employeeAssignments', 'asg', { projectId, userId, ...clean });
    logActivity(access, existing ? 'project.accessChanged' : 'project.assigned', target(project),
      existing ? `changed the access of ${user.name} on ${project.name}` : `assigned ${user.name} to ${project.name}`);
    return ok(null, existing ? `Access saved for ${user.name}.` : `${user.name} assigned to ${project.code}.`);
  }, async (projectId, { userId, ...grants }) => {
    if (!projectId) requireValid({ projectId: 'Choose a project.' });
    if (!userId) requireValid({ userId: 'Choose a person.' });
    const { existed, userName, projectCode } = await rpc('assign_employee', { p_project_id: projectId, p_user_id: userId, p_grants: cleanGrants(grants) });
    return ok(null, existed ? `Access saved for ${userName}.` : `${userName} assigned to ${projectCode}.`);
  }),

  unassignEmployee: writeAction((access, projectId, userId) => {
    const project = requireFound('projects', projectId, 'project');
    requireAllowed(canAssignProject(access, project));
    const user = requireFound('users', userId, 'person');
    db.remove('employeeAssignments', (a) => a.projectId === projectId && a.userId === userId);
    logActivity(access, 'project.unassigned', target(project), `removed ${user.name} from ${project.name}`);
    return ok(null, `${user.name} removed from ${project.code}.`);
  }, async (projectId, userId) => {
    const { userName, projectCode } = await rpc('unassign_employee', { p_project_id: projectId, p_user_id: userId });
    return ok(null, `${userName} removed from ${projectCode}.`);
  }),
};
