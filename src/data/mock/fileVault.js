/**
 * Holds files added during this browser session. Nothing is written to disk or localStorage,
 * so a reload clears it. A backend replaces this with multipart upload to private object storage.
 */
import { env } from '@/config';

const files = new Map();
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export const fileVault = {
  /** Progress is simulated, because the browser already has the whole file. */
  async put(storageKey, file, onProgress = () => {}) {
    for (const percent of [15, 40, 70, 90]) {
      onProgress(percent);
      await pause(env.mockLatencyMs / 2);
    }
    files.set(storageKey, file);
    onProgress(100);
  },
  get: (storageKey) => files.get(storageKey) ?? null,
  clear: () => files.clear(),
};
