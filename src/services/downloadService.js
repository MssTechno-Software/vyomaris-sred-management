import { strToU8, zipSync } from 'fflate';
import { ITEM_BY_NUMBER, PERMISSION, REQUIREMENT_STATUS_BY_ID, STAGE_BY_KEY, isClientInformation } from '@/config';
import { requireAllowed, requireNoConflict } from '@/data/mock/mockAction';
import { PROJECT_TABLES, readAction } from '@/data/source';
import { canDownloadDocument, canViewClient, canViewProject, documentAbilities, hasPermission } from '@/domain/permissions';
import { plural } from '@/lib/format';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

const ALL_TABLES = [...PROJECT_TABLES, 'projectIdeas'];
const isSample = (version) => version.storageKey?.startsWith('sample/');
const sampleText = (document, version) => `Sample placeholder\n\nDocument: ${document.name}\nFile name: ${version.fileName}\nVersion: ${version.versionNumber}\n\nThis is demo data, so there is no real file behind it.\nUpload your own file to see a real preview and download.\n`;

/** Names safe on Windows and macOS, with no path separators. */
const safeName = (text) => text.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/[. ]+$/, '').slice(0, 90) || 'Untitled';
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
/** Quote every cell, and stop spreadsheets from running text that starts like a formula. */
const csvCell = (value) => `"${String(value ?? '').replace(/^([=+\-@])/, "'$1").replaceAll('"', '""')}"`;

async function fileEntry({ readFile }, document) {
  const version = document.currentVersion;
  if (document.kind === 'link') return [`${safeName(document.name)}.url`, strToU8(`[InternetShortcut]\r\nURL=${version.url}\r\n`)];
  const file = await readFile(version);
  if (file) return [safeName(version.fileName), new Uint8Array(await file.arrayBuffer())];
  const text = isSample(version) ? sampleText(document, version) : `${version.fileName} was uploaded in an earlier demo session and is no longer available. Upload it again.\n`;
  return [`${safeName(version.fileName)}.txt`, strToU8(text)];
}

/** Adds documents under a folder, numbering any repeated names. Only current versions are exported. */
async function addFiles(context, entries, folder, documents) {
  for (const document of documents) {
    const [name, bytes] = await fileEntry(context, document);
    const dot = name.lastIndexOf('.');
    let path = `${folder}/${name}`;
    for (let n = 2; entries[path]; n += 1) path = `${folder}/${name.slice(0, dot)} (${n})${name.slice(dot)}`;
    entries[path] = bytes;
  }
}

async function addProject(context, entries, project, { stageKey, requirementId } = {}) {
  const { access, db, views } = context;
  const client = safeName(db.get('clients', project.clientId).name);
  const year = safeName(db.get('fiscalYears', project.fiscalYearId).label);
  const root = `${client}/${year}/${safeName(`${project.code} - ${project.name}`)}`;
  for (const stage of views.stagesWithRequirements(access, project)) {
    if (stageKey && stage.key !== stageKey) continue;
    for (const requirement of stage.requirements) {
      if ((requirementId && requirement.id !== requirementId) || !canDownloadDocument(access, project, requirement)) continue;
      const item = `Item ${requirement.itemNumber} - ${ITEM_BY_NUMBER[requirement.itemNumber].title}`;
      await addFiles(context, entries, `${root}/${STAGE_BY_KEY[stage.key].folder}/${safeName(item)}/${safeName(requirement.title)}`, requirement.documents);
    }
  }
}

function requireProject({ access, requireFound }, id) {
  const project = requireFound('projects', id, 'project');
  requireAllowed(canViewProject(access, project), 'You are not assigned to this project.');
  return project;
}

export const downloadService = {
  /**
   * Content of one document version: {blob, fileName, isSample}. Pass the document it was opened from.
   * A backend would return a short-lived signed URL or stream the file.
   */
  getVersionFile: readAction(ALL_TABLES, async ({ access, db, views, requireFound, readFile }, documentId, versionId) => {
    const document = requireFound('documents', documentId, 'document');
    const version = requireFound('documentVersions', versionId, 'version');
    const abilities = documentAbilities(access, views.entityScope(document.entityType, document.entityId));
    const currentVersionId = views.documentView(document).currentVersion.id;
    requireAllowed(abilities.download && version.documentId === (document.sourceDocumentId ?? document.id));
    requireAllowed(version.id === currentVersionId || abilities.history, 'Only administrators can open earlier versions.');
    const file = await readFile(version);
    if (file) return { blob: file, fileName: version.fileName, isSample: false };
    if (!isSample(version)) {
      throw new ServiceError(ERROR_CODE.NOT_FOUND, 'This demo keeps uploads only until you reload or sign out. Upload the file again to open it.');
    }
    return { blob: new Blob([sampleText(document, version)], { type: 'text/plain' }), fileName: `${version.fileName}.txt`, isSample: true };
  }),

  /**
   * ZIP of current versions, limited to what the caller may download.
   * @param {{requirementId?:string, projectId?:string, stageKey?:string, fiscalYearId?:string, clientId?:string}} scope
   */
  getBundle: readAction(ALL_TABLES, async (context, { requirementId, projectId, stageKey, fiscalYearId, clientId }) => {
    const { access, views, requireFound } = context;
    const entries = {};
    let name;
    if (requirementId) {
      const requirement = requireFound('checklistRequirements', requirementId, 'checklist entry');
      const project = requireProject(context, requirement.projectId);
      await addProject(context, entries, project, { requirementId });
      name = `${project.code} ${requirement.title}`;
    } else if (projectId) {
      const project = requireProject(context, projectId);
      await addProject(context, entries, project, { stageKey });
      name = `${project.code} ${stageKey ? STAGE_BY_KEY[stageKey].label : project.name}`;
    } else {
      const year = fiscalYearId ? requireFound('fiscalYears', fiscalYearId, 'fiscal year') : null;
      const client = requireFound('clients', year?.clientId ?? clientId, 'client');
      requireAllowed(canViewClient(access, client) && hasPermission(access, PERMISSION.DOCUMENT_DOWNLOAD));
      if (!year && documentAbilities(access, { client }).download) await addFiles(context, entries, `${safeName(client.name)}/Client Documents`, views.documentsOf('client', client.id));
      for (const project of views.visibleProjects(access).filter((p) => p.clientId === client.id && (!year || p.fiscalYearId === year.id))) {
        await addProject(context, entries, project);
      }
      name = year ? `${client.name} ${year.label}` : client.name;
    }
    const count = Object.keys(entries).length;
    requireNoConflict(count === 0, 'There are no documents you can download here yet.');
    return ok({ blob: new Blob([zipSync(entries, { level: 1 })], { type: 'application/zip' }), fileName: `${slug(name)}.zip` }, `${plural(count, 'file')} downloaded as a ZIP.`);
  }),

  getChecklistReport: readAction(PROJECT_TABLES, (context, projectId) => {
    const project = requireProject(context, projectId);
    const rows = [['Stage', 'Item', 'Requirement', 'Required', 'Status', 'Documents']];
    context.views.stagesWithRequirements(context.access, project).forEach((stage) => stage.requirements.forEach((entry) => rows.push([
      stage.label, `Item ${entry.itemNumber}`, entry.title, entry.isRequired ? 'Required' : 'If applicable', isClientInformation(entry) && !entry.documents.length && entry.status === 'reviewed' ? 'Complete' : REQUIREMENT_STATUS_BY_ID[entry.status].label,
      entry.documents.map((doc) => doc.currentVersion.url ?? doc.currentVersion.fileName).join('; '),
    ])));
    const csv = `\uFEFF${rows.map((cells) => cells.map(csvCell).join(',')).join('\r\n')}`;
    return ok({ blob: new Blob([csv], { type: 'text/csv' }), fileName: `${slug(`${project.code} ${project.name}`)}-checklist.csv` }, 'Checklist downloaded.');
  }, (projectId) => projectId),
};
