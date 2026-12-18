import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { ArrowRightLeft } from 'lucide-react';
import { DOCUMENTATION_STAGES } from '@/config';
import { AvatarStack, StatusBadge } from '@/components/ui/Display';
import { Menu } from '@/components/ui/Menu';
import { useAuth } from '@/context/AuthContext';
import { canChangeProjectStage } from '@/domain/permissions';
import { isActiveProject, isOverdue } from '@/domain/workflow';
import { useServiceAction } from '@/hooks/useService';
import { formatDate, formatDue } from '@/lib/dates';
import { plural } from '@/lib/format';
import { projectService } from '@/services';
import { StageProgress } from './StageProgress';

/** The five SR&ED stages as columns. Moving a card saves at once and never changes a document. */
export function KanbanBoard({ projects }) {
  const { access } = useAuth();
  const [draggingId, setDraggingId] = useState(null);
  const [pendingMove, setPendingMove] = useState(null);
  const { run } = useServiceAction(projectService.updateProjectStage);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  /** Show the card in its new column at once. A refused move puts it back. */
  const move = async (project, stage) => {
    if (project.stage === stage) return;
    setPendingMove({ projectId: project.id, stage });
    await run(project.id, stage);
    setPendingMove(null);
  };
  const shown = projects.map((project) => (project.id === pendingMove?.projectId ? { ...project, stage: pendingMove.stage } : project));
  const dragging = projects.find((project) => project.id === draggingId);

  return (
    <DndContext sensors={sensors} onDragStart={({ active }) => setDraggingId(active.id)} onDragCancel={() => setDraggingId(null)}
      onDragEnd={({ over }) => {
        setDraggingId(null);
        if (over && dragging) move(dragging, over.id);
      }}>
      <div className="kanban">
        {DOCUMENTATION_STAGES.map((stage) => (
          <Column key={stage.key} stage={stage} projects={shown.filter((project) => project.stage === stage.key)}
            renderCard={(project) => <DraggableCard key={project.id} project={project} canMove={canChangeProjectStage(access, project)} onMove={move} />} />
        ))}
      </div>
      <DragOverlay>{dragging && <ProjectCard project={dragging} isOverlay />}</DragOverlay>
    </DndContext>
  );
}

function Column({ stage, projects, renderCard }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.key });
  return (
    <section ref={setNodeRef} className={`kanban-column ${isOver ? 'is-over' : ''}`} aria-label={stage.label}>
      <header><h2>{stage.label}</h2><span aria-label={plural(projects.length, 'project')}>{projects.length}</span></header>
      <div className="kanban-cards">
        {projects.map(renderCard)}
        {!projects.length && <p className="kanban-empty">No projects in this stage</p>}
      </div>
    </section>
  );
}

function DraggableCard({ project, canMove, onMove }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: project.id, disabled: !canMove });
  return (
    <div ref={setNodeRef} {...listeners} className={`${isDragging ? 'is-dragging' : ''} ${canMove ? 'is-draggable' : ''}`}>
      <ProjectCard project={project} menu={canMove && (
        <Menu label={`Move ${project.name}`} trigger={<ArrowRightLeft size={14} aria-hidden />}
          items={DOCUMENTATION_STAGES.filter((stage) => stage.key !== project.stage).map((stage) => ({ label: stage.label, onSelect: () => onMove(project, stage.key) }))} />
      )} />
    </div>
  );
}

/** The one thing about a project that most needs saying, if anything does. */
export function projectSignal(project) {
  if (!isActiveProject(project)) return { label: 'Completed', tone: 'success' };
  if (project.progress.revisionRequired) return { label: `${plural(project.progress.revisionRequired, 'revision')} required`, tone: 'error' };
  if (project.progress.uploaded) return { label: `${project.progress.uploaded} to review`, tone: 'info' };
  return null;
}
export function DueDate({ project }) {
  if (project.completedDate) return <span>{formatDate(project.completedDate)}</span>;
  if (!project.dueDate) return <span className="muted">No due date</span>;
  return <span className={isOverdue(project) ? 'is-late' : ''}>{formatDue(project.dueDate)}</span>;
}

function ProjectCard({ project, menu, isOverlay }) {
  const signal = projectSignal(project);
  return (
    <article className={`project-card ${isOverlay ? 'is-overlay' : ''}`}>
      <div className="project-card-top"><span>{project.code}</span>{menu}</div>
      <div>
        <h3><Link to={`/projects/${project.id}`} draggable={false}>{project.name}</Link></h3>
        <p className="project-card-client">{project.client.name}<br />{project.fiscalYear.label}</p>
      </div>
      {signal && <StatusBadge status={signal} />}
      <span className="progress"><span>{project.progress.reviewed} of {project.progress.total} reviewed</span><StageProgress stages={project.stages} /></span>
      <footer><DueDate project={project} /><AvatarStack users={project.team.map((member) => member.user)} /></footer>
    </article>
  );
}
