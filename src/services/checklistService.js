import { REQUIREMENT_STATUS_BY_ID } from '@/config';
import { pick, requireAllowed, requireValid } from '@/data/checks';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { canViewProject } from '@/domain/permissions';
import { validateRequirement } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['title', 'description', 'isRequired'];

export const checklistService = {
  /** The five stages of a project, with the requirements and documents this person may see. */
  getChecklist: readAction(PROJECT_TABLES, ({ access, views, requireFound }, projectId) => {
    const project = requireFound('projects', projectId, 'project');
    requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
    return views.stagesWithRequirements(access, project);
  }, (projectId) => projectId),

  /** Sets the documentation status by hand. Never changes the project's Kanban stage. */
  updateRequirementStatus: writeAction(async (id, status, { comment = '' } = {}) => {
    const requirement = await rpc('update_requirement_status', { p_id: id, p_status: status, p_comment: comment });
    return ok(requirement, `${requirement.title} marked as ${REQUIREMENT_STATUS_BY_ID[status].label}.`);
  }),

  /** Additions are optional unless the person says otherwise, so the approved checklist keeps its meaning. */
  createRequirement: writeAction(async (documentationStageId, data) => {
    requireValid(validateRequirement(data));
    const requirement = await rpc('create_requirement', { p_stage_id: documentationStageId, p_data: pick(data, [...FIELDS, 'itemNumber']) });
    return ok(requirement, `${requirement.title} added.`);
  }),

  updateRequirement: writeAction(async (id, data) => ok(await rpc('update_requirement', { p_id: id, p_data: pick(data, FIELDS) }), 'Checklist entry saved.')),

  deleteRequirement: writeAction(async (id) => {
    const { title, storageKeys } = await rpc('delete_requirement', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, `${title} removed.`);
  }),
};
