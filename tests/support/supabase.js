/** Stands in for the parts of supabase-js the app uses, over the test Postgres. Every call runs as the signed-in person. */
import { invitePerson } from '../../supabase/functions/invite-person/handler.js';

export function createFakeSupabase(database) {
  let userId = null;
  const files = new Map();
  const toError = (error) => ({ code: error.code, message: error.message, details: error.detail });
  const attempt = async (run) => { try { return { data: await run(), error: null }; } catch (error) { return { data: null, error: toError(error) }; } };
  const rpcAs = (role, id) => (name, args) => attempt(() => database.rpc(role, id, name, args));
  const emails = [];

  const bucket = {
    async upload(key, file, { contentType }) {
      const { error } = await attempt(() => database.asUser(userId, "insert into storage.objects (bucket_id, name, owner_id, metadata) values ('documents', $1, $2, $3)",
        [key, userId, JSON.stringify({ size: file.size, mimetype: contentType })]));
      if (error) return { error: { statusCode: '403' } };
      files.set(key, file);
      return { error: null };
    },
    async download(key) {
      const rows = await database.asUser(userId, "select name from storage.objects where bucket_id = 'documents' and name = $1", [key]);
      return rows.length ? { data: files.get(key), error: null } : { data: null, error: { statusCode: '404' } };
    },
    async remove(keys) {
      const rows = await database.asUser(userId, "delete from storage.objects where bucket_id = 'documents' and name = any ($1) returning name", [keys]);
      rows.forEach(({ name }) => files.delete(name));
      return { data: rows, error: null };
    },
  };

  const passwords = new Map();
  const client = {
    rpc: (name, args) => rpcAs(userId ? 'authenticated' : 'anon', userId)(name, args),
    storage: { from: () => bucket },
    auth: {
      getSession: async () => ({ data: { session: userId ? { user: { id: userId } } : null } }),
      async signInWithPassword({ email, password }) {
        const { rows: [user] } = await database.pg.query('select id from auth.users where email = $1', [email]);
        if (!user || passwords.get(email) !== password) return { error: { status: 400, code: 'invalid_credentials' } };
        userId = user.id;
        return { error: null };
      },
      signOut: async () => { userId = null; return { error: null }; },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    functions: {
      invoke: async (name, { body }) => ({
        error: null,
        data: await invitePerson(body, {
          caller: { rpc: rpcAs(userId ? 'authenticated' : 'anon', userId) },
          redirectTo: 'https://app.example/set-password',
          admin: {
            rpc: rpcAs('service_role', null),
            auth: { admin: {
              async inviteUserByEmail(email) {
                if ((await database.pg.query('select 1 from auth.users where email = $1', [email])).rows.length) return { error: { code: 'email_exists', status: 422 } };
                emails.push(email);
                return { data: { user: { id: await database.addSignIn(email, { confirmed: false }) } }, error: null };
              },
              deleteUser: (id) => database.pg.query('delete from auth.users where id = $1', [id]),
            } },
          },
        }),
      }),
    },
  };
  return { client, files, emails, become: (id) => { userId = id; }, setPassword: (email, password) => passwords.set(email, password) };
}
