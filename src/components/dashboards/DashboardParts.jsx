import { Link } from 'react-router-dom';
import { STAGE_BY_KEY } from '@/config';
import { DueDate } from '@/components/projects/KanbanBoard';
import { StageProgress } from '@/components/projects/StageProgress';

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
