/** Supabase Auth, and the one call that needs an Edge Function. Passwords go straight to Supabase and are never stored here. */
import { ERROR_CODE, ServiceError } from '@/lib/result';
import { requireClient, rpc } from './client';

const unreachable = () => new ServiceError(ERROR_CODE.NETWORK, 'Could not reach the server. Check your connection.');
const tooMany = () => new ServiceError(ERROR_CODE.CONFLICT, 'Too many attempts. Wait a few minutes and try again.');
const isOffline = (error) => error.name === 'AuthRetryableFetchError' || !error.status;

/** @returns {Promise<import('@/models').Access|null>} null without a session, or when the person has no active profile */
export async function loadAccess() {
  const { data, error: sessionError } = await requireClient().auth.getSession();
  if (!data.session && sessionError && isOffline(sessionError)) throw unreachable(); // signed in, but the session could not be renewed
  if (!data.session) return null;
  try {
    return await rpc('get_access');
  } catch (error) {
    if (error.code === ERROR_CODE.UNAUTHENTICATED) return null;
    throw error;
  }
}

export async function signIn(email, password) {
  const { error } = await requireClient().auth.signInWithPassword({ email: email.trim(), password });
  if (error?.status === 429) throw tooMany();
  if (error && isOffline(error)) throw unreachable();
  const access = error ? null : await loadAccess().catch(async (problem) => { await signOut(); throw problem; });
  if (access) return access;
  if (!error) await signOut(); // signed in, but without an active profile
  throw new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'That email and password do not match an active account.');
}

/** This device only. It always clears the stored session, even offline. */
export const signOut = async () => { await requireClient().auth.signOut({ scope: 'local' }); };

export async function sendPasswordReset(email) {
  const { error } = await requireClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/set-password` });
  if (error?.status === 429) throw tooMany();
  if (error && isOffline(error)) throw unreachable();
  // Any other error stays quiet, so this form never reveals which emails have an account.
}

export async function hasSession() {
  const { data } = await requireClient().auth.getSession();
  return Boolean(data.session);
}

export async function changePassword(password) {
  const { error } = await requireClient().auth.updateUser({ password });
  if (!error) return;
  if (isOffline(error) && error.name !== 'AuthSessionMissingError') throw unreachable();
  if (error.code === 'weak_password' || error.code === 'same_password') throw new ServiceError(ERROR_CODE.VALIDATION, 'Check the highlighted fields.', { password: error.message });
  throw new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'This link has expired. Ask for a new one from the sign-in page.');
}

/** Calls back when the session ends, for example in another tab or when it can no longer be renewed. */
export function onSignedOut(callback) {
  const { data } = requireClient().auth.onAuthStateChange((event) => { if (event === 'SIGNED_OUT') callback(); });
  return () => data.subscription.unsubscribe();
}

/** Creating a sign-in needs a secret key, so it happens in supabase/functions/invite-person. */
export async function invitePerson(data) {
  const { data: result, error } = await requireClient().functions.invoke('invite-person', { body: data });
  const body = error ? await error.context?.json?.().catch(() => null) : result;
  if (body?.ok) return camelPerson(body.data);
  if (body?.error) throw new ServiceError(body.error.code, body.error.message, body.error.fields);
  throw new ServiceError(ERROR_CODE.NETWORK, 'The person could not be added. Check that the invite-person function is deployed.');
}
const camelPerson = ({ job_title: jobTitle, role_id: roleId, ...person }) => ({ ...person, jobTitle, roleId });
