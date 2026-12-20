import { Link } from 'react-router-dom';
import { CircleCheck, MessageSquareWarning } from 'lucide-react';
import { REQUIREMENT_STATUS, STAGE_BY_KEY } from '@/config';
import { StageLegend } from '@/components/projects/StageProgress';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/States';
import { plural } from '@/lib/format';
import { Figures, ProjectList } from './DashboardParts';

const MAX_PER_GROUP = 6;

/** Put each task in the first group that fits, so nothing is listed twice. */
function groupTasks(tasks) {
  const isRevision = (task) => task.status === REQUIREMENT_STATUS.REVISION_REQUIRED;
  const pending = tasks.filter((task) => !isRevision(task));
  return [
    { title: 'Revise and upload again', tasks: tasks.filter(isRevision), action: 'Revise' },
    { title: 'Needed for the current Kanban stage', tasks: pending.filter((task) => task.isCurrentStage), action: 'Upload' },
    { title: 'Other stages', tasks: pending.filter((task) => !task.isCurrentStage), action: 'Upload' },
  ].filter((group) => group.tasks.length);
}

/** Employee: what to collect next, most urgent first. */
export function EmployeeDashboard({ data: { counts, projects, tasks } }) {
  const revisionCount = tasks.filter((task) => task.status === REQUIREMENT_STATUS.REVISION_REQUIRED).length;
  return (
    <>
      <Figures figures={[
        { label: 'Assigned projects', value: counts.activeProjects, to: '/projects' },
        { label: 'Pending uploads', value: tasks.length - revisionCount },
        { label: 'Revisions required', value: revisionCount, to: '/documents?status=revisionRequired', tone: 'error' },
        { label: 'Past their due date', value: counts.overdue, to: '/projects?view=list&due=late', tone: 'error' },
      ]} />
      <div className="columns">
        <section className="panel">
          <header className="panel-header"><h2>Your checklist</h2><p>{plural(tasks.length, 'item')} left</p></header>
          {tasks.length ? groupTasks(tasks).map((group) => (
            <div key={group.title} className="task-group">
              <h3>{group.title}<span>{group.tasks.length}</span></h3>
              <ul className="row-list">
                {group.tasks.slice(0, MAX_PER_GROUP).map((task) => {
                  const path = task.isQuestionnaireForm ? `/projects/${task.project.id}/questionnaire` : `/projects/${task.project.id}?stage=${task.stageKey}`;
                  const action = task.isQuestionnaireForm ? 'Answer' : group.action;
                  return (
                    <li key={task.id}>
                      <span className="grow">
                        <Link className="row-link" to={path}>{task.title}</Link>
                        <small>{task.project.code} {task.project.name}<br />{STAGE_BY_KEY[task.stageKey].label}, item {task.itemNumber}</small>
                        {task.reviewComment && <span className="review-comment"><MessageSquareWarning size={14} aria-hidden />{task.reviewComment}</span>}
                      </span>
                      <Button size="small" to={path} aria-label={`${action} ${task.title}`}>{action}</Button>
                    </li>
                  );
                })}
              </ul>
              {group.tasks.length > MAX_PER_GROUP && <p className="more">{group.tasks.length - MAX_PER_GROUP} more on your project pages</p>}
            </div>
          )) : <EmptyState icon={CircleCheck} title="Everything is in" message="Nothing left to collect on your projects." />}
        </section>
        <div className="stack">
          <ProjectList title="Your projects" projects={projects} empty={<EmptyState title="No projects yet" message="An administrator assigns you to projects." />} />
          <StageLegend />
        </div>
      </div>
    </>
  );
}
