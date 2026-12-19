import { NOTE_VISIBILITY } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, requireAllowed, requireFound, requireValid } from '@/data/mock/mockAction';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { entityScope, views as demoViews } from '@/data/mock/views';
import { canAddNote, canDeleteNote, canEditNote, canViewNote, canViewNotes } from '@/domain/permissions';
import { validateNote } from '@/domain/validation';
import { ok } from '@/lib/result';

const TABLE = { client: 'clients', project: 'projects', idea: 'projectIdeas', requirement: 'checklistRequirements' };
const noteView = (note, views = demoViews) => ({ ...note, author: views.userRef(note.authorId), documents: views.documentsOf('note', note.id) });
const visibilityOf = (value) => (value === NOTE_VISIBILITY.PRIVATE ? NOTE_VISIBILITY.PRIVATE : NOTE_VISIBILITY.TEAM);

function scopeFor(entityType, entityId) {
  requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  return entityScope(entityType, entityId);
}

export const notesService = {
  /** @param entityType 'client' | 'project' | 'idea' | 'requirement' */
  getNotes: readAction([...PROJECT_TABLES, 'clients', 'projectIdeas'], ({ access, db, views, requireFound: find }, entityType, entityId) => {
    find(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
    const scope = views.entityScope(entityType, entityId);
    requireAllowed(canViewNotes(access, scope), 'You do not have access to these notes.');
    return db.list('notes', (note) => note.entityType === entityType && note.entityId === entityId && canViewNote(access, note, scope))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt.localeCompare(a.createdAt)).map((note) => noteView(note, views));
  }),

  createNote: writeAction((access, entityType, entityId, data) => {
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
  }, async (entityType, entityId, data) => {
    requireValid(validateNote(data));
    return ok(await rpc('create_note', { p_entity_type: entityType, p_entity_id: entityId, p_body: data.body, p_visibility: visibilityOf(data.visibility) }), 'Note added.');
  }),

  updateNote: writeAction((access, id, data) => {
    const note = requireFound('notes', id, 'note');
    requireAllowed(canEditNote(access, note), 'You can edit only your own notes.');
    requireValid(validateNote(data));
    return ok(noteView(db.update('notes', id, { body: data.body.trim(), visibility: visibilityOf(data.visibility ?? note.visibility), editedAt: new Date().toISOString() })), 'Note saved.');
  }, async (id, data) => {
    requireValid(validateNote(data));
    return ok(await rpc('update_note', { p_id: id, p_body: data.body, p_visibility: data.visibility ?? null }), 'Note saved.');
  }),

  setNotePinned: writeAction((access, id, isPinned) => {
    const note = requireFound('notes', id, 'note');
    const scope = scopeFor(note.entityType, note.entityId);
    requireAllowed(canAddNote(access, scope) && canViewNote(access, note, scope));
    return ok(noteView(db.update('notes', id, { isPinned })), isPinned ? 'Note pinned.' : 'Note unpinned.');
  }, async (id, isPinned) => ok(await rpc('set_note_pinned', { p_id: id, p_pinned: isPinned }), isPinned ? 'Note pinned.' : 'Note unpinned.')),

  deleteNote: writeAction((access, id) => {
    const note = requireFound('notes', id, 'note');
    requireAllowed(canDeleteNote(access, note), 'You can delete only your own notes.');
    const documentIds = new Set(db.list('documents', (doc) => doc.entityType === 'note' && doc.entityId === id).map((doc) => doc.id));
    db.remove('documentVersions', (version) => documentIds.has(version.documentId));
    db.remove('documents', (doc) => documentIds.has(doc.id));
    db.remove('notes', (item) => item.id === id);
    return ok(null, 'Note deleted.');
  }, async (id) => {
    const { storageKeys } = await rpc('delete_note', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, 'Note deleted.');
  }),
};
