import { CLIENT_STATUS, PERMISSION } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { canViewClient, hasPermission } from '@/domain/permissions';
import { validateClient, validateFiscalYear } from '@/domain/validation';
import { isActiveProject } from '@/domain/workflow';
import { ERROR_CODE, ServiceError, fail, ok } from '@/lib/result';
import { fiscalYearService } from './fiscalYearService';

const FIELDS = ['name', 'businessNumber', 'industry', 'address', 'contactName', 'contactEmail', 'contactPhone', 'claimPreparer', 'status'];
const target = (id) => ({ entityType: 'client', entityId: id, clientId: id });

function withCounts({ access, views }, client) {
  const projects = views.visibleProjects(access).filter((project) => project.clientId === client.id);
  return { ...client, projectCount: projects.length, activeProjectCount: projects.filter(isActiveProject).length };
}

const changesTo = (current, values, fields) =>
  Object.fromEntries(fields.filter((field) => field in values && (values[field] ?? '') !== (current[field] ?? '')).map((field) => [field, values[field]]));

export const clientService = {
  getClients: readAction(['clients', 'projects'], (context, { status, query } = {}) => {
    const { access, db } = context;
    const text = query?.trim().toLowerCase();
    return db.list('clients', (client) => canViewClient(access, client)
      && (!status || client.status === status)
      && (!text || [client.name, client.industry, client.address, client.contactName].join(' ').toLowerCase().includes(text)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((client) => withCounts(context, client));
  }),

  getClientById: readAction(['clients', 'projects'], (context, id) => {
    const { access, requireFound } = context;
    const client = requireFound('clients', id, 'client');
    requireAllowed(canViewClient(access, client), 'You do not have access to this client.');
    return withCounts(context, client);
  }),

  createClient: writeAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.CLIENT_MANAGE));
    requireValid(validateClient(data));
    const blank = Object.fromEntries(FIELDS.map((field) => [field, '']));
    const client = db.insert('clients', 'cli', { ...blank, status: CLIENT_STATUS.POTENTIAL, ...pick(data, FIELDS) });
    logActivity(access, 'client.created', target(client.id), `added the client ${client.name}`);
    return ok(client, `${client.name} added.`);
  }, async (data) => {
    requireValid(validateClient(data));
    const client = await rpc('save_client', { p_id: null, p_data: pick(data, FIELDS) });
    return ok(client, `${client.name} added.`);
  }),

  updateClient: writeAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.CLIENT_MANAGE));
    const current = requireFound('clients', id, 'client');
    requireValid(validateClient({ ...current, ...data }));
    const client = db.update('clients', id, pick(data, FIELDS));
    logActivity(access, 'client.updated', target(id), `updated ${client.name}`);
    return ok(client, 'Client saved.');
  }, async (id, data) => ok(await rpc('save_client', { p_id: id, p_data: pick(data, FIELDS) }), 'Client saved.')),

  /**
   * Saves Item 1 of a project: the client and the fiscal year it uses, so nothing is stored twice.
   * The year goes first because it can be refused for overlapping another one. Only records that changed are written.
   */
  async saveClientInformation(client, year, values) {
    const fields = { ...validateClient(values), ...validateFiscalYear(values) };
    if (Object.keys(fields).length) return fail(new ServiceError(ERROR_CODE.VALIDATION, 'Check the highlighted fields.', fields));
    const yearChanges = changesTo(year, values, ['label', 'startDate', 'endDate']);
    const clientChanges = changesTo(client, values, FIELDS);
    if (Object.keys(yearChanges).length) {
      const result = await fiscalYearService.updateFiscalYear(year.id, yearChanges);
      if (!result.ok) return result;
    }
    if (Object.keys(clientChanges).length) {
      const result = await clientService.updateClient(client.id, clientChanges);
      if (!result.ok) return result;
    }
    return ok(null, 'Client information saved.');
  },

  /** Clients with projects are kept: deleting one would orphan its files. */
  deleteClient: writeAction((access, id) => {
    requireAllowed(hasPermission(access, PERMISSION.CLIENT_DELETE));
    const client = requireFound('clients', id, 'client');
    requireNoConflict(db.list('projects', (project) => project.clientId === id).length > 0,
      `${client.name} has projects, so it cannot be deleted. Set its status to Done or Rejected instead.`);
    const ideaIds = new Set(db.list('projectIdeas', (idea) => idea.clientId === id).map((idea) => idea.id));
    const documentIds = new Set(db.list('documents', (doc) => doc.entityId === id || ideaIds.has(doc.entityId)).map((doc) => doc.id));
    db.remove('documentVersions', (version) => documentIds.has(version.documentId));
    db.remove('documents', (doc) => documentIds.has(doc.id));
    db.remove('notes', (note) => note.entityId === id || ideaIds.has(note.entityId));
    db.remove('projectIdeas', (idea) => idea.clientId === id);
    db.remove('fiscalYears', (year) => year.clientId === id);
    db.remove('clients', (item) => item.id === id);
    logActivity(access, 'client.deleted', { entityType: 'client', entityId: id }, `deleted the client ${client.name}`);
    return ok(null, `${client.name} deleted.`);
  }, async (id) => {
    const { name, storageKeys } = await rpc('delete_client', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, `${name} deleted.`);
  }),
};
