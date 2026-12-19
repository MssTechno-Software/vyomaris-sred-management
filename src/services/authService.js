import { env } from '@/config';
import { DEMO_ACCOUNTS, demoPasswordFor } from '@/data/mock/credentials';
import { db } from '@/data/mock/database';
import { fileVault } from '@/data/mock/fileVault';
import { loadAccess as loadDemoAccess, publicAction, requireValid } from '@/data/mock/mockAction';
import { mockSession } from '@/data/mock/session';
import { changePassword, hasSession, loadAccess, onSignedOut, sendPasswordReset, signIn, signOut } from '@/data/supabase/auth';
import { validateLogin, validateNewPassword, validatePasswordReset } from '@/domain/validation';
import { ERROR_CODE, ServiceError, ok } from '@/lib/result';

const demoAuth = {
  login: publicAction(({ email, password }) => {
    requireValid(validateLogin({ email, password }));
    const [user] = db.list('users', (u) => u.email.toLowerCase() === email.trim().toLowerCase());
    const access = user && password === demoPasswordFor(user.id) ? loadDemoAccess(user.id) : null;
    if (!access) throw new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'That email and password do not match an active account.');
    mockSession.start(user.id);
    return access;
  }),
  logout: publicAction(() => {
    mockSession.end();
    fileVault.clear();
  }),
  getCurrentAccess: publicAction(() => loadDemoAccess(mockSession.userId)),
  requestPasswordReset: publicAction(() => ok(null, 'The demo sends no email. Use a demo account.')),
  hasSession: publicAction(() => Boolean(mockSession.userId)),
  setPassword: publicAction(() => { throw new ServiceError(ERROR_CODE.NOT_CONFIGURED, 'Demo passwords cannot be changed.'); }),
  onSignedOut: () => () => {},
  getDemoAccounts: () => DEMO_ACCOUNTS.map(({ roleId, email, password }) => ({ roleId, email, password })),
  resetDemoData: publicAction(() => {
    db.reset();
    fileVault.clear();
    mockSession.end();
    return ok(null, 'Demo data reset. Sign in again.');
  }),
};

const liveAuth = {
  login: publicAction(({ email, password }) => {
    requireValid(validateLogin({ email, password }));
    return signIn(email, password);
  }),
  logout: publicAction(signOut),
  getCurrentAccess: publicAction(loadAccess),
  requestPasswordReset: publicAction(async ({ email }) => {
    requireValid(validatePasswordReset({ email }));
    await sendPasswordReset(email);
    return ok(null, 'If that email has an account, a link is on its way.');
  }),
  hasSession: publicAction(hasSession),
  setPassword: publicAction(async (values) => {
    requireValid(validateNewPassword(values));
    await changePassword(values.password);
    return ok(null, 'Password saved.');
  }),
  /** Without configuration there is no session to watch. Sign-in explains what is missing. */
  onSignedOut: (callback) => { try { return onSignedOut(callback); } catch { return () => {}; } },
  getDemoAccounts: () => [],
  resetDemoData: publicAction(() => { throw new ServiceError(ERROR_CODE.FORBIDDEN, 'Only demo data can be reset.'); }),
};

/**
 * Sign-in. `login` and `getCurrentAccess` return an Access object, which holds the person and what they may do;
 * `getCurrentAccess` returns null when signed out. Supabase stores and renews the session itself.
 */
export const authService = env.demoMode ? demoAuth : liveAuth;
