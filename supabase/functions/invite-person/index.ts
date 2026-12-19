import { createClient } from 'npm:@supabase/supabase-js@2';
import { invitePerson } from './handler.js';

// Supabase provides these to the function. The secret key never leaves it.
const key = (current: string, legacy: string) => {
  try { return JSON.parse(Deno.env.get(current) ?? '{}').default ?? Deno.env.get(legacy); } catch { return Deno.env.get(legacy); }
};
const url = Deno.env.get('SUPABASE_URL')!;
const publishableKey = key('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')!;
const secretKey = key('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')!;
/** Where the app runs, separated by commas. Only these origins may call this, and invitations lead back to the one that did. */
const appUrls = (Deno.env.get('APP_URL') ?? '').split(',').map((item) => item.trim().replace(/\/+$/, '')).filter(Boolean);
const options = { auth: { persistSession: false, autoRefreshToken: false } };

Deno.serve(async (request: Request) => {
  const origin = request.headers.get('Origin') ?? '';
  const appUrl = appUrls.includes(origin) ? origin : appUrls[0];
  const headers = {
    'Access-Control-Allow-Origin': appUrl ?? '', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST', 'Content-Type': 'application/json', Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ ok: false, error: { code: 'UNKNOWN', message: 'Use POST.' } }, 405);
  if (!appUrl) return reply({ ok: false, error: { code: 'NOT_CONFIGURED', message: 'Set APP_URL for the invite-person function.' } });
  const authorization = request.headers.get('Authorization');
  if (!authorization) return reply({ ok: false, error: { code: 'UNAUTHENTICATED', message: 'Your session has ended. Sign in again.' } }, 401);
  try {
    return reply(await invitePerson(await request.json(), {
      caller: createClient(url, publishableKey, { ...options, global: { headers: { Authorization: authorization } } }),
      admin: createClient(url, secretKey, options),
      redirectTo: `${appUrl}/set-password`,
    }));
  } catch (error) {
    console.error('invite-person failed', error instanceof Error ? error.name : 'unknown');
    return reply({ ok: false, error: { code: 'UNKNOWN', message: 'The person could not be added. Try again.' } }, 500);
  }
});
