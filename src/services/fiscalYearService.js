import { PERMISSION } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { canViewClient, hasPermission } from '@/domain/permissions';
import { validateFiscalYear } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['label', 'startDate', 'endDate'];

function check(clientId, data, exceptId) {
  requireValid(validateFiscalYear(data));
  const overlap = db.list('fiscalYears', (year) => year.clientId === clientId && year.id !== exceptId
    && data.startDate <= year.endDate && data.endDate >= year.startDate)[0];
  requireNoConflict(overlap, `These dates overlap with ${overlap?.label}.`);
}

export const fiscalYearService = {
  /** Visible fiscal years, newest first, or only one client's. */
  getFiscalYears: mockAction((access, { clientId } = {}) =>
    db.list('fiscalYears', (year) => (!clientId || year.clientId === clientId) && canViewClient(access, { id: year.clientId }))
      .sort((a, b) => b.startDate.localeCompare(a.startDate))),

  createFiscalYear: mockAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.FISCAL_YEAR_MANAGE));
    const client = requireFound('clients', data.clientId, 'client');
    check(client.id, data);
    const year = db.insert('fiscalYears', 'fy', { clientId: client.id, ...pick(data, FIELDS) });
    logActivity(access, 'fiscalYear.created', { entityType: 'fiscalYear', entityId: year.id, clientId: client.id }, `added ${year.label} for ${client.name}`);
    return ok(year, `${year.label} added.`);
  }),

  updateFiscalYear: mockAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.FISCAL_YEAR_MANAGE));
    const current = requireFound('fiscalYears', id, 'fiscal year');
    check(current.clientId, { ...current, ...data }, id);
    const year = db.update('fiscalYears', id, pick(data, FIELDS));
    logActivity(access, 'fiscalYear.updated', { entityType: 'fiscalYear', entityId: id, clientId: year.clientId }, `updated the fiscal year ${year.label}`);
    return ok(year, `${year.label} saved.`);
  }),
};
