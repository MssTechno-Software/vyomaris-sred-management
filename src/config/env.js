/** Runtime configuration. The only file that reads import.meta.env. */
const raw = import.meta.env ?? {};

export const env = Object.freeze({
  appName: 'VYOMARIS',
  productName: 'SR&ED Management',
  apiBaseUrl: (raw.VITE_API_BASE_URL ?? '').replace(/\/+$/, ''),
  appEnv: raw.VITE_APP_ENV ?? 'development',
  demoMode: raw.VITE_DEMO_MODE !== 'false',
  mockLatencyMs: Number(raw.VITE_MOCK_LATENCY_MS ?? 220),
});
