import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { PERMISSION, ROLE_BY_ID } from '@/config';
import { AccessModal, describeAccess } from '@/components/projects/AccessModal';
import { Button, IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { projectService } from '@/services';

/** One person's projects, with what they may do on each. */
export function PersonModal({ person, onClose }) {
  const { can } = useAuth();
  const [editing, setEditing] = useState(null);
  const canAssign = can(PERMISSION.PROJECT_ASSIGN) && person.status === 'active';
  const projects = useServiceQuery(['projects', {}], () => projectService.getProjects());
  const unassign = useServiceAction(projectService.unassignEmployee);
  const taken = new Set([...person.managedProjects.map((project) => project.id), ...person.assignments.map((assignment) => assignment.projectId)]);
  const projectOptions = (projects.data ?? []).filter((project) => !taken.has(project.id)).map((project) => ({ value: project.id, label: `${project.code} ${project.name}, ${project.fiscalYear.label}` }));

  return (
    <Modal size="large" title={person.name} description={`${person.jobTitle}, ${ROLE_BY_ID[person.roleId].label}, ${person.email}`} onClose={onClose}>
      <div className="modal-body stack">
        <section className="panel">
          <header className="panel-header"><h3>Assigned projects</h3>{canAssign && <Button size="small" icon={Plus} onClick={() => setEditing({ projectOptions })}>Assign to project</Button>}</header>
          {person.assignments.length ? (
            <ul className="row-list">
              {person.assignments.map((assignment) => (
                <li key={assignment.id}>
                  <span className="grow"><Link className="row-link" to={`/projects/${assignment.projectId}`}>{assignment.project.name}</Link><small>{assignment.project.code}, {assignment.project.client.name}</small><small>{describeAccess(assignment)}</small></span>
                  {canAssign && (
                    <span className="row-actions">
                      <IconButton icon={SlidersHorizontal} label={`Change access to ${assignment.project.name}`} onClick={() => setEditing({ assignment, project: assignment.project })} />
                      <IconButton icon={Trash2} label={`Remove from ${assignment.project.name}`} disabled={unassign.isPending} onClick={() => unassign.run(assignment.projectId, person.id)} />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : <EmptyState title="No assigned projects" />}
        </section>
        {person.managedProjects.length > 0 && (
          <section className="panel">
            <header className="panel-header"><h3>Manages</h3></header>
            <ul className="row-list">{person.managedProjects.map((project) => <li key={project.id}><span><Link className="row-link" to={`/projects/${project.id}`}>{project.name}</Link><small>{project.code}, {project.client.name}</small></span></li>)}</ul>
          </section>
        )}
      </div>
      {editing && <AccessModal user={person} {...editing} onClose={() => setEditing(null)} />}
    </Modal>
  );
}
