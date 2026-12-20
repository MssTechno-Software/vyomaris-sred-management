/**
 * How services reach Supabase, which is the only data source.
 *
 * readAction(tables, operation)  reads the rows the person may see, then runs `operation` with {access, db, views, requireFound, readFile}.
 * writeAction(operation)         calls a database function, which is where real permission checks happen.
 */
import { requireClient, rpc } from '@/data/supabase/client';
import { readFile } from '@/data/supabase/files';
import { createSnapshot, sqlTables } from '@/data/supabase/snapshot';
import { createViews } from '@/data/views';
import { ERROR_CODE, ServiceError, fail, ok } from '@/lib/result';

/** What project, checklist and document views are made of. */
export const PROJECT_TABLES = ['projects', 'employeeAssignments', 'documentationStages', 'checklistRequirements', 'documents', 'documentVersions', 'notes', 'clients', 'fiscalYears'];

/** Runs an operation and always resolves to the service envelope. A failure stays a failure: nothing stands in for missing data. */
export const serviceAction = (operation) => async (...args) => {
  try {
    const result = await operation(...args);
    return result?.ok === true ? result : ok(result ?? null);
  } catch (error) {
    if (!(error instanceof ServiceError)) console.error(error);
    return fail(error);
  }
};

async function readContext(tables, projectId) {
  requireClient();
  const { access, ...rows } = await rpc('read_data', { p_tables: sqlTables(tables), ...(projectId && { p_project_id: projectId }) });
  const db = createSnapshot(rows);
  return {
    access, db, views: createViews(db), readFile,
    requireFound(table, id, noun) {
      const item = db.get(table, id);
      if (!item) throw new ServiceError(ERROR_CODE.NOT_FOUND, `This ${noun} does not exist, or you do not have access to it.`);
      return item;
    },
  };
}

/** @param projectOf optional: the project id among the arguments, when only that project's rows are needed */
export const readAction = (tables, operation, projectOf = () => null) =>
  serviceAction(async (...args) => operation(await readContext(tables, projectOf(...args)), ...args));

export const writeAction = serviceAction;
