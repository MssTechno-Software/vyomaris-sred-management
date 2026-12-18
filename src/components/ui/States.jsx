import { FolderOpen, Lock, SearchX, TriangleAlert } from 'lucide-react';
import { ERROR_CODE } from '@/lib/result';
import { Button } from './Button';

export function EmptyState({ title, message, icon: Icon = FolderOpen, action }) {
  return (
    <div className="empty-state">
      <Icon size={26} strokeWidth={1.6} aria-hidden />
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

const ERROR_COPY = {
  [ERROR_CODE.FORBIDDEN]: { title: 'You cannot open this', icon: Lock },
  [ERROR_CODE.NOT_FOUND]: { title: 'Not found', icon: SearchX },
  [ERROR_CODE.NETWORK]: { title: 'No connection', icon: TriangleAlert, canRetry: true },
};

export function ErrorState({ error, onRetry }) {
  const { title, icon, canRetry } = ERROR_COPY[error.code] ?? { title: 'This did not load', icon: TriangleAlert, canRetry: true };
  return (
    <div role="alert">
      <EmptyState title={title} message={error.message} icon={icon}
        action={canRetry ? <Button onClick={onRetry}>Try again</Button> : <Button to="/dashboard">Go to dashboard</Button>} />
    </div>
  );
}

export function Skeleton({ rows = 4 }) {
  return (
    <div className="skeleton" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => <span key={index} />)}
    </div>
  );
}

/** Shows the loading, error and empty states of a query, then its data. */
export function QueryBoundary({ query, rows, isEmpty = (data) => Array.isArray(data) && data.length === 0, empty, children }) {
  if (query.isPending) return <Skeleton rows={rows} />;
  if (query.isError) return <ErrorState error={query.error} onRetry={query.refetch} />;
  if (empty && isEmpty(query.data)) return empty;
  return children(query.data);
}
