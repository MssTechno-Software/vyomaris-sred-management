/** Checks that services run before a call, so people get an answer at once. The database checks everything again. */
import { ERROR_CODE, ServiceError } from '@/lib/result';

export function requireAllowed(allowed, message = 'You do not have permission to do this.') {
  if (!allowed) throw new ServiceError(ERROR_CODE.FORBIDDEN, message);
}
export function requireValid(fields) {
  if (Object.keys(fields).length) throw new ServiceError(ERROR_CODE.VALIDATION, 'Check the highlighted fields.', fields);
}
export function requireNoConflict(hasConflict, message) {
  if (hasConflict) throw new ServiceError(ERROR_CODE.CONFLICT, message);
}
/** Send only known fields. */
export const pick = (data, keys) => Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, data[key]]));
