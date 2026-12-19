import { ProjectsView } from '@/components/projects/ProjectsView';
import { Figures } from './DashboardParts';

export function AdminDashboard({ data: { counts } }) {
  return (
    <>
      <Figures figures={[
        { label: 'Total clients', value: counts.clients, to: '/clients' },
        { label: 'Active projects', value: counts.activeProjects, to: '/projects' },
        { label: 'Documents to review', value: counts.pendingReviews, to: '/documents?status=uploaded' },
        { label: 'Revisions required', value: counts.revisions, to: '/documents?status=revisionRequired', tone: 'error' },
        { label: 'Past their due date', value: counts.overdue, to: '/projects?view=list&due=late', tone: 'error' },
        { label: 'Need attention', value: counts.attention, to: '/projects?attention=1', tone: 'error' },
      ]} />
      <ProjectsView />
    </>
  );
}
