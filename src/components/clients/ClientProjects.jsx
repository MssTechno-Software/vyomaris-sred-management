import { ProjectTable } from '@/components/projects/ProjectTable';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { fiscalYearService, projectService } from '@/services';

export function ClientProjects({ clientId }) {
  const years = useServiceQuery(['fiscalYears', { clientId }], () => fiscalYearService.getFiscalYears({ clientId }));
  const projects = useServiceQuery(['projects', { clientId }], () => projectService.getProjects({ clientId }));
  return (
    <QueryBoundary query={projects}>
      {(list) => (
        <QueryBoundary query={years} empty={<EmptyState title="No fiscal years yet" message="Add a fiscal year on the Overview tab, then create projects in it." />}>
          {(yearList) => (
            <div className="stack">
              {yearList.map((year) => {
                const own = list.filter((project) => project.fiscalYearId === year.id);
                return (
                  <section key={year.id}>
                    <header className="section-header"><h2>{year.label}</h2><span>{formatDate(year.startDate)} to {formatDate(year.endDate)}</span></header>
                    {own.length ? <ProjectTable projects={own} isClientPage /> : <div className="panel"><EmptyState title={`No projects in ${year.label}`} /></div>}
                  </section>
                );
              })}
            </div>
          )}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}
