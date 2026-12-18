import { NOTE_VISIBILITY } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, requireAllowed, requireFound, requireValid } from '@/data/mock/mockAction';
import { documentsOf, entityScope, userRef } from '@/data/mock/views';
import { canAddNote, canDeleteNote, canEditNote, canViewNote, canViewNotes } from '@/domain/permissions';
import { validateNote } from '@/domain/validation';
import { ok } from '@/lib/result';

const TABLE = { client: 'clients', project: 'projects', idea: 'projectIdeas', requirement: 'checklistRequirements' };
const noteView = (note) => ({ ...note, author: userRef(note.authorId), documents: documentsOf('note', note.id) });
const visibilityOf = (value) => (value === NOTE_VISIBILITY.PRIVATE ? NOTE_VISIBILITY.PRIVATE : NOTE_VISIBILITY.TEAM);

function scopeFor(entityType, entityId) {
  requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  return entityScope(entityType, entityId);
}

export const notesService = {
  /** @param entityType 'client' | 'project' | 'idea' | 'requirement' */
  getNotes: mockAction((access, entityType, entityId) => {
    const scope = scopeFor(entityType, entityId);
    requireAllowed(canViewNotes(access, scope), 'You do not have access to these notes.');
    return db.list('notes', (note) => note.entityType === entityType && note.entityId === entityId && canViewNote(access, note, scope))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt.localeCompare(a.createdAt)).map(noteView);
  }),

  createNote: mockAction((access, entityType, entityId, data) => {
    const scope = scopeFor(entityType, entityId);
    requireAllowed(canAddNote(access, scope));
    requireValid(validateNote(data));
    const note = db.insert('notes', 'note', {
      entityType, entityId, projectId: scope.project?.id ?? null, authorId: access.user.id, body: data.body.trim(),
      visibility: visibilityOf(data.visibility), isPinned: false, editedAt: null,
    });
    if (note.visibility === NOTE_VISIBILITY.TEAM) {
      logActivity(access, 'note.created', {
        entityType, entityId, projectId: note.projectId, requirementId: scope.requirement?.id ?? null,
        clientId: scope.project?.clientId ?? scope.client?.id ?? scope.idea?.clientId,
      }, `wrote a note on ${scope.requirement?.title ?? scope.project?.name ?? scope.idea?.title ?? scope.client?.name}`);
    }
    return ok(noteView(note), 'Note added.');
  }),

  updateNote: mockAction((access, id, data) => {
    const note = requireFound('notes', id, 'note');
    requireAllowed(canEditNote(access, note), 'You can edit only your own notes.');
    requireValid(validateNote(data));
    return ok(noteView(db.update('notes', id, { body: data.body.trim(), visibility: visibilityOf(data.visibility ?? note.visibility), editedAt: new Date().toISOString() })), 'Note saved.');
  }),

  setNotePinned: mockAction((access, id, isPinned) => {
    const note = requireFound('notes', id, 'note');
    const scope = scopeFor(note.entityType, note.entityId);
    requireAllowed(canAddNote(access, scope) && canViewNote(access, note, scope));
    return ok(noteView(db.update('notes', id, { isPinned })), isPinned ? 'Note pinned.' : 'Note unpinned.');
  }),

  deleteNote: mockAction((access, id) => {
    const note = requireFound('notes', id, 'note');
    requireAllowed(canDeleteNote(access, note), 'You can delete only your own notes.');
    const documentIds = new Set(db.list('documents', (doc) => doc.entityType === 'note' && doc.entityId === id).map((doc) => doc.id));
    db.remove('documentVersions', (version) => documentIds.has(version.documentId));
    db.remove('documents', (doc) => documentIds.has(doc.id));
    db.remove('notes', (item) => item.id === id);
    return ok(null, 'Note deleted.');
  }),
};
