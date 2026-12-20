import { pick, requireValid } from '@/data/checks';
import { readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { canViewClient } from '@/domain/permissions';
import { validateFiscalYear } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['label', 'startDate', 'endDate'];

export const fiscalYearService = {
  /** Visible fiscal years, newest first, or only one client's. */
  getFiscalYears: readAction(['fiscalYears'], ({ access, db }, { clientId } = {}) =>
    db.list('fiscalYears', (year) => (!clientId || year.clientId === clientId) && canViewClient(access, { id: year.clientId }))
      .sort((a, b) => b.startDate.localeCompare(a.startDate))),

  createFiscalYear: writeAction(async (data) => {
    requireValid(validateFiscalYear(data));
    const year = await rpc('save_fiscal_year', { p_id: null, p_data: pick(data, [...FIELDS, 'clientId']) });
    return ok(year, `${year.label} added.`);
  }),

  updateFiscalYear: writeAction(async (id, data) => {
    const year = await rpc('save_fiscal_year', { p_id: id, p_data: pick(data, FIELDS) });
    return ok(year, `${year.label} saved.`);
  }),
};
