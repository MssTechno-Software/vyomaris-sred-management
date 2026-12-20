import { pick, requireAllowed, requireValid } from '@/data/checks';
import { readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { removeFiles } from '@/data/supabase/files';
import { canViewClient } from '@/domain/permissions';
import { validateClient, validateFiscalYear } from '@/domain/validation';
import { isActiveProject } from '@/domain/workflow';
import { ok } from '@/lib/result';

const FIELDS = ['name', 'businessNumber', 'industry', 'address', 'contactName', 'contactEmail', 'contactPhone',
  'claimPreparer', 'claimPreparerBusinessNumber', 'billingArrangement', 'status'];
const YEAR_FIELDS = ['label', 'startDate', 'endDate'];

function withCounts({ access, views }, client) {
  const projects = views.visibleProjects(access).filter((project) => project.clientId === client.id);
  return { ...client, projectCount: projects.length, activeProjectCount: projects.filter(isActiveProject).length };
}

const changesTo = (current, values, fields) =>
  Object.fromEntries(fields.filter((field) => field in values && (values[field] ?? '') !== (current[field] ?? '')).map((field) => [field, values[field]]));

function informationChanges(client, year, values) {
  requireValid({ ...validateClient(values), ...(year && validateFiscalYear(values)) });
  return { clientChanges: changesTo(client, values, FIELDS), yearChanges: year ? changesTo(year, values, YEAR_FIELDS) : {} };
}
/** A new client may come with its first tax year, all of it or none of it. */
function newClient(data) {
  const hasYear = YEAR_FIELDS.some((field) => data[field]);
  requireValid({ ...validateClient(data), ...(hasYear && validateFiscalYear(data)) });
  return { fields: pick(data, FIELDS), year: hasYear ? pick(data, YEAR_FIELDS) : null };
}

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

  /** Takes the first tax year too, as label, startDate and endDate, so Item 1 starts filled in. */
  createClient: writeAction(async (data) => {
    const { fields, year } = newClient(data);
    const client = await rpc('save_client_information', { p_client_id: null, p_year_id: null, p_data: { ...fields, ...year } });
    return ok(client, `${client.name} added.`);
  }),

  updateClient: writeAction(async (id, data) => ok(await rpc('save_client', { p_id: id, p_data: pick(data, FIELDS) }), 'Client saved.')),

  /**
   * Saves Item 1 of a project: the client and, when given, the tax year it uses, so nothing is stored twice.
   * Only what changed is sent, and the database saves all of it or nothing.
   */
  saveClientInformation: writeAction(async (client, year, values) => {
    const { clientChanges, yearChanges } = informationChanges(client, year, values);
    const changes = { ...clientChanges, ...yearChanges };
    if (Object.keys(changes).length) await rpc('save_client_information', { p_client_id: client.id, p_year_id: year?.id ?? null, p_data: changes });
    return ok(null, 'Client information saved.');
  }),

  /** Clients with projects are kept: deleting one would orphan its files. */
  deleteClient: writeAction(async (id) => {
    const { name, storageKeys } = await rpc('delete_client', { p_id: id });
    await removeFiles(storageKeys);
    return ok(null, `${name} deleted.`);
  }),
};
