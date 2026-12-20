import { IDEA_STATUS_BY_ID } from '@/config';
import { pick, requireValid } from '@/data/checks';
import { readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { canViewIdea } from '@/domain/permissions';
import { validateIdea, validateProject } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['title', 'description', 'uncertainties', 'researchPossibilities'];

export const projectIdeaService = {
  getIdeas: readAction(['projectIdeas', 'projects', 'documents', 'documentVersions', 'notes'], ({ access, db, views }, { clientId, status } = {}) =>
    db.list('projectIdeas', (idea) => canViewIdea(access, idea)
      && (!clientId || idea.clientId === clientId) && (!status || idea.status === status))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(views.ideaView)),

  createIdea: writeAction(async (data) => {
    requireValid(validateIdea(data));
    return ok(await rpc('save_idea', { p_id: null, p_data: pick(data, [...FIELDS, 'clientId']) }), 'Idea added.');
  }),

  updateIdea: writeAction(async (id, data) => ok(await rpc('save_idea', { p_id: id, p_data: pick(data, FIELDS) }), 'Idea saved.')),

  updateIdeaStatus: writeAction(async (id, status) => ok(await rpc('update_idea_status', { p_id: id, p_status: status }), `Idea marked as ${IDEA_STATUS_BY_ID[status].label}.`)),

  /**
   * One operation, so an idea can never be half converted. Notes are copied as private notes, so the
   * team does not suddenly see early client discussions. Attachments move without a second upload.
   */
  convertIdeaToProject: writeAction(async (id, { clientId, ...data }) => {
    requireValid(validateProject({ ...data, clientId: clientId || 'from the idea' }));
    const project = await rpc('convert_idea', { p_id: id, p_data: data });
    return ok(project, `${project.code} created from the idea.`);
  }),
};
