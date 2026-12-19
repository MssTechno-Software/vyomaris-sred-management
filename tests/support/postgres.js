/**
 * A real Postgres (PGlite, in this process) with the migrations applied, so tests exercise the actual policies and
 * functions. Only what Supabase itself provides is stubbed: the API roles, auth.uid(), auth.users and storage tables.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url);

/** Supabase grants API roles everything by default. Keeping that here proves the migrations take it away again. */
const PLATFORM = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, email_confirmed_at timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
  create schema storage; grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
    owner_id text, metadata jsonb, unique (bucket_id, name));
  alter table storage.objects enable row level security;
  grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
`;

export async function startPostgres() {
  const pg = new PGlite();
  await pg.exec(PLATFORM);
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()) {
    try { await pg.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8')); } catch (error) { throw new Error(`${file}: ${error.message}`, { cause: error }); }
  }

  /** Run one statement the way the API does: in a transaction, as an API role, with the caller's token claims. */
  const as = (role, userId, sql, params = []) => pg.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId ?? undefined, role })]);
    await tx.exec(`set local role ${role}`);
    return (await tx.query(sql, params)).rows;
  });

  return {
    pg,
    asUser: (userId, sql, params) => as('authenticated', userId, sql, params),
    asAnon: (sql, params) => as('anon', null, sql, params),
    asService: (sql, params) => as('service_role', null, sql, params),
    async rpc(role, userId, name, args = {}) {
      const keys = Object.keys(args);
      const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !Array.isArray(args[key]) ? JSON.stringify(args[key]) : args[key]));
      const [row] = await as(role, userId, `select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')}) as result`, values);
      return row.result;
    },
    /** What creating a sign-in in Supabase Auth does. */
    async addSignIn(email, { confirmed = true } = {}) {
      const id = randomUUID();
      await pg.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, $3)', [id, email, confirmed ? new Date() : null]);
      return id;
    },
  };
}
