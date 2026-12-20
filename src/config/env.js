/** Runtime configuration. The only file that reads import.meta.env. */
const raw = import.meta.env ?? {};
const supabaseUrl = raw.VITE_SUPABASE_URL ?? '';
const supabaseKey = raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

/** The role inside a legacy JWT key, or null when it is not one. */
function legacyKeyRole(key) {
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role ?? null; } catch { return null; }
}

/** What is wrong with the Supabase settings. Never includes the values themselves. */
function supabaseProblems(url, key) {
  const problems = [];
  const parsed = URL.canParse(url) ? new URL(url) : null;
  const isLocal = ['localhost', '127.0.0.1'].includes(parsed?.hostname);
  if (!url) problems.push('VITE_SUPABASE_URL is missing.');
  else if (!parsed || !(parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:')) || parsed.pathname !== '/' || parsed.search || parsed.hash) {
    problems.push('VITE_SUPABASE_URL is not a valid project URL. It looks like https://<project ref>.supabase.co, with nothing after it.');
  }
  const role = legacyKeyRole(key);
  if (!key) problems.push('VITE_SUPABASE_PUBLISHABLE_KEY is missing.');
  else if (key.startsWith('sb_secret_') || role === 'service_role') problems.push('VITE_SUPABASE_PUBLISHABLE_KEY holds a secret key. Replace it with the publishable key.');
  else if (!/^sb_publishable_\S+$/.test(key) && role !== 'anon') problems.push('VITE_SUPABASE_PUBLISHABLE_KEY is not a valid publishable key.');
  return problems;
}

export const env = Object.freeze({
  appName: 'VYOMARIS',
  productName: 'SR&ED Management',
  apiBaseUrl: (raw.VITE_API_BASE_URL ?? '').replace(/\/+$/, ''),
  appEnv: raw.VITE_APP_ENV ?? 'development',
  supabaseUrl,
  supabaseKey,
  /** Empty when the app can start. Otherwise main.jsx shows these instead of the app. */
  problems: supabaseProblems(supabaseUrl, supabaseKey),
});
