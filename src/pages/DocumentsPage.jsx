import { Files } from 'lucide-react';
import { DOCUMENT_STATUS } from '@/config';
import { DocumentQueue } from '@/components/documents/DocumentQueue';
import { PageHeader, Tabs } from '@/components/ui/Display';
import { FilterInput, FilterSelect } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/States';
import { useFilters } from '@/hooks/useFilters';
import { useServiceQuery } from '@/hooks/useService';
import { projectService } from '@/services';

const TABS = [
  { id: '', label: 'All documents' }, { id: DOCUMENT_STATUS.UPLOADED, label: 'To review' },
  { id: DOCUMENT_STATUS.REVISION_REQUIRED, label: 'Revision Required' }, { id: DOCUMENT_STATUS.REVIEWED, label: 'Reviewed' },
];

export function DocumentsPage() {
  const { filters, setFilter } = useFilters();
  const projects = useServiceQuery(['projects', {}], () => projectService.getProjects());
  return (
    <>
      <PageHeader title="Documents" description="Everything uploaded to the projects you can see, newest first. Upload from a project’s checklist." />
      <Tabs label="Document status" tabs={TABS} active={filters.status ?? ''} onChange={(id) => setFilter('status', id)} />
      <div className="filters">
        <FilterInput label="Search documents" placeholder="Search document or project" value={filters.query} onChange={(value) => setFilter('query', value)} />
        <FilterSelect label="Project" allLabel="All projects" value={filters.projectId} onChange={(value) => setFilter('projectId', value)}
          options={(projects.data ?? []).map((project) => ({ value: project.id, label: `${project.code} ${project.name}` }))} />
      </div>
      <section className="panel">
        <DocumentQueue key={JSON.stringify(filters)} hasCount filters={filters} empty={<EmptyState icon={Files} title="No documents here" message={filters.query || filters.projectId ? 'Try fewer filters.' : 'Documents with this status will be listed here.'} />} />
      </section>
    </>
  );
}
