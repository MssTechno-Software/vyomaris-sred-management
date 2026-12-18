import { PERMISSION } from '@/config';
import { ActivityFeed } from '@/components/shared/ActivityFeed';
import { PageHeader } from '@/components/ui/Display';
import { FilterSelect } from '@/components/ui/Field';
import { useAuth } from '@/context/AuthContext';
import { useFilters } from '@/hooks/useFilters';
import { useServiceQuery } from '@/hooks/useService';
import { toOptions } from '@/lib/format';
import { clientService, employeeService, projectService } from '@/services';

export function ActivityPage() {
  const { can } = useAuth();
  const { filters, setFilter } = useFilters();
  const projects = useServiceQuery(['projects', {}], () => projectService.getProjects());
  const clients = useServiceQuery(['clients', {}], () => clientService.getClients(), { enabled: can(PERMISSION.CLIENT_VIEW) });
  const employees = useServiceQuery(['employees', {}], () => employeeService.getEmployees(), { enabled: can(PERMISSION.EMPLOYEE_VIEW) });
  return (
    <>
      <PageHeader title="Activity" description="The latest 100 changes you have access to." />
      <div className="filters">
        {can(PERMISSION.CLIENT_VIEW) && <FilterSelect label="Client" allLabel="All clients" value={filters.clientId} onChange={(value) => setFilter('clientId', value)} options={toOptions(clients.data ?? [], 'name')} />}
        <FilterSelect label="Project" allLabel="All projects" value={filters.projectId} onChange={(value) => setFilter('projectId', value)}
          options={(projects.data ?? []).map((project) => ({ value: project.id, label: `${project.code} ${project.name}` }))} />
        {can(PERMISSION.EMPLOYEE_VIEW) && <FilterSelect label="Employee" allLabel="All employees" value={filters.actorId} onChange={(value) => setFilter('actorId', value)} options={toOptions(employees.data ?? [], 'name')} />}
      </div>
      <section className="panel"><ActivityFeed filters={filters} /></section>
    </>
  );
}
