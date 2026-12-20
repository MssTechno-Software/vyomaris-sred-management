import { DOCUMENTATION_STAGES, PROJECT_ACTIONS, STAGE_ACTIONS, STAGE_BY_KEY } from '@/config';
import { pick, requireAllowed, requireValid } from '@/data/checks';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { canViewProject } from '@/domain/permissions';
import { validateProject } from '@/domain/validation';
import { DUE_FILTERS, needsAttention } from '@/domain/workflow';
import { ok } from '@/lib/result';

const FIELDS = [
  'name', 'fiscalYearId', 'managerId', 'description', 'objectives', 'uncertainties', 'technologyStack', 'proposedSolution',
  'identificationCode', 'scienceCode', 'startDate', 'dueDate', 'completedDate', 'continuesProjectId',
];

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

  getProjectById: readAction(PROJECT_TABLES, ({ access, views, requireFound }, id) => {
    const project = requireFound('projects', id, 'project');
    requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
    return views.projectView(access, project);
  }, (id) => id),

  /** The ID a new project would get. It is only reserved once the project is created. */
  getNextProjectCode: writeAction(() => rpc('next_project_code')),

  createProject: writeAction(async (data) => {
    requireValid(validateProject(data));
    const project = await rpc('create_project', { p_data: pick(data, [...FIELDS, 'clientId', 'code']) });
    return ok(project, `${project.code} created in Client Onboarding.`);
  }),

  updateProject: writeAction(async (id, data) => ok(await rpc('update_project', { p_id: id, p_data: pick(data, [...FIELDS, 'code']) }), 'Project saved.')),

  /** Moves the card only. Documents and their statuses are never touched. */
  updateProjectStage: writeAction(async (id, stage) => {
    const project = await rpc('update_project_stage', { p_id: id, p_stage: stage });
    return ok(project, `${project.name} moved to ${STAGE_BY_KEY[stage].label}.`);
  }),

  /** Adds a person, or changes the access of someone already on the project. */
  assignEmployee: writeAction(async (projectId, { userId, ...grants }) => {
    if (!projectId) requireValid({ projectId: 'Choose a project.' });
    if (!userId) requireValid({ userId: 'Choose a person.' });
    const { existed, userName, projectCode } = await rpc('assign_employee', { p_project_id: projectId, p_user_id: userId, p_grants: cleanGrants(grants) });
    return ok(null, existed ? `Access saved for ${userName}.` : `${userName} assigned to ${projectCode}.`);
  }),

  unassignEmployee: writeAction(async (projectId, userId) => {
    const { userName, projectCode } = await rpc('unassign_employee', { p_project_id: projectId, p_user_id: userId });
    return ok(null, `${userName} removed from ${projectCode}.`);
  }),
};
