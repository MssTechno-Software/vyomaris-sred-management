import { Link } from 'react-router-dom';
import { DOCUMENTATION_STAGES, STAGE_BY_KEY } from '@/config';
import { DueDate } from '@/components/projects/KanbanBoard';
import { StageLegend, StageMeter, StageProgress, describeCounts } from '@/components/projects/StageProgress';
import { Avatar } from '@/components/ui/Display';
import { EmptyState } from '@/components/ui/States';
import { plural } from '@/lib/format';

/** A compact row of figures. `to` makes one a link; `tone: 'error'` marks a figure that needs action. */
export function Figures({ figures }) {
  return (
    <div className="figures panel">
      {figures.map(({ label, value, to, tone }) => {
        const content = <><span>{label}</span><strong>{value}</strong></>;
        const className = value && tone ? `tone-${tone}` : '';
        return to ? <Link key={label} to={to} className={className}>{content}</Link> : <div key={label} className={className}>{content}</div>;
      })}
    </div>
  );
}

/** Every active project against the five stages. */
export function Register({ projects }) {
  return (
    <section className="panel">
      <header className="panel-header"><div><h2>Documentation by stage</h2><p>Every active project. Open a cell to go to that stage.</p></div><StageLegend /></header>
      {projects.length ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Documentation by stage">
          <table className="register">
            <thead><tr><th>Project</th>{DOCUMENTATION_STAGES.map((stage) => <th key={stage.key}>{stage.label}</th>)}<th>Due</th></tr></thead>
            <tbody>
              {projects.map((project) => (
                <tr key={project.id}>
                  <th scope="row"><Link className="row-link" to={`/projects/${project.id}`}>{project.name}</Link><small>{project.code}, {project.client.name}</small></th>
                  {project.stages.map((stage) => (
                    <td key={stage.key}>
                      <Link className={`register-cell ${stage.key === project.stage ? 'is-current' : ''}`} to={`/projects/${project.id}?stage=${stage.key}`}
                        title={describeCounts(stage.counts, stage.restrictedCount)} aria-label={`${project.name}, ${STAGE_BY_KEY[stage.key].label}: ${describeCounts(stage.counts, stage.restrictedCount)}${stage.key === project.stage ? ', Kanban stage' : ''}`}>
                        <StageMeter counts={stage.counts} /><span>{stage.counts.total ? `${stage.counts.reviewed}/${stage.counts.total}` : describeCounts(stage.counts, stage.restrictedCount)}</span>
                      </Link>
                    </td>
                  ))}
                  <td><DueDate project={project} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="No active projects" message="New projects will be listed here." />}
    </section>
  );
}

export function Workload({ workload }) {
  const max = Math.max(1, ...workload.map((entry) => entry.openItems));
  return (
    <section className="panel">
      <header className="panel-header"><div><h2>Team workload</h2><p>Items left to collect or revise on each person’s projects</p></div></header>
      {workload.length ? (
        <ul className="workload">
          {workload.map(({ user, openItems, projectCount }) => (
            <li key={user.id}>
              <Avatar user={user} /><Link className="row-link" to={`/projects?memberId=${user.id}`}>{user.name}</Link><span className="muted">{plural(projectCount, 'project')}</span>
              <span className="workload-bar" aria-hidden><i style={{ width: `${(openItems / max) * 100}%` }} /></span><strong>{openItems}</strong>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="Nobody is assigned yet" />}
    </section>
  );
}

/** Projects with their stage, due date and progress per stage. */
export function ProjectList({ title, projects, empty }) {
  return (
    <section className="panel">
      <header className="panel-header"><h2>{title}</h2><Link to="/projects">Open board</Link></header>
      {projects.length ? (
        <ul className="project-lines">
          {projects.map((project) => (
            <li key={project.id}>
              <Link className="row-link" to={`/projects/${project.id}`}>{project.name}</Link>
              <small><DueDate project={project} /></small>
              <small className="is-wide">{project.code}, {project.client.name}<br />{STAGE_BY_KEY[project.stage].label}</small>
              <StageProgress stages={project.stages} />
            </li>
          ))}
        </ul>
      ) : empty}
    </section>
  );
}
