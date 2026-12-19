import { Link } from 'react-router-dom';
import { CircleCheck } from 'lucide-react';
import { DOCUMENT_STATUS } from '@/config';
import { DocumentQueue } from '@/components/documents/DocumentQueue';
import { EmptyState } from '@/components/ui/States';
import { Figures, ProjectList } from './DashboardParts';

/** Manager: what is waiting for a decision, then how the managed projects are doing. */
export function ManagerDashboard({ data: { counts, projects } }) {
  return (
    <>
      <Figures figures={[
        { label: 'Documents to review', value: counts.pendingReviews, to: '/documents?status=uploaded' },
        { label: 'Revisions requested', value: counts.revisions, to: '/documents?status=revisionRequired' },
        { label: 'Active projects', value: counts.activeProjects, to: '/projects' },
        { label: 'Due in two weeks', value: counts.dueSoon, to: '/projects?view=list&due=soon' },
        { label: 'Past their due date', value: counts.overdue, to: '/projects?view=list&due=late', tone: 'error' },
      ]} />
      <div className="columns">
        <div className="stack">
          <section className="panel">
            <header className="panel-header"><h2>Waiting for your review</h2><Link to="/documents?status=uploaded">All documents to review</Link></header>
            <DocumentQueue filters={{ status: DOCUMENT_STATUS.UPLOADED }} limit={7} empty={<EmptyState icon={CircleCheck} title="Nothing to review" message="New uploads on your projects will appear here." />} />
          </section>
          <section className="panel">
            <header className="panel-header"><h2>Revisions requested</h2><Link to="/documents?status=revisionRequired">All revisions</Link></header>
            <DocumentQueue filters={{ status: DOCUMENT_STATUS.REVISION_REQUIRED }} limit={4} empty={<EmptyState icon={CircleCheck} title="No open revisions" message="Documents you send back stay here until they are replaced." />} />
          </section>
        </div>
        <ProjectList title="Due next" projects={projects.slice(0, 5)} empty={<EmptyState title="No active projects" message="Projects you manage will appear here." />} />
      </div>
    </>
  );
}
