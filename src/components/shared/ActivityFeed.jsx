import { Link } from 'react-router-dom';
import { History } from 'lucide-react';
import { Avatar } from '@/components/ui/Display';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useServiceQuery } from '@/hooks/useService';
import { formatDayHeading, formatRelative } from '@/lib/dates';
import { activityService } from '@/services';

const groupByDay = (entries) => Map.groupBy
  ? [...Map.groupBy(entries, (entry) => formatDayHeading(entry.createdAt))]
  : Object.entries(entries.reduce((days, entry) => {
    (days[formatDayHeading(entry.createdAt)] ??= []).push(entry);
    return days;
  }, {}));

/** `filters` are passed to activityService.getActivity. */
export function ActivityFeed({ filters = {}, linkToProject = true }) {
  const query = useServiceQuery(['activity', filters], () => activityService.getActivity(filters));
  return (
    <QueryBoundary query={query} rows={6} empty={<EmptyState icon={History} title="No activity yet" message="Uploads, reviews and changes will be listed here." />}>
      {(entries) => (
        <div className="activity">
          {groupByDay(entries).map(([day, items]) => (
            <section key={day}>
              <h3>{day}</h3>
              <ul>
                {items.map((entry) => (
                  <li key={entry.id}>
                    <Avatar user={entry.actor} size="small" />
                    <p>
                      <strong>{entry.actor?.name ?? 'Removed person'}</strong>{' '}
                      {linkToProject && entry.projectId ? <Link to={`/projects/${entry.projectId}`}>{entry.summary}</Link> : entry.summary}
                    </p>
                    <time dateTime={entry.createdAt}>{formatRelative(entry.createdAt)}</time>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </QueryBoundary>
  );
}
