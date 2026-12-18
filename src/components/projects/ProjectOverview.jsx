import { Link } from 'react-router-dom';
import { DocumentRow } from '@/components/documents/DocumentRow';
import { useAuth } from '@/context/AuthContext';
import { documentAbilities } from '@/domain/permissions';
import { useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { documentService } from '@/services';

const SECTIONS = [
  ['description', 'Description'], ['objectives', 'Objectives'], ['uncertainties', 'Scientific or technological uncertainties'],
  ['technologyStack', 'Existing system and technology stack'], ['proposedSolution', 'Proposed solution'],
];

export function ProjectOverview({ project }) {
  const { access } = useAuth();
  const abilities = documentAbilities(access, { project });
  const files = useServiceQuery(['attachments', 'project', project.id], () => documentService.getAttachments('project', project.id), { enabled: abilities.view });
  const written = SECTIONS.filter(([key]) => project[key]);
  return (
    <div className="columns">
      <div className="stack">
        <section className="panel">
          <header className="panel-header"><h2>About the work</h2></header>
          <div className="panel-body prose">
            {written.map(([key, label]) => <div key={key}><h3>{label}</h3><p>{project[key]}</p></div>)}
            {!written.length && <p className="muted">Nothing has been written yet. Edit the project to describe the work.</p>}
          </div>
        </section>
        {files.data?.length > 0 && (
          <section className="panel">
            <header className="panel-header"><h2>Files from the project idea</h2></header>
            <div className="document-list is-plain">{files.data.map((document) => <DocumentRow key={document.id} document={document} abilities={abilities} />)}</div>
          </section>
        )}
      </div>
      <section className="panel">
        <header className="panel-header"><h2>Details</h2></header>
        <dl className="panel-body facts">
          <div><dt>Start date</dt><dd>{formatDate(project.startDate)}</dd></div>
          <div><dt>Expected completion</dt><dd>{formatDate(project.dueDate)}</dd></div>
          {project.completedDate && <div><dt>Completed on</dt><dd>{formatDate(project.completedDate)}</dd></div>}
          <div><dt>Project identification code</dt><dd>{project.identificationCode || 'Not set'}</dd></div>
          <div><dt>Field of science or technology code</dt><dd>{project.scienceCode || 'Not set'}</dd></div>
          {project.continues && <div><dt>Continues</dt><dd><Link to={`/projects/${project.continues.id}`}>{project.continues.code}, {project.continues.fiscalYear}</Link></dd></div>}
        </dl>
      </section>
    </div>
  );
}
