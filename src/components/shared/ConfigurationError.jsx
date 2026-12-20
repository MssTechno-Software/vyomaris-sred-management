import { env } from '@/config';

/** Shown instead of the app when it has no usable Supabase project. There is no other data source to fall back to. */
export function ConfigurationError({ problems }) {
  return (
    <main className="empty-state full-page" role="alert">
      <h1>Supabase is not configured</h1>
      <p>{env.appName} cannot start until these settings are fixed:</p>
      <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
      <p>Locally, set them in .env.local and restart the development server. On a host, set them there and build again.</p>
    </main>
  );
}
