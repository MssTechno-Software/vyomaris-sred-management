import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useToast } from '@/context/ToastContext';
import { ERROR_CODE, unwrap } from '@/lib/result';

/** Read through a service. Turns the service envelope into TanStack Query state. */
export function useServiceQuery(key, read, options) {
  return useQuery({ queryKey: key, queryFn: async () => unwrap(await read()), ...options });
}

/**
 * Write through a service. `run` resolves to the envelope once screens are up to date.
 * Set `toastErrors: false` where the caller shows the error itself, as forms do.
 */
export function useServiceAction(action, { toastErrors = true } = {}) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [isPending, setIsPending] = useState(false);

  const run = useCallback(async (...args) => {
    setIsPending(true);
    try {
      const result = await action(...args);
      if (result.ok) {
        await queryClient.invalidateQueries();
        if (result.message) toast.success(result.message);
      } else if (result.error.code === ERROR_CODE.UNAUTHENTICATED) {
        queryClient.setQueryData(['access'], null);
      } else if (toastErrors) {
        toast.error(result.error.message);
      }
      return result;
    } finally {
      setIsPending(false);
    }
  }, [action, queryClient, toast, toastErrors]);

  return { run, isPending };
}
