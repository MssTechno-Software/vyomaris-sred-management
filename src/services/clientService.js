import { CLIENT_STATUS, PERMISSION } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { visibleProjects } from '@/data/mock/views';
import { canViewClient, hasPermission } from '@/domain/permissions';
import { validateClient } from '@/domain/validation';
import { isActiveProject } from '@/domain/workflow';
import { ok } from '@/lib/result';

const FIELDS = ['name', 'businessNumber', 'industry', 'address', 'contactName', 'contactEmail', 'contactPhone', 'claimPreparer', 'status'];
const target = (id) => ({ entityType: 'client', entityId: id, clientId: id });

function withCounts(access, client) {
  const projects = visibleProjects(access).filter((project) => project.clientId === client.id);
  return { ...client, projectCount: projects.length, activeProjectCount: projects.filter(isActiveProject).length };
}

export const clientService = {
  getClients: mockAction((access, { status, query } = {}) => {
    const text = query?.trim().toLowerCase();
    return db.list('clients', (client) => canViewClient(access, client)
      && (!status || client.status === status)
      && (!text || [client.name, client.industry, client.address, client.contactName].join(' ').toLowerCase().includes(text)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((client) => withCounts(access, client));
  }),

  getClientById: mockAction((access, id) => {
    const client = requireFound('clients', id, 'client');
    requireAllowed(canViewClient(access, client), 'You do not have access to this client.');
    return withCounts(access, client);
  }),

  createClient: mockAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.CLIENT_MANAGE));
    requireValid(validateClient(data));
    const blank = Object.fromEntries(FIELDS.map((field) => [field, '']));
    const client = db.insert('clients', 'cli', { ...blank, status: CLIENT_STATUS.POTENTIAL, ...pick(data, FIELDS) });
    logActivity(access, 'client.created', target(client.id), `added the client ${client.name}`);
    return ok(client, `${client.name} added.`);
  }),

  updateClient: mockAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.CLIENT_MANAGE));
    const current = requireFound('clients', id, 'client');
    requireValid(validateClient({ ...current, ...data }));
    const client = db.update('clients', id, pick(data, FIELDS));
    logActivity(access, 'client.updated', target(id), `updated ${client.name}`);
    return ok(client, 'Client saved.');
  }),

  /** Clients with projects are kept: deleting one would orphan its files. */
  deleteClient: mockAction((access, id) => {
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
  }),
};
