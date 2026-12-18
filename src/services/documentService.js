import { DOCUMENT_STATUS, REQUIREMENT_STATUS_BY_ID } from '@/config';
import { db } from '@/data/mock/database';
import { fileVault } from '@/data/mock/fileVault';
import { logActivity, mockAction, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { clientRef, documentView, documentsOf, entityScope, versionView, visibleProjects } from '@/data/mock/views';
import { canViewRequirement, documentAbilities } from '@/domain/permissions';
import { fileProblem, validateDocument, validateLink, validateReviewComment } from '@/domain/validation';
import { plural } from '@/lib/format';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

const TABLE = { requirement: 'checklistRequirements', client: 'clients', idea: 'projectIdeas', note: 'notes', project: 'projects' };
const UNREVIEWED = { status: DOCUMENT_STATUS.UPLOADED, reviewComment: '', reviewedById: null, reviewedAt: null };

/** Find what a document hangs off and check one ability on it. */
function requireOwner(access, entityType, entityId, ability) {
  requireFound(TABLE[entityType], entityId, entityType === 'requirement' ? 'checklist entry' : entityType);
  const scope = entityScope(entityType, entityId);
  requireAllowed(documentAbilities(access, scope)[ability]);
  const clientId = scope.project?.clientId ?? scope.client?.id ?? scope.idea?.clientId ?? null;
  return { scope, clientId, projectId: scope.project?.id ?? null, requirementId: scope.requirement?.id ?? null, place: scope.project?.name ?? scope.idea?.title ?? clientRef(clientId).name };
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

export const documentService = {
  getDocuments: mockAction((access, requirementId) => {
    requireOwner(access, 'requirement', requirementId, 'view');
    return documentsOf('requirement', requirementId);
  }),

  /** Documents of a client, idea, note or project. @param entityType 'client' | 'idea' | 'note' | 'project' */
  getAttachments: mockAction((access, entityType, entityId) => {
    requireOwner(access, entityType, entityId, 'view');
    return documentsOf(entityType, entityId);
  }),

  /** Checklist documents across every project the caller can see, newest first. */
  getAllDocuments: mockAction((access, { status, projectId, query } = {}) => {
    const projects = new Map(visibleProjects(access).map((project) => [project.id, project]));
    const text = query?.trim().toLowerCase();
    return db.list('documents', (doc) => doc.entityType === 'requirement' && projects.has(doc.projectId)
      && (!status || doc.status === status) && (!projectId || doc.projectId === projectId))
      .map((doc) => ({ ...documentView(doc), ...entityScope('requirement', doc.entityId), client: clientRef(doc.clientId) }))
      .filter((doc) => canViewRequirement(access, doc.project, doc.requirement) && !doc.requirement.isNotApplicable
        && (!text || `${doc.name} ${doc.requirement.title} ${doc.project.name} ${doc.project.code} ${doc.client.name}`.toLowerCase().includes(text)))
      .sort((a, b) => b.currentVersion.createdAt.localeCompare(a.currentVersion.createdAt));
  }),

  /** @param options {onProgress?: (percent:number) => void} */
  uploadDocument: mockAction((access, requirementId, files, options) => upload(access, 'requirement', requirementId, files, options)),
  /** @param options {onProgress?, category?} */
  uploadAttachment: mockAction((access, entityType, entityId, files, options) => upload(access, entityType, entityId, files, options)),

  addLink: mockAction((access, requirementId, data) => {
    const owner = requireOwner(access, 'requirement', requirementId, 'upload');
    requireValid(validateLink(data));
    const document = insertDocument(owner, 'requirement', requirementId, { kind: 'link', name: data.name.trim(), description: data.description ?? '' });
    const version = addVersion(access, document.id, 1, { name: data.name.trim() }, { url: data.url });
    reopenRequirement('requirement', requirementId);
    logActivity(access, 'document.linked', target(document, owner), `added the link ${document.name} to ${owner.place}`);
    return ok(documentView(db.update('documents', document.id, { currentVersionId: version.id })), 'Link added.');
  }),

  /** Use a client-level document as evidence without uploading it again. */
  referenceClientDocument: mockAction((access, requirementId, { documentId }) => {
    const owner = requireOwner(access, 'requirement', requirementId, 'upload');
    if (!documentId) requireValid({ documentId: 'Choose a document.' });
    const { document: source } = load(access, documentId, 'view');
    requireNoConflict(source.entityType !== 'client' || source.entityId !== owner.clientId, 'Choose a document that belongs to this client.');
    requireNoConflict(db.list('documents', (doc) => doc.entityId === requirementId && doc.sourceDocumentId === documentId).length > 0, 'This entry already uses that document.');
    const document = insertDocument(owner, 'requirement', requirementId, { name: source.name, kind: source.kind, sourceDocumentId: source.id });
    reopenRequirement('requirement', requirementId);
    logActivity(access, 'document.referenced', target(document, owner), `used the client document ${source.name} in ${owner.place}`);
    return ok(documentView(document), `${source.name} added from client documents.`);
  }),

  updateDocument: mockAction((access, documentId, data) => {
    const { document, owner } = load(access, documentId, 'edit');
    requireValid(validateDocument({ ...document, ...data }));
    const next = db.update('documents', documentId, pick(data, ['name', 'description', 'category']));
    logActivity(access, 'document.updated', target(document, owner), `edited the details of ${next.name}`);
    return ok(documentView(next), 'Document details saved.');
  }),

  /** Adds a new version and returns the document to Uploaded. Older versions move to document history. */
  replaceDocument: mockAction(async (access, documentId, file, { onProgress } = {}) => {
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
  }),

  updateDocumentStatus: mockAction((access, documentId, status, { comment = '' } = {}) => {
    const { document, owner } = load(access, documentId, 'review');
    const needsRevision = status === DOCUMENT_STATUS.REVISION_REQUIRED;
    if (needsRevision) requireValid(validateReviewComment({ comment }));
    const next = db.update('documents', documentId, {
      status, reviewComment: needsRevision ? comment.trim() : '', reviewedById: access.user.id, reviewedAt: new Date().toISOString(),
    });
    const { label } = REQUIREMENT_STATUS_BY_ID[status];
    logActivity(access, `document.${status}`, target(document, owner), `marked ${document.name} as ${label} in ${owner.place}`);
    return ok(documentView(next), `${document.name} marked as ${label}.`);
  }),

  getDocumentVersions: mockAction((access, documentId) => {
    const { document } = load(access, documentId, 'history');
    return db.list('documentVersions', (v) => v.documentId === (document.sourceDocumentId ?? documentId))
      .sort((a, b) => b.versionNumber - a.versionNumber).map(versionView);
  }),

  deleteDocument: mockAction((access, documentId) => {
    const { document, owner } = load(access, documentId, 'delete');
    const uses = db.list('documents', (doc) => doc.sourceDocumentId === documentId).length;
    requireNoConflict(uses > 0, `${document.name} is used in ${plural(uses, 'project entry', 'project entries')}. Remove it there first.`);
    db.remove('documentVersions', (v) => v.documentId === documentId);
    db.remove('documents', (doc) => doc.id === documentId);
    logActivity(access, 'document.deleted', target(document, owner), `deleted ${document.name} from ${owner.place}`);
    return ok(null, document.sourceDocumentId ? `${document.name} removed from this entry.` : `${document.name} deleted.`);
  }),
};
