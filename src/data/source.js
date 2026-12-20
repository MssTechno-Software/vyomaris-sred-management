/**
 * Chooses between the demo data and Supabase, so each service is written once.
 *
 * readAction(tables, operation)  one implementation for both. `operation` gets {access, db, views, requireFound, readFile}.
 * writeAction(demo, live)        `demo` gets the caller's access and checks permissions itself.
 *                                `live` calls a database function, which is where real permission checks happen.
 */
import { env } from '@/config';
import { db as demoDb } from '@/data/mock/database';
import { fileVault } from '@/data/mock/fileVault';
import { mockAction, publicAction, requireFound } from '@/data/mock/mockAction';
import { views as demoViews } from '@/data/mock/views';
import { requireClient, rpc } from '@/data/supabase/client';
import { readFile } from '@/data/supabase/files';
import { createSnapshot, sqlTables } from '@/data/supabase/snapshot';
import { createViews } from '@/data/views';
import { ERROR_CODE, ServiceError } from '@/lib/result';

/** What project, checklist and document views are made of. */
export const PROJECT_TABLES = ['projects', 'employeeAssignments', 'documentationStages', 'checklistRequirements', 'documents', 'documentVersions', 'notes', 'clients', 'fiscalYears'];

/** Runs an operation and always resolves to the service envelope. */
export const liveAction = publicAction;

async function liveContext(tables, projectId) {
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
export const readAction = (tables, operation, projectOf = () => null) => (env.demoMode
  ? mockAction((access, ...args) => operation({ access, db: demoDb, views: demoViews, requireFound, readFile: (version) => fileVault.get(version.storageKey) }, ...args))
  : liveAction(async (...args) => operation(await liveContext(tables, projectOf(...args)), ...args)));

export const writeAction = (demo, live) => (env.demoMode ? mockAction(demo) : liveAction(live));
