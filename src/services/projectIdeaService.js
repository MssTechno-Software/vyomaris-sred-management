import { IDEA_STATUS, IDEA_STATUS_BY_ID, NOTE_VISIBILITY, PERMISSION } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { ideaView, projectView } from '@/data/mock/views';
import { canViewClient, canViewIdea, hasPermission } from '@/domain/permissions';
import { validateIdea } from '@/domain/validation';
import { ok } from '@/lib/result';
import { createProjectRecord } from './projectService';

const FIELDS = ['title', 'description', 'uncertainties', 'researchPossibilities'];
const target = (idea) => ({ entityType: 'projectIdea', entityId: idea.id, clientId: idea.clientId });

function requireOpenIdea(id) {
  const idea = requireFound('projectIdeas', id, 'idea');
  requireNoConflict(idea.status === IDEA_STATUS.CONVERTED, 'This idea has already been converted to a project.');
  return idea;
}

export const projectIdeaService = {
  getIdeas: mockAction((access, { clientId, status } = {}) =>
    db.list('projectIdeas', (idea) => canViewIdea(access, idea)
      && (!clientId || idea.clientId === clientId) && (!status || idea.status === status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(ideaView)),

  createIdea: mockAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.IDEA_SUBMIT));
    const client = requireFound('clients', data.clientId, 'client');
    requireAllowed(canViewClient(access, client), 'You do not have access to this client.');
    requireValid(validateIdea(data));
    const idea = db.insert('projectIdeas', 'idea', {
      uncertainties: '', researchPossibilities: '', ...pick(data, FIELDS), clientId: client.id, submittedById: access.user.id,
      status: IDEA_STATUS.POTENTIAL, decidedById: null, decidedAt: null, projectId: null,
    });
    logActivity(access, 'idea.created', target(idea), `added the idea ${idea.title}`);
    return ok(ideaView(idea), 'Idea added.');
  }),

  updateIdea: mockAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.IDEA_SUBMIT));
    const current = requireOpenIdea(id);
    requireValid(validateIdea({ ...current, ...data }));
    const idea = db.update('projectIdeas', id, pick(data, FIELDS));
    logActivity(access, 'idea.updated', target(idea), `updated the idea ${idea.title}`);
    return ok(ideaView(idea), 'Idea saved.');
  }),

  updateIdeaStatus: mockAction((access, id, status) => {
    requireAllowed(hasPermission(access, PERMISSION.IDEA_DECIDE));
    requireOpenIdea(id);
    const idea = db.update('projectIdeas', id, { status, decidedById: access.user.id, decidedAt: new Date().toISOString() });
    const { label } = IDEA_STATUS_BY_ID[status];
    logActivity(access, `idea.${status}`, target(idea), `marked the idea ${idea.title} as ${label}`);
    return ok(ideaView(idea), `Idea marked as ${label}.`);
  }),

  /**
   * One operation, so an idea can never be half converted. Notes are copied as private notes, so the
   * team does not suddenly see early client discussions. Attachments move without a second upload.
   */
  convertIdeaToProject: mockAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.PROJECT_CREATE) && hasPermission(access, PERMISSION.IDEA_DECIDE));
    const idea = requireOpenIdea(id);
    requireNoConflict(idea.status === IDEA_STATUS.REJECTED, 'This idea was rejected. Mark it as Potential or Approved first.');
    const project = createProjectRecord({ ...data, clientId: idea.clientId, ideaId: idea.id });
    db.list('notes', (note) => note.entityType === 'idea' && note.entityId === id).forEach(({ authorId, body, isPinned }) =>
      db.insert('notes', 'note', { entityType: 'project', entityId: project.id, projectId: project.id, authorId, body, isPinned, visibility: NOTE_VISIBILITY.PRIVATE, editedAt: null }));
    db.list('documents', (doc) => doc.entityType === 'idea' && doc.entityId === id).forEach(({ id: documentId, createdAt, updatedAt, ...document }) =>
      db.insert('documents', 'doc', { ...document, entityType: 'project', entityId: project.id, projectId: project.id, clientId: idea.clientId, sourceDocumentId: document.sourceDocumentId ?? documentId }));
    db.update('projectIdeas', id, { status: IDEA_STATUS.CONVERTED, projectId: project.id });
    logActivity(access, 'idea.converted', { entityType: 'project', entityId: project.id, projectId: project.id, clientId: idea.clientId }, `converted the idea ${idea.title} to ${project.code}`);
    return ok(projectView(access, project), `${project.code} created from the idea.`);
  }),
};
