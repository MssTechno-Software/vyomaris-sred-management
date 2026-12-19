/**
 * Adds a person: checks permission as the caller, emails an invitation, then creates their profile.
 * Pure logic with its clients passed in, so tests can run it without Supabase.
 *
 * The database decides. `create_invitation` runs with the caller's own token and refuses anyone who may not
 * add people, or who tries to add an administrator without being one. The secret key is used only afterwards,
 * and `complete_invitation` reads the authorised copy, so nothing from the request reaches a privileged call.
 */
const failure = (code, message, fields) => ({ ok: false, error: { code, message, fields } });

function fromDatabase(error) {
  let detail = {};
  try { detail = JSON.parse(error.details) ?? {}; } catch { /* not one of our own errors */ }
  if (detail.code) return failure(detail.code, error.message, detail.fields);
  if (error.code === 'PGRST301' || error.code === 'PGRST303' || error.code === '42501') return failure('UNAUTHENTICATED', 'Your session has ended. Sign in again.');
  console.error('invite-person database error', error.code);
  return failure('UNKNOWN', 'The person could not be added. Try again.');
}

export async function invitePerson(data, { caller, admin, redirectTo }) {
  const invitation = await caller.rpc('create_invitation', { p_data: data ?? {} });
  if (invitation.error) return fromDatabase(invitation.error);

  const invited = await admin.auth.admin.inviteUserByEmail(invitation.data.email, { redirectTo });
  if (invited.error) {
    if (invited.error.code === 'email_exists') return failure('VALIDATION', 'Check the highlighted fields.', { email: 'A sign-in already exists for this email, but it has no profile. Remove it in the Supabase dashboard, then try again.' });
    console.error('invite-person email error', invited.error.code ?? invited.error.status);
    return failure('UNKNOWN', invited.error.status === 429
      ? 'Too many invitation emails were sent. Wait a while and try again.'
      : 'The invitation email could not be sent, so the person was not added. Check the email settings in Supabase.');
  }

  const person = await admin.rpc('complete_invitation', { p_invitation_id: invitation.data.id, p_user_id: invited.data.user.id });
  if (person.error) {
    await admin.auth.admin.deleteUser(invited.data.user.id); // the sign-in made a moment ago, which has no profile
    return fromDatabase(person.error);
  }
  return { ok: true, data: person.data };
}
