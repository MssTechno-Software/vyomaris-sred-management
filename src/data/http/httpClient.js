/**
 * HTTP adapter for the future backend. Nothing calls it yet, and no endpoints are assumed.
 * It resolves to the same envelope as the mock layer, so a service can switch to
 * `httpClient.get('/…')` without any change to hooks or components.
 */
import { env } from '@/config';
import { ERROR_CODE, ServiceError, fail, ok } from '@/lib/result';

const CODE_BY_HTTP_STATUS = {
  400: ERROR_CODE.VALIDATION, 401: ERROR_CODE.UNAUTHENTICATED, 403: ERROR_CODE.FORBIDDEN,
  404: ERROR_CODE.NOT_FOUND, 409: ERROR_CODE.CONFLICT, 422: ERROR_CODE.VALIDATION,
};

/** Access tokens stay in memory. Prefer an httpOnly cookie for the refresh token. */
let accessToken = null;
export const setAccessToken = (token) => { accessToken = token; };

async function request(method, path, { query, body, signal } = {}) {
  try {
    if (!env.apiBaseUrl) {
      throw new ServiceError(ERROR_CODE.NOT_CONFIGURED, 'No API is configured. Set VITE_API_BASE_URL.');
    }
    const url = new URL(env.apiBaseUrl + path);
    for (const [key, value] of Object.entries(query ?? {})) if (value) url.searchParams.set(key, value);

    const isForm = body instanceof FormData; // multipart uploads set their own content type
    const response = await fetch(url, {
      method,
      signal,
      credentials: 'include',
      headers: {
        ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
        ...(body && !isForm && { 'Content-Type': 'application/json' }),
      },
      body: isForm ? body : body && JSON.stringify(body),
    });
    const payload = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      throw new ServiceError(
        CODE_BY_HTTP_STATUS[response.status] ?? ERROR_CODE.UNKNOWN,
        payload?.message ?? 'The server could not complete this request.',
        payload?.fields,
      );
    }
    return ok(payload?.data ?? payload, payload?.message);
  } catch (error) {
    return fail(error instanceof ServiceError
      ? error
      : new ServiceError(ERROR_CODE.NETWORK, 'Could not reach the server. Check your connection.'));
  }
}

export const httpClient = {
  get: (path, query, options) => request('GET', path, { query, ...options }),
  post: (path, body, options) => request('POST', path, { body, ...options }),
  patch: (path, body, options) => request('PATCH', path, { body, ...options }),
  delete: (path, options) => request('DELETE', path, options),
};
