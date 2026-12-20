import { createContext, useContext, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { hasPermission } from '@/domain/permissions';
import { useServiceQuery } from '@/hooks/useService';
import { authService } from '@/services';

const AuthContext = createContext(null);

/** Drop the previous person's data. The access query stays, because AuthProvider is subscribed to it. */
const forgetData = (queryClient) => queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'access' });

export function AuthProvider({ children }) {
  const queryClient = useQueryClient();
  const { data: access = null, isPending, error, refetch } = useServiceQuery(['access'], authService.getCurrentAccess, { staleTime: Infinity });

  useEffect(() => authService.onSignedOut(() => {
    queryClient.setQueryData(['access'], null);
    forgetData(queryClient);
  }), [queryClient]);

  const value = useMemo(() => ({
    access,
    user: access?.user ?? null,
    isLoading: isPending,
    /** Set when it is not known whether someone is signed in, because Supabase did not answer. */
    error,
    retry: refetch,
    can: (permission) => hasPermission(access, permission),
    async login(credentials) {
      const result = await authService.login(credentials);
      if (result.ok) {
        forgetData(queryClient);
        queryClient.setQueryData(['access'], result.data);
      }
      return result;
    },
    async logout() {
      await authService.logout();
      queryClient.setQueryData(['access'], null);
      forgetData(queryClient);
    },
  }), [access, isPending, error, refetch, queryClient]);

  return <AuthContext value={value}>{children}</AuthContext>;
}

export const useAuth = () => useContext(AuthContext);
