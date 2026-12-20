import { NOTE_VISIBILITY } from '@/config';
import { requireAllowed, requireValid } from '@/data/checks';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { canViewNote, canViewNotes } from '@/domain/permissions';
import { validateNote } from '@/domain/validation';
import { ok } from '@/lib/result';

const TABLE = { client: 'clients', project: 'projects', idea: 'projectIdeas', requirement: 'checklistRequirements' };
const noteView = (note, views) => ({ ...note, author: views.userRef(note.authorId), documents: views.documentsOf('note', note.id) });
const visibilityOf = (value) => (value === NOTE_VISIBILITY.PRIVATE ? NOTE_VISIBILITY.PRIVATE : NOTE_VISIBILITY.TEAM);

export const notesService = {
  /** @param entityType 'client' | 'project' | 'idea' | 'requirement' */
  getNotes: readAction([...PROJECT_TABLES, 'projectIdeas'], ({ access, db, views, requireFound }, entityType, entityId) => {
    requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
    const scope = views.entityScope(entityType, entityId);
    requireAllowed(canViewNotes(access, scope), 'You do not have access to these notes.');
    return db.list('notes', (note) => note.entityType === entityType && note.entityId === entityId && canViewNote(access, note, scope))
      .sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt.localeCompare(a.createdAt)).map((note) => noteView(note, views));
  }),

  createNote: writeAction(async (entityType, entityId, data) => {
    requireValid(validateNote(data));
    return ok(await rpc('create_note', { p_entity_type: entityType, p_entity_id: entityId, p_body: data.body, p_visibility: visibilityOf(data.visibility) }), 'Note added.');
  }),

  updateNote: writeAction(async (id, data) => {
    requireValid(validateNote(data));
    return ok(await rpc('update_note', { p_id: id, p_body: data.body, p_visibility: data.visibility ?? null }), 'Note saved.');
  }),

  setNotePinned: writeAction(async (id, isPinned) => ok(await rpc('set_note_pinned', { p_id: id, p_pinned: isPinned }), isPinned ? 'Note pinned.' : 'Note unpinned.')),

  deleteNote: writeAction(async (id) => {
    const { storageKeys } = await rpc('delete_note', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, 'Note deleted.');
  }),
};
