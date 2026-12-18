import { Link } from 'react-router-dom';
import { STAGE_BY_KEY } from '@/config';
import { AvatarStack, StatusBadge } from '@/components/ui/Display';
import { DueDate, projectSignal } from './KanbanBoard';
import { StageProgress } from './StageProgress';

export function ProjectTable({ projects, isClientPage }) {
  return (
    <div className="table-wrap panel">
      <table className="stacks">
        <thead><tr><th>Project</th>{!isClientPage && <th>Client</th>}<th>Kanban stage</th><th>Documentation</th><th>Due or completed</th><th>Assigned</th></tr></thead>
        <tbody>
          {projects.map((project) => {
            const signal = projectSignal(project);
            return (
              <tr key={project.id}>
                <td><Link className="row-link" to={`/projects/${project.id}`}>{project.name}</Link><small>{project.code}</small></td>
                {!isClientPage && <td data-label="Client"><span>{project.client.name}<small>{project.fiscalYear.label}</small></span></td>}
                <td data-label="Kanban stage">{STAGE_BY_KEY[project.stage].label}</td>
                <td data-label="Documentation"><span className="progress"><span>{project.progress.reviewed} of {project.progress.total} reviewed</span><StageProgress stages={project.stages} /></span></td>
                <td data-label="Due or completed"><span><DueDate project={project} />{signal && signal.tone !== 'info' && <><br /><StatusBadge status={signal} /></>}</span></td>
                <td data-label="Assigned"><AvatarStack users={project.team.map((member) => member.user)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
