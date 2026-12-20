import { requireValid } from '@/data/checks';
import { serviceAction } from '@/data/source';
import { changePassword, hasSession, loadAccess, onSignedOut, sendPasswordReset, signIn, signOut } from '@/data/supabase/auth';
import { validateLogin, validateNewPassword, validatePasswordReset } from '@/domain/validation';
import { ok } from '@/lib/result';

/**
 * Sign-in. `login` and `getCurrentAccess` return an Access object, which holds the person and what they may do;
 * `getCurrentAccess` returns null when signed out. Supabase stores and renews the session itself.
 */
export const authService = {
  login: serviceAction(({ email, password }) => {
    requireValid(validateLogin({ email, password }));
    return signIn(email, password);
  }),
  logout: serviceAction(signOut),
  getCurrentAccess: serviceAction(loadAccess),
  requestPasswordReset: serviceAction(async ({ email }) => {
    requireValid(validatePasswordReset({ email }));
    await sendPasswordReset(email);
    return ok(null, 'If that email has an account, a link is on its way.');
  }),
  hasSession: serviceAction(hasSession),
  setPassword: serviceAction(async (values) => {
    requireValid(validateNewPassword(values));
    await changePassword(values.password);
    return ok(null, 'Password saved.');
  }),
  /** Without configuration there is no session to watch. Sign-in explains what is missing. */
  onSignedOut: (callback) => { try { return onSignedOut(callback); } catch { return () => {}; } },
};
