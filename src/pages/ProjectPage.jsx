import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Archive, Download, FileSpreadsheet, Pencil } from 'lucide-react';
import { DOCUMENTATION_STAGES, PERMISSION, STAGE_BY_KEY } from '@/config';
import { Checklist } from '@/components/documents/Checklist';
import { useDownload } from '@/components/documents/useDownload';
import { DueDate } from '@/components/projects/KanbanBoard';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { ProjectOverview } from '@/components/projects/ProjectOverview';
import { TeamPanel } from '@/components/projects/TeamPanel';
import { ActivityFeed } from '@/components/shared/ActivityFeed';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { Button } from '@/components/ui/Button';
import { PageHeader, Progress, Tabs } from '@/components/ui/Display';
import { Menu } from '@/components/ui/Menu';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { canChangeProjectStage, canEditProject, canViewNotes } from '@/domain/permissions';
import { useFilters } from '@/hooks/useFilters';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { checklistService, downloadService, projectService } from '@/services';

export function ProjectPage() {
  const { projectId } = useParams();
  const project = useServiceQuery(['project', projectId], () => projectService.getProjectById(projectId));
  return <QueryBoundary query={project} rows={8}>{(data) => <Workspace key={data.id} project={data} />}</QueryBoundary>;
}

function Workspace({ project }) {
  const { access, can } = useAuth();
  const { filters: { tab = 'documents', stage }, setFilter } = useFilters();
  const [isEditing, setIsEditing] = useState(false);
  const checklist = useServiceQuery(['checklist', project.id], () => checklistService.getChecklist(project.id));
  const move = useServiceAction(projectService.updateProjectStage);
  const download = useDownload();
  const canMove = canChangeProjectStage(access, project);
  const tabs = [
    { id: 'documents', label: 'Documentation' }, { id: 'overview', label: 'Overview' }, { id: 'team', label: 'Employees' },
    canViewNotes(access, { project }) && { id: 'notes', label: 'Notes' }, can(PERMISSION.ACTIVITY_VIEW) && { id: 'activity', label: 'Activity' },
  ].filter(Boolean);

  return (
    <>
      <PageHeader title={project.name} description={project.description} aside={<span className="page-code">{project.code}</span>}
        back={can(PERMISSION.CLIENT_VIEW) ? { to: `/clients/${project.clientId}?tab=projects`, label: project.client.name } : { to: '/projects', label: 'Projects' }}
        actions={(
          <>
            <Menu label="Download" className="button button-secondary" trigger={<><Download size={16} aria-hidden />Download</>} items={[
              can(PERMISSION.DOCUMENT_DOWNLOAD) && { label: 'All documents (ZIP)', icon: Archive, onSelect: () => download(downloadService.getBundle({ projectId: project.id })) },
              { label: 'Checklist (CSV)', icon: FileSpreadsheet, onSelect: () => download(downloadService.getChecklistReport(project.id)) },
            ]} />
            {canEditProject(access, project) && <Button icon={Pencil} onClick={() => setIsEditing(true)}>Edit project</Button>}
          </>
        )} />
      <dl className="facts facts-bar panel">
        <div className="is-wide"><dt>{canMove ? <label htmlFor="project-stage">Kanban stage</label> : 'Kanban stage'}</dt><dd>
          {canMove ? (
            <select id="project-stage" className="input" value={project.stage} disabled={move.isPending} onChange={(event) => move.run(project.id, event.target.value)}>
              {DOCUMENTATION_STAGES.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          ) : STAGE_BY_KEY[project.stage].label}</dd></div>
        <div className="is-wide"><dt>Client</dt><dd>{project.client.name}</dd></div>
        <div><dt>Fiscal year</dt><dd>{project.fiscalYear.label}</dd></div>
        <div><dt>{project.completedDate ? 'Completed' : 'Expected completion'}</dt><dd><DueDate project={project} /></dd></div>
        <div className="is-wide"><dt>Documentation</dt><dd><Progress counts={project.progress} /></dd></div>
      </dl>
      <Tabs label="Project sections" tabs={tabs} active={tab} onChange={(id) => setFilter('tab', id === 'documents' ? '' : id)} />
      {tab === 'documents' && (
        <QueryBoundary query={checklist} rows={6}>
          {(stages) => <Checklist stages={stages} project={project} activeKey={stage} onChange={(key) => setFilter('stage', key)} />}
        </QueryBoundary>
      )}
      {tab === 'overview' && <ProjectOverview project={project} />}
      {tab === 'team' && <TeamPanel project={project} />}
      {tab === 'notes' && <NotesPanel entityType="project" entityId={project.id} scope={{ project }} />}
      {tab === 'activity' && <section className="panel"><ActivityFeed filters={{ projectId: project.id }} linkToProject={false} /></section>}
      {isEditing && <ProjectFormModal project={project} onClose={() => setIsEditing(false)} />}
    </>
  );
}
