/**
 * The rows one request returned, with `list` and `get` to read them.
 * Row level security has already removed everything the person may not see.
 */
import { camelize } from './client';

const TABLES = {
  users: 'profiles', rolePermissions: 'role_permissions', clients: 'clients', fiscalYears: 'fiscal_years', projects: 'projects',
  documentationStages: 'documentation_stages', employeeAssignments: 'employee_assignments', projectIdeas: 'project_ideas',
  checklistRequirements: 'checklist_requirements', documents: 'documents', documentVersions: 'document_versions', notes: 'notes', activityLogs: 'activity_logs',
  questionnaireAnswers: 'questionnaire_answers',
};
export const sqlTables = (tables) => tables.map((table) => TABLES[table]);

export function createSnapshot({ names, tables }) {
  const store = new Map(Object.entries(TABLES).map(([name, source]) => {
    const rows = (tables[source] ?? []).map(camelize);
    const known = new Set(rows.map((row) => row.id));
    /** Names that everyone on a project sees, for clients, fiscal years and people whose full row is not readable. */
    return [name, [...rows, ...(names[name] ?? []).filter((row) => !known.has(row.id))]];
  }));
  store.set('stageTotals', names.stageTotals ?? []);
  const indexes = new Map();
  return {
    /** Whether a table was read at all, which is not the same as having no rows. */
    has: (table) => Boolean(tables[TABLES[table]]),
    list: (table, predicate = () => true) => store.get(table).filter(predicate),
    get(table, id) {
      if (!indexes.has(table)) indexes.set(table, new Map(store.get(table).map((row) => [row.id, row])));
      return indexes.get(table).get(id) ?? null;
    },
  };
}
