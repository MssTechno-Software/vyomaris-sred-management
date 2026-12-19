import { DOCUMENT_STATUS, REQUIREMENT_STATUS_BY_ID } from '@/config';
import { db } from '@/data/mock/database';
import { fileVault } from '@/data/mock/fileVault';
import { logActivity, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { PROJECT_TABLES, readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles, storeFile } from '@/data/supabase/files';
import { clientRef, documentView, entityScope } from '@/data/mock/views';
import { canViewRequirement, documentAbilities } from '@/domain/permissions';
import { fileProblem, validateDocument, validateLink, validateReviewComment } from '@/domain/validation';
import { plural } from '@/lib/format';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

const TABLE = { requirement: 'checklistRequirements', client: 'clients', idea: 'projectIdeas', note: 'notes', project: 'projects' };
/** Everything needed to find what a document hangs off. */
const OWNER_TABLES = [...PROJECT_TABLES, 'clients', 'projectIdeas'];
const UNREVIEWED = { status: DOCUMENT_STATUS.UPLOADED, reviewComment: '', reviewedById: null, reviewedAt: null };

/** Find what a document hangs off and check one ability on it. */
function requireOwner(access, entityType, entityId, ability) {
  requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  const scope = entityScope(entityType, entityId);
  requireAllowed(documentAbilities(access, scope)[ability]);
  const clientId = scope.project?.clientId ?? scope.client?.id ?? scope.idea?.clientId ?? null;
  return { scope, clientId, projectId: scope.project?.id ?? null, requirementId: scope.requirement?.id ?? null, place: scope.project?.name ?? scope.idea?.title ?? clientRef(clientId).name };
}
/** The same check for reads, over whichever data source is in use. */
function requireReadable({ access, views, requireFound: find }, entityType, entityId, ability = 'view') {
  find(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  requireAllowed(documentAbilities(access, views.entityScope(entityType, entityId))[ability]);
}
function load(access, id, ability) {
  const document = requireFound('documents', id, 'document');
  return { document, owner: requireOwner(access, document.entityType, document.entityId, ability) };
}
const target = (document, { clientId, projectId, requirementId }) => ({ entityType: 'document', entityId: document.id, clientId, projectId, requirementId });

function requireGoodFiles(files) {
  const problem = files.map(fileProblem).find(Boolean);
  if (problem) throw new ServiceError(ERROR_CODE.VALIDATION, problem);
}
/** Version rows hold metadata and a storageKey. The bytes live elsewhere. */
const addVersion = (access, documentId, versionNumber, { name, type = '', size = 0 }, { storageKey = null, url = null }) =>
  db.insert('documentVersions', 'ver', { documentId, versionNumber, fileName: name, mimeType: type, sizeBytes: size, storageKey, url, uploadedById: access.user.id });
const newStorageKey = () => `session/${Date.now()}-${Math.random().toString(36).slice(2)}`;

const insertDocument = (owner, entityType, entityId, fields) => db.insert('documents', 'doc', {
  entityType, entityId, clientId: owner.clientId, projectId: owner.projectId, sourceDocumentId: null, kind: 'file', category: '', description: '',
  currentVersionId: null, ...UNREVIEWED, ...fields,
});
/** New evidence means the entry applies after all. */
const reopenRequirement = (entityType, entityId) => {
  if (entityType === 'requirement') db.update('checklistRequirements', entityId, { isNotApplicable: false });
};

async function upload(access, entityType, entityId, files, { onProgress = () => {}, category = '' } = {}) {
  const list = Array.from(files);
  const owner = requireOwner(access, entityType, entityId, 'upload');
  requireGoodFiles(list);
  const created = [];
  for (const [index, file] of list.entries()) {
    const storageKey = newStorageKey();
    await fileVault.put(storageKey, file, (percent) => onProgress(Math.round((index * 100 + percent) / list.length)));
    const document = insertDocument(owner, entityType, entityId, { name: file.name.replace(/\.[^.]+$/, ''), category });
    const version = addVersion(access, document.id, 1, file, { storageKey });
    created.push(documentView(db.update('documents', document.id, { currentVersionId: version.id })));
    logActivity(access, 'document.uploaded', target(document, owner), `uploaded ${file.name} to ${owner.place}`);
  }
  reopenRequirement(entityType, entityId);
  return ok(created, `${plural(created.length, 'file')} uploaded.`);
}

/** Where a replacement belongs in storage. */
async function documentOwner(documentId) {
  const { tables } = await rpc('read_data', { p_tables: ['documents'] });
  const row = tables.documents.find((item) => item.id === documentId);
  if (!row) throw new ServiceError(ERROR_CODE.NOT_FOUND, 'This document does not exist, or you do not have access to it.');
  return { entityType: row.entity_type, entityId: row.entity_id };
}

/** Each file is stored, then registered, so a failure part-way keeps the files that already succeeded. */
async function uploadLive(entityType, entityId, files, { onProgress = () => {}, category = '' } = {}) {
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
  uploadDocument: writeAction((access, requirementId, files, options) => upload(access, 'requirement', requirementId, files, options),
    (requirementId, files, options) => uploadLive('requirement', requirementId, files, options)),
  /** @param options {onProgress?, category?} */
  uploadAttachment: writeAction((access, entityType, entityId, files, options) => upload(access, entityType, entityId, files, options), uploadLive),

  addLink: writeAction((access, requirementId, data) => {
    const owner = requireOwner(access, 'requirement', requirementId, 'upload');
    requireValid(validateLink(data));
    const document = insertDocument(owner, 'requirement', requirementId, { kind: 'link', name: data.name.trim(), description: data.description ?? '' });
    const version = addVersion(access, document.id, 1, { name: data.name.trim() }, { url: data.url });
    reopenRequirement('requirement', requirementId);
    logActivity(access, 'document.linked', target(document, owner), `added the link ${document.name} to ${owner.place}`);
    return ok(documentView(db.update('documents', document.id, { currentVersionId: version.id })), 'Link added.');
  }, async (requirementId, data) => {
    requireValid(validateLink(data));
    return ok(await rpc('add_link', { p_requirement_id: requirementId, p_data: pick(data, ['name', 'url', 'description']) }), 'Link added.');
  }),

  /** Use a client-level document as evidence without uploading it again. */
  referenceClientDocument: writeAction((access, requirementId, { documentId }) => {
    const owner = requireOwner(access, 'requirement', requirementId, 'upload');
    if (!documentId) requireValid({ documentId: 'Choose a document.' });
    const { document: source } = load(access, documentId, 'view');
    requireNoConflict(source.entityType !== 'client' || source.entityId !== owner.clientId, 'Choose a document that belongs to this client.');
    requireNoConflict(db.list('documents', (doc) => doc.entityId === requirementId && doc.sourceDocumentId === documentId).length > 0, 'This entry already uses that document.');
    const document = insertDocument(owner, 'requirement', requirementId, { name: source.name, kind: source.kind, sourceDocumentId: source.id });
    reopenRequirement('requirement', requirementId);
    logActivity(access, 'document.referenced', target(document, owner), `used the client document ${source.name} in ${owner.place}`);
    return ok(documentView(document), `${source.name} added from client documents.`);
  }, async (requirementId, { documentId }) => {
    if (!documentId) requireValid({ documentId: 'Choose a document.' });
    const document = await rpc('reference_client_document', { p_requirement_id: requirementId, p_document_id: documentId });
    return ok(document, `${document.name} added from client documents.`);
  }),

  updateDocument: writeAction((access, documentId, data) => {
    const { document, owner } = load(access, documentId, 'edit');
    requireValid(validateDocument({ ...document, ...data }));
    const next = db.update('documents', documentId, pick(data, ['name', 'description', 'category']));
    logActivity(access, 'document.updated', target(document, owner), `edited the details of ${next.name}`);
    return ok(documentView(next), 'Document details saved.');
  }, async (documentId, data) => ok(await rpc('update_document', { p_id: documentId, p_data: pick(data, ['name', 'description', 'category']) }), 'Document details saved.')),

  /** Adds a new version and returns the document to Uploaded. Older versions move to document history. */
  replaceDocument: writeAction(async (access, documentId, file, { onProgress } = {}) => {
    const { document, owner } = load(access, documentId, 'upload');
    requireNoConflict(document.sourceDocumentId || document.kind === 'link', 'Only uploaded files can be replaced here.');
    requireGoodFiles([file]);
    const storageKey = newStorageKey();
    await fileVault.put(storageKey, file, onProgress);
    const versions = db.list('documentVersions', (v) => v.documentId === documentId);
    const version = addVersion(access, documentId, Math.max(...versions.map((v) => v.versionNumber)) + 1, file, { storageKey });
    const next = db.update('documents', documentId, { currentVersionId: version.id, ...UNREVIEWED });
    logActivity(access, 'document.replaced', target(document, owner), `replaced ${document.name} in ${owner.place}`);
    return ok(documentView(next), `${document.name} replaced.`);
  }, async (documentId, file, { onProgress = () => {} } = {}) => {
    requireGoodFiles([file]);
    const { entityType, entityId } = await documentOwner(documentId);
    onProgress(0);
    const document = await storeFile(entityType, entityId, file, (key) => rpc('replace_document', { p_id: documentId, p_storage_key: key, p_file_name: file.name }));
    onProgress(100);
    return ok(document, `${document.name} replaced.`);
  }),

  updateDocumentStatus: writeAction((access, documentId, status, { comment = '' } = {}) => {
    const { document, owner } = load(access, documentId, 'review');
    const needsRevision = status === DOCUMENT_STATUS.REVISION_REQUIRED;
    if (needsRevision) requireValid(validateReviewComment({ comment }));
    const next = db.update('documents', documentId, {
      status, reviewComment: needsRevision ? comment.trim() : '', reviewedById: access.user.id, reviewedAt: new Date().toISOString(),
    });
    const { label } = REQUIREMENT_STATUS_BY_ID[status];
    logActivity(access, `document.${status}`, target(document, owner), `marked ${document.name} as ${label} in ${owner.place}`);
    return ok(documentView(next), `${document.name} marked as ${label}.`);
  }, async (documentId, status, { comment = '' } = {}) => {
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

  deleteDocument: writeAction((access, documentId) => {
    const { document, owner } = load(access, documentId, 'delete');
    const uses = db.list('documents', (doc) => doc.sourceDocumentId === documentId).length;
    requireNoConflict(uses > 0, `${document.name} is used in ${plural(uses, 'project entry', 'project entries')}. Remove it there first.`);
    db.remove('documentVersions', (v) => v.documentId === documentId);
    db.remove('documents', (doc) => doc.id === documentId);
    logActivity(access, 'document.deleted', target(document, owner), `deleted ${document.name} from ${owner.place}`);
    return ok(null, document.sourceDocumentId ? `${document.name} removed from this entry.` : `${document.name} deleted.`);
  }, async (documentId) => {
    const { name, isReference, storageKeys } = await rpc('delete_document', { p_id: documentId });
    await removeFiles(storageKeys);
    return ok(null, isReference ? `${name} removed from this entry.` : `${name} deleted.`);
  }),
};
