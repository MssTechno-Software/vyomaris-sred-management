/** Calls to Supabase that either return camelCase data or throw a ServiceError. Only src/data may import this. */
import { ERROR_CODE, ServiceError } from '@/lib/result';
import { supabase } from '@/lib/supabase';

export function requireClient() {
  if (!supabase) throw new ServiceError(ERROR_CODE.NOT_CONFIGURED, 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
  return supabase;
}

/** Column names only. Keys inside JSON columns, such as stage keys, are data and stay as they are. */
export const camelize = (row) => Object.fromEntries(Object.entries(row)
  .map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value]));

const SESSION_ENDED = new Set(['PGRST301', 'PGRST302', 'PGRST303', '42501']);

/** Our database functions put {code, fields} in the error detail. Anything else is translated, never shown raw. */
export function toServiceError(error) {
  let detail = null;
  try { detail = JSON.parse(error.details); } catch { /* not one of ours */ }
  if (detail?.code) return new ServiceError(detail.code, error.message, detail.fields);
  if (SESSION_ENDED.has(error.code)) return new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'Your session has ended. Sign in again.');
  if (error.code === 'PGRST202' || error.code === 'PGRST205' || error.message === 'Unknown table.') return new ServiceError(ERROR_CODE.NOT_CONFIGURED, 'The database is not set up yet. Apply the migrations in supabase/migrations.');
  if (error.code === '22P02') return new ServiceError(ERROR_CODE.NOT_FOUND, 'This does not exist, or you do not have access to it.');
  if (/^23/.test(error.code ?? '')) return new ServiceError(ERROR_CODE.CONFLICT, 'This change conflicts with existing data. Check the values and try again.');
  if (!error.code) return new ServiceError(ERROR_CODE.NETWORK, 'Could not reach the server. Check your connection.');
  console.error('Supabase error', error.code);
  return new ServiceError(ERROR_CODE.UNKNOWN, 'The server could not complete this request.');
}

export async function rpc(name, args) {
  const { data, error } = await requireClient().rpc(name, args);
  if (error) throw toServiceError(error);
  return data && !Array.isArray(data) && typeof data === 'object' ? camelize(data) : data;
}
