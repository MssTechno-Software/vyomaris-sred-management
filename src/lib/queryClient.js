import { QueryCache, QueryClient } from '@tanstack/react-query';
import { ERROR_CODE } from './result';

const RETRYABLE = new Set([ERROR_CODE.NETWORK]);

/** Server-like data lives here. Temporary UI state stays in components or the URL. */
export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (count, error) => RETRYABLE.has(error.code) && count < 2,
      },
    },
    queryCache: new QueryCache({
      onError: (error) => {
        if (error.code === ERROR_CODE.UNAUTHENTICATED) client.setQueryData(['access'], null);
      },
    }),
  });
  return client;
}
