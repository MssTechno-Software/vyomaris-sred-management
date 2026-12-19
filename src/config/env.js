/** Runtime configuration. The only file that reads import.meta.env. */
const raw = import.meta.env ?? {};
const supabaseUrl = raw.VITE_SUPABASE_URL ?? '';
const supabaseKey = raw.VITE_SUPABASE_PUBLISHABLE_KEY ?? '';

export const env = Object.freeze({
  appName: 'VYOMARIS',
  productName: 'SR&ED Management',
  apiBaseUrl: (raw.VITE_API_BASE_URL ?? '').replace(/\/+$/, ''),
  appEnv: raw.VITE_APP_ENV ?? 'development',
  supabaseUrl,
  supabaseKey,
  /** Demo data lives in the browser. It is on only when asked for, or when no Supabase project is configured. */
  demoMode: raw.VITE_DEMO_MODE ? raw.VITE_DEMO_MODE === 'true' : !(supabaseUrl && supabaseKey),
  mockLatencyMs: Number(raw.VITE_MOCK_LATENCY_MS ?? 220),
});
