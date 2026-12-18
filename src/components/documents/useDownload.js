import { useCallback } from 'react';
import { useToast } from '@/context/ToastContext';
import { saveBlob } from '@/lib/browser';

/** Run a downloadService call and hand the result to the browser. */
export function useDownload() {
  const toast = useToast();
  return useCallback(async (request) => {
    const result = await request;
    if (!result.ok) return toast.error(result.error.message);
    saveBlob(result.data);
    return toast.success(result.data.isSample ? 'Sample placeholder downloaded. Demo documents have no real file.' : result.message ?? 'Download started.');
  }, [toast]);
}
