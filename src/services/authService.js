import { DEMO_ACCOUNTS, demoPasswordFor } from '@/data/mock/credentials';
import { db } from '@/data/mock/database';
import { fileVault } from '@/data/mock/fileVault';
import { loadAccess, publicAction, requireValid } from '@/data/mock/mockAction';
import { mockSession } from '@/data/mock/session';
import { validateLogin } from '@/domain/validation';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

/**
 * Demo sign-in. With a backend: `login` posts credentials, passes the returned access token to
 * `setAccessToken` in data/http/httpClient, and returns the same Access object.
 */
export const authService = {
  /** @returns Access */
  login: publicAction(({ email, password }) => {
    requireValid(validateLogin({ email, password }));
    const [user] = db.list('users', (u) => u.email.toLowerCase() === email.trim().toLowerCase());
    const access = user && password === demoPasswordFor(user.id) ? loadAccess(user.id) : null;
    if (!access) throw new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'That email and password do not match an active account.');
    mockSession.start(user.id);
    return access;
  }),

  logout: publicAction(() => {
    mockSession.end();
    fileVault.clear();
  }),

  /** @returns Access, or null when signed out. Permissions come with the user. */
  getCurrentAccess: publicAction(() => loadAccess(mockSession.userId)),

  /** The demo session never expires. A backend would exchange the refresh token here. */
  refreshSession: publicAction(() => loadAccess(mockSession.userId)),

  getDemoAccounts: () => DEMO_ACCOUNTS.map(({ roleId, email, password }) => ({ roleId, email, password })),

  resetDemoData: publicAction(() => {
    db.reset();
    fileVault.clear();
    mockSession.end();
    return ok(null, 'Demo data reset. Sign in again.');
  }),
};
