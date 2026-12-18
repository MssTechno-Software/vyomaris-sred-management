import { KanbanSquare, Rows3 } from 'lucide-react';
import { DOCUMENTATION_STAGES } from '@/config';
import { Button } from '@/components/ui/Button';
import { FilterInput, FilterSelect } from '@/components/ui/Field';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { DUE_FILTERS } from '@/domain/workflow';
import { useFilters } from '@/hooks/useFilters';
import { useServiceQuery } from '@/hooks/useService';
import { toOptions } from '@/lib/format';
import { projectService } from '@/services';
import { KanbanBoard } from './KanbanBoard';
import { ProjectTable } from './ProjectTable';
import { StageLegend } from './StageProgress';

const unique = (items, key = 'id') => [...new Map(items.filter(Boolean).map((item) => [item[key], item])).values()];
const byName = (a, b) => a.name.localeCompare(b.name);

/** The board and its list view, with shared filters. Used on the admin dashboard and the projects page. */
export function ProjectsView() {
  const { filters: { view = 'board', ...filters }, setFilter, clearFilters } = useFilters();
  const isBoard = view === 'board';
  const projects = useServiceQuery(['projects', filters], () => projectService.getProjects(filters), { placeholderData: (previous) => previous });
  const all = useServiceQuery(['projects', {}], () => projectService.getProjects()).data ?? [];
  const isFiltered = Object.keys(filters).length > 0;

  const clients = unique(all.map((project) => project.client)).sort(byName);
  const years = unique(all.map((project) => project.fiscalYear), 'label').sort((a, b) => b.label.localeCompare(a.label));
  const people = unique(all.flatMap((project) => [project.manager, ...project.team.map((member) => member.user)])).sort(byName);

  return (
    <>
      <div className="filters">
        <FilterInput label="Search projects" placeholder="Search name or project ID" value={filters.query} onChange={(value) => setFilter('query', value)} />
        <FilterSelect label="Client" allLabel="All clients" value={filters.clientId} onChange={(value) => setFilter('clientId', value)} options={toOptions(clients, 'name')} />
        <FilterSelect label="Fiscal year" allLabel="All fiscal years" value={filters.fiscalYear} onChange={(value) => setFilter('fiscalYear', value)} options={years.map(({ label }) => ({ value: label, label }))} />
        <FilterSelect label="Employee" allLabel="All employees" value={filters.memberId} onChange={(value) => setFilter('memberId', value)} options={toOptions(people, 'name')} />
        {(!isBoard || filters.stage) && <FilterSelect label="Kanban stage" allLabel="All stages" value={filters.stage} onChange={(value) => setFilter('stage', value)} options={DOCUMENTATION_STAGES.map(({ key, label }) => ({ value: key, label }))} />}
        <FilterSelect label="Due date" allLabel="Any due date" value={filters.due} onChange={(value) => setFilter('due', value)} options={toOptions(DUE_FILTERS)} />
        {filters.attention && <FilterSelect label="Attention" allLabel="All projects" value={filters.attention} onChange={(value) => setFilter('attention', value)} options={[{ value: '1', label: 'Needs attention' }]} />}
        {isFiltered && <Button variant="quiet" onClick={clearFilters}>Clear filters</Button>}
        <div className="filters-end">
          <StageLegend />
          <div className="segmented" role="group" aria-label="View">
            <button type="button" aria-pressed={isBoard} onClick={() => setFilter('view', '')}><KanbanSquare size={15} aria-hidden />Board</button>
            <button type="button" aria-pressed={!isBoard} onClick={() => setFilter('view', 'list')}><Rows3 size={15} aria-hidden />List</button>
          </div>
        </div>
      </div>
      <QueryBoundary query={projects} rows={8} empty={(
        <EmptyState title={isFiltered ? 'No projects match' : 'No projects yet'} message={isFiltered ? 'Try fewer filters.' : 'Projects you can see will be listed here.'}
          action={isFiltered && <Button onClick={clearFilters}>Clear filters</Button>} />
      )}>
        {(list) => (isBoard ? <KanbanBoard projects={list} /> : <ProjectTable projects={list} />)}
      </QueryBoundary>
    </>
  );
}
