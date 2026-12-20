import { Navigate, useLocation } from 'react-router-dom';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { ERROR_CODE } from '@/lib/result';

export function RequireAuth({ children }) {
  const { user, isLoading, error, retry } = useAuth();
  const location = useLocation();
  if (isLoading) return <div className="full-page"><Skeleton rows={3} /></div>;
  if (!user && error) return <div className="full-page"><ErrorState error={error} onRetry={retry} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

export function RequirePermission({ permission, children }) {
  const { can } = useAuth();
  if (can(permission)) return children;
  return <ErrorState error={{ code: ERROR_CODE.FORBIDDEN, message: 'Your role does not include this page. Ask an administrator for access.' }} />;
}
