/**
 * In-memory tables, saved to localStorage so demo edits survive a reload.
 * Only files in services/ and data/mock/ may import this. Reads return copies.
 */
import { createSeed } from './seed';

const STORAGE_KEY = 'vyomaris.sred.database.v1';
const copy = (value) => structuredClone(value);

/** localStorage throws when it is blocked or full. The demo then simply lasts until reload. */
const storage = {
  read() {
    try { return JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? 'null'); } catch { return null; }
  },
  write(tables) {
    try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(tables)); } catch { /* keep working in memory */ }
  },
};

let tables = storage.read() ?? createSeed();

/** Ids are opaque strings. A backend can issue UUIDs instead without any UI change. */
function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

export const db = {
  list: (table, predicate = () => true) => copy(tables[table].filter(predicate)),
  get: (table, id) => copy(tables[table]?.find((item) => item.id === id) ?? null),
  insert(table, prefix, fields) {
    const now = new Date().toISOString();
    const item = { id: newId(prefix), ...copy(fields), createdAt: now, updatedAt: now };
    tables[table].push(item);
    storage.write(tables);
    return copy(item);
  },
  update(table, id, changes) {
    const item = tables[table].find((candidate) => candidate.id === id);
    Object.assign(item, copy(changes), { id, updatedAt: new Date().toISOString() });
    storage.write(tables);
    return copy(item);
  },
  remove(table, predicate) {
    tables[table] = tables[table].filter((item) => !predicate(item));
    storage.write(tables);
  },
  reset() {
    tables = createSeed();
    storage.write(tables);
  },
};
