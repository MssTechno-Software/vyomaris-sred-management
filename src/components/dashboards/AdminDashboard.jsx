import { Link } from 'react-router-dom';
import { ProjectsView } from '@/components/projects/ProjectsView';
import { ActivityFeed } from '@/components/shared/ActivityFeed';
import { EmptyState } from '@/components/ui/States';
import { Figures, Register, Workload } from './DashboardParts';

/** Admin: key figures and the board first, then documentation, people, ideas and activity. */
export function AdminDashboard({ data: { counts, projects, workload, openIdeas } }) {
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
      <div className="stack dashboard-more">
        <Register projects={projects} />
        <div className="columns columns-even">
          <Workload workload={workload} />
          <section className="panel">
            <header className="panel-header"><h2>Ideas waiting for a decision</h2><Link to="/ideas">All ideas</Link></header>
            {openIdeas.length ? (
              <ul className="row-list">
                {openIdeas.map((idea) => <li key={idea.id}><span className="grow"><Link className="row-link" to={`/clients/${idea.clientId}?tab=ideas`}>{idea.title}</Link><small>{idea.client.name}, added by {idea.submittedBy?.name ?? 'a removed person'}</small></span></li>)}
              </ul>
            ) : <EmptyState title="Nothing to decide" message="New project ideas will show up here." />}
          </section>
        </div>
        <section className="panel">
          <header className="panel-header"><h2>Recent activity</h2><Link to="/activity">All activity</Link></header>
          <ActivityFeed filters={{ limit: 8 }} />
        </section>
      </div>
    </>
  );
}
