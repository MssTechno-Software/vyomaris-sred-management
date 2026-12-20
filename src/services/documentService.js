import { REQUIREMENT_STATUS_BY_ID } from '@/config';
import { pick, requireAllowed, requireValid } from '@/data/checks';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles, storeFile } from '@/data/supabase/files';
import { canViewRequirement, documentAbilities } from '@/domain/permissions';
import { fileProblem, validateLink } from '@/domain/validation';
import { plural } from '@/lib/format';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

const TABLE = { requirement: 'checklistRequirements', client: 'clients', idea: 'projectIdeas', note: 'notes', project: 'projects' };
/** Everything needed to find what a document hangs off. */
const OWNER_TABLES = [...PROJECT_TABLES, 'projectIdeas'];

/** Find what a document hangs off and check one ability on it. */
function requireReadable({ access, views, requireFound }, entityType, entityId, ability = 'view') {
  requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  requireAllowed(documentAbilities(access, views.entityScope(entityType, entityId))[ability]);
}

function requireGoodFiles(files) {
  const problem = files.map(fileProblem).find(Boolean);
  if (problem) throw new ServiceError(ERROR_CODE.VALIDATION, problem);
}

/** Where a replacement belongs in storage. */
async function documentOwner(documentId) {
  const { tables } = await rpc('read_data', { p_tables: ['documents'] });
  const row = tables.documents.find((item) => item.id === documentId);
  if (!row) throw new ServiceError(ERROR_CODE.NOT_FOUND, 'This document does not exist, or you do not have access to it.');
  return { entityType: row.entity_type, entityId: row.entity_id };
}

/** Each file is stored, then registered, so a failure part-way keeps the files that already succeeded. */
async function upload(entityType, entityId, files, { onProgress = () => {}, category = '' } = {}) {
  const list = Array.from(files);
  requireGoodFiles(list);
  const created = [];
  for (const [index, file] of list.entries()) {
    onProgress(Math.round((index * 100) / list.length));
    try {
      created.push(await storeFile(entityType, entityId, file, (key) => rpc('add_document', {
        p_entity_type: entityType, p_entity_id: entityId, p_storage_key: key, p_file_name: file.name, p_category: category,
      })));
    } catch (error) {
      if (created.length) error.message = `${plural(created.length, 'file')} uploaded, then ${file.name} failed. ${error.message}`;
      throw error;
    }
  }
  onProgress(100);
  return ok(created, `${plural(created.length, 'file')} uploaded.`);
}

export const documentService = {
  getDocuments: readAction(OWNER_TABLES, (context, requirementId) => {
    requireReadable(context, 'requirement', requirementId);
    return context.views.documentsOf('requirement', requirementId);
  }),

  /** Documents of a client, idea, note or project. @param entityType 'client' | 'idea' | 'note' | 'project' */
  getAttachments: readAction(OWNER_TABLES, (context, entityType, entityId) => {
    requireReadable(context, entityType, entityId);
    return context.views.documentsOf(entityType, entityId);
  }),

  /** Checklist documents across every project the caller can see, newest first. */
  getAllDocuments: readAction(PROJECT_TABLES, ({ access, db, views }, { status, projectId, query } = {}) => {
    const projects = new Map(views.visibleProjects(access).map((project) => [project.id, project]));
    const text = query?.trim().toLowerCase();
    return db.list('documents', (doc) => doc.entityType === 'requirement' && projects.has(doc.projectId)
      && (!status || doc.status === status) && (!projectId || doc.projectId === projectId))
      .map((doc) => ({ ...views.documentView(doc), ...views.entityScope('requirement', doc.entityId), client: views.clientRef(doc.clientId) }))
      .filter((doc) => canViewRequirement(access, doc.project, doc.requirement) && !doc.requirement.isNotApplicable
        && (!text || `${doc.name} ${doc.requirement.title} ${doc.project.name} ${doc.project.code} ${doc.client.name}`.toLowerCase().includes(text)))
      .sort((a, b) => b.currentVersion.createdAt.localeCompare(a.currentVersion.createdAt));
  }),

  /** @param options {onProgress?: (percent:number) => void} */
  uploadDocument: writeAction((requirementId, files, options) => upload('requirement', requirementId, files, options)),
  /** @param options {onProgress?, category?} */
  uploadAttachment: writeAction(upload),

  addLink: writeAction(async (requirementId, data) => {
    requireValid(validateLink(data));
    return ok(await rpc('add_link', { p_requirement_id: requirementId, p_data: pick(data, ['name', 'url', 'description']) }), 'Link added.');
  }),

  /** Use a client-level document as evidence without uploading it again. */
  referenceClientDocument: writeAction(async (requirementId, { documentId }) => {
    if (!documentId) requireValid({ documentId: 'Choose a document.' });
    const document = await rpc('reference_client_document', { p_requirement_id: requirementId, p_document_id: documentId });
    return ok(document, `${document.name} added from client documents.`);
  }),

  updateDocument: writeAction(async (documentId, data) => ok(await rpc('update_document', { p_id: documentId, p_data: pick(data, ['name', 'description', 'category']) }), 'Document details saved.')),

  /** Adds a new version and returns the document to Uploaded. Older versions move to document history. */
  replaceDocument: writeAction(async (documentId, file, { onProgress = () => {} } = {}) => {
    requireGoodFiles([file]);
    const { entityType, entityId } = await documentOwner(documentId);
    onProgress(0);
    const document = await storeFile(entityType, entityId, file, (key) => rpc('replace_document', { p_id: documentId, p_storage_key: key, p_file_name: file.name }));
    onProgress(100);
    return ok(document, `${document.name} replaced.`);
  }),

  updateDocumentStatus: writeAction(async (documentId, status, { comment = '' } = {}) => {
    const document = await rpc('update_document_status', { p_id: documentId, p_status: status, p_comment: comment });
    return ok(document, `${document.name} marked as ${REQUIREMENT_STATUS_BY_ID[status].label}.`);
  }),

  getDocumentVersions: readAction(OWNER_TABLES, (context, documentId) => {
    const { db, views } = context;
    const document = context.requireFound('documents', documentId, 'document');
    requireReadable(context, document.entityType, document.entityId, 'history');
    return db.list('documentVersions', (v) => v.documentId === (document.sourceDocumentId ?? documentId))
      .sort((a, b) => b.versionNumber - a.versionNumber).map(views.versionView);
  }),

  deleteDocument: writeAction(async (documentId) => {
    const { name, isReference, storageKeys } = await rpc('delete_document', { p_id: documentId });
    await removeFiles(storageKeys);
    return ok(null, isReference ? `${name} removed from this entry.` : `${name} deleted.`);
  }),
};
