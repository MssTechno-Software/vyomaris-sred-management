import { env } from '@/config';

/** The logo has dark green lettering: only use it on light surfaces. */
export function Logo() {
  return <img src="/brand/logo-full.webp" width="720" height="208" alt={env.appName} />;
}

/** The logo in the sidebar and phone header. `compact` shows only its symbol. */
export function Brand({ compact = false }) {
  if (compact) return <img className="brand-mark" src="/brand/logo-mark-96.webp" width="96" height="78" alt={env.appName} />;
  return <span className="brand"><Logo /><small>{env.productName}</small></span>;
}
