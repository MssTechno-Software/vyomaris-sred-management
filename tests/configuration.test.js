/** The app has one data source. Without a usable Supabase project it says so, and never shows anything else. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const URL_OK = 'https://abcdefghijklmnopqrst.supabase.co';
const KEY_OK = 'sb_publishable_test';
const load = async (values = {}) => {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
  return { env: (await import('@/config')).env, services: await import('@/services'), supabase: (await import('@/lib/supabase')).supabase };
};
beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllEnvs(); });

describe('configuration', () => {
  it('names each missing setting, and every service reports it instead of returning records', async () => {
    const { env, services, supabase } = await load();
    expect(env.problems).toEqual(['VITE_SUPABASE_URL is missing.', 'VITE_SUPABASE_PUBLISHABLE_KEY is missing.']);
    expect(supabase).toBeNull();
    for (const result of [
      await services.authService.login({ email: 'a@b.test', password: 'x' }), await services.authService.getCurrentAccess(),
      await services.projectService.getProjects(), await services.dashboardService.getDashboard(), await services.clientService.createClient({ name: 'x' }),
    ]) {
      expect(result).toMatchObject({ ok: false, error: { code: 'NOT_CONFIGURED' } });
      expect(result).not.toHaveProperty('data');
    }
  });
  it('ignores the old demo switch', async () => {
    const { env, services } = await load({ VITE_DEMO_MODE: 'true' });
    expect(env.problems).toHaveLength(2);
    expect((await services.projectService.getProjects()).error.code).toBe('NOT_CONFIGURED');
  });
  it('refuses a secret key or a malformed address without repeating the value', async () => {
    const { env } = await load({ VITE_SUPABASE_URL: `${URL_OK}/rest/v1`, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_hidden' });
    expect(env.problems).toHaveLength(2);
    expect(env.problems.join()).not.toContain('hidden');
  });
  it('starts with a project URL and a publishable key', async () => {
    const { env, supabase } = await load({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: KEY_OK });
    expect(env.problems).toEqual([]);
    expect(supabase).not.toBeNull();
  });
});
