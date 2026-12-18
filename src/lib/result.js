/** The response envelope every service function resolves to. */
export const ERROR_CODE = Object.freeze({
  VALIDATION: 'VALIDATION',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  NETWORK: 'NETWORK',
  NOT_CONFIGURED: 'NOT_CONFIGURED',
  UNKNOWN: 'UNKNOWN',
});

export class ServiceError extends Error {
  constructor(code, message, fields) {
    super(message);
    this.name = 'ServiceError';
    this.code = code;
    this.fields = fields;
  }
}

export const ok = (data, message = null) => ({ ok: true, data, message });

export const fail = (error) => ({
  ok: false,
  error: error instanceof ServiceError
    ? { code: error.code, message: error.message, fields: error.fields }
    : { code: ERROR_CODE.UNKNOWN, message: 'Something went wrong. Try again.' },
});

/** Turn an envelope into data, or throw. Used only by the query hooks. */
export function unwrap(result) {
  if (result.ok) return result.data;
  throw new ServiceError(result.error.code, result.error.message, result.error.fields);
}
