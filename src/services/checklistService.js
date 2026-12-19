import { DOCUMENT_STATUS, REQUIREMENT_STATUS, REQUIREMENT_STATUS_BY_ID, STAGE_BY_KEY } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { entityScope, requirementViewById } from '@/data/mock/views';
import { canEditProject, canReviewDocument, canViewProject } from '@/domain/permissions';
import { validateRequirement, validateReviewComment } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['title', 'description', 'isRequired'];
const target = (item, project) => ({ entityType: 'checklistRequirement', entityId: item.id, requirementId: item.id, projectId: project.id, clientId: project.clientId });

function load(id) {
  requireFound('checklistRequirements', id, 'checklist entry');
  const { requirement, project } = entityScope('requirement', id);
  return { requirement, project };
}

export const checklistService = {
  /** The five stages of a project, with the requirements and documents this person may see. */
  getChecklist: readAction(PROJECT_TABLES, ({ access, views, requireFound: find }, projectId) => {
    const project = find('projects', projectId, 'project');
    requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
    return views.stagesWithRequirements(access, project);
  }, (projectId) => projectId),

  /** Sets the documentation status by hand. Never changes the project's Kanban stage. */
  updateRequirementStatus: writeAction((access, id, status, { comment = '' } = {}) => {
    const { requirement, project } = load(id);
    requireAllowed(canReviewDocument(access, project, requirement), 'You do not have permission to review this entry.');
    const documents = db.list('documents', (doc) => doc.entityType === 'requirement' && doc.entityId === id);
    if (status === REQUIREMENT_STATUS.NOT_APPLICABLE) {
      db.update('checklistRequirements', id, { isNotApplicable: true });
    } else if (status === REQUIREMENT_STATUS.PENDING) {
      requireNoConflict(documents.length > 0, 'This entry has documents, so it cannot be Pending. Delete them first.');
      db.update('checklistRequirements', id, { isNotApplicable: false });
    } else {
      requireNoConflict(!documents.length, 'Upload a document or add a link before setting this status.');
      const needsRevision = status === DOCUMENT_STATUS.REVISION_REQUIRED;
      if (needsRevision) requireValid(validateReviewComment({ comment }));
      const isReview = status !== DOCUMENT_STATUS.UPLOADED;
      db.update('checklistRequirements', id, { isNotApplicable: false });
      documents.forEach((doc) => db.update('documents', doc.id, {
        status, reviewComment: needsRevision ? comment.trim() : '',
        reviewedById: isReview ? access.user.id : null, reviewedAt: isReview ? new Date().toISOString() : null,
      }));
    }
    const { label } = REQUIREMENT_STATUS_BY_ID[status];
    logActivity(access, 'requirement.statusChanged', target(requirement, project), `marked ${requirement.title} as ${label} in ${project.name}`);
    return ok(requirementViewById(id), `${requirement.title} marked as ${label}.`);
  }, async (id, status, { comment = '' } = {}) => {
    const requirement = await rpc('update_requirement_status', { p_id: id, p_status: status, p_comment: comment });
    return ok(requirement, `${requirement.title} marked as ${REQUIREMENT_STATUS_BY_ID[status].label}.`);
  }),

  /** Additions are optional unless the person says otherwise, so the approved checklist keeps its meaning. */
  createRequirement: writeAction((access, documentationStageId, data) => {
    const stage = requireFound('documentationStages', documentationStageId, 'stage');
    const project = requireFound('projects', stage.projectId, 'project');
    requireAllowed(canEditProject(access, project));
    requireValid(validateRequirement(data));
    const { items } = STAGE_BY_KEY[stage.key];
    const item = items.find(({ number }) => number === Number(data.itemNumber)) ?? items[0];
    const siblings = db.list('checklistRequirements', (r) => r.projectId === project.id);
    const requirement = db.insert('checklistRequirements', 'req', {
      description: '', isRequired: false, ...pick(data, FIELDS), projectId: project.id, documentationStageId: stage.id, itemNumber: item.number,
      position: Math.max(0, ...siblings.map((r) => r.position)) + 1, isConfidential: item.requirements.every((r) => r.isConfidential),
      isQuestionnaire: false, isLink: false, isNotApplicable: false,
    });
    logActivity(access, 'requirement.created', target(requirement, project), `added ${requirement.title} to the checklist of ${project.name}`);
    return ok(requirementViewById(requirement.id), `${requirement.title} added.`);
  }, async (documentationStageId, data) => {
    requireValid(validateRequirement(data));
    const requirement = await rpc('create_requirement', { p_stage_id: documentationStageId, p_data: pick(data, [...FIELDS, 'itemNumber']) });
    return ok(requirement, `${requirement.title} added.`);
  }),

  updateRequirement: writeAction((access, id, data) => {
    const { requirement, project } = load(id);
    requireAllowed(canEditProject(access, project));
    requireValid(validateRequirement({ ...requirement, ...data }));
    const next = db.update('checklistRequirements', id, pick(data, FIELDS));
    logActivity(access, 'requirement.updated', target(next, project), `updated ${next.title} in ${project.name}`);
    return ok(requirementViewById(id), 'Checklist entry saved.');
  }, async (id, data) => ok(await rpc('update_requirement', { p_id: id, p_data: pick(data, FIELDS) }), 'Checklist entry saved.')),

  deleteRequirement: writeAction((access, id) => {
    const { requirement, project } = load(id);
    requireAllowed(canEditProject(access, project));
    requireNoConflict(db.list('documents', (doc) => doc.entityId === id).length > 0, 'This entry has documents. Delete them first, or mark it Not Applicable.');
    db.remove('notes', (note) => note.entityType === 'requirement' && note.entityId === id);
    db.remove('checklistRequirements', (r) => r.id === id);
    logActivity(access, 'requirement.deleted', { ...target(requirement, project), requirementId: null }, `removed a checklist entry from ${project.name}`);
    return ok(null, `${requirement.title} removed.`);
  }, async (id) => {
    const { title, storageKeys } = await rpc('delete_requirement', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, `${title} removed.`);
  }),
};
