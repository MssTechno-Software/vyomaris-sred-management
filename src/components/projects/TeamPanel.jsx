import { useState } from 'react';
import { SlidersHorizontal, UserMinus, UserPlus } from 'lucide-react';
import { PERMISSION, ROLE } from '@/config';
import { Button, IconButton } from '@/components/ui/Button';
import { Person } from '@/components/ui/Display';
import { EmptyState } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { canAssignProject } from '@/domain/permissions';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { toOptions } from '@/lib/format';
import { employeeService, projectService } from '@/services';
import { AccessModal, describeAccess } from './AccessModal';

export function TeamPanel({ project }) {
  const { access, can } = useAuth();
  const [editing, setEditing] = useState(null);
  const canAssign = canAssignProject(access, project) && can(PERMISSION.EMPLOYEE_VIEW);
  const unassign = useServiceAction(projectService.unassignEmployee);
  const employees = useServiceQuery(['employees', {}], () => employeeService.getEmployees(), { enabled: canAssign });
  const onProject = new Set([project.managerId, ...project.team.map((member) => member.userId)]);
  const available = (employees.data ?? []).filter((person) => person.status === 'active' && person.roleId !== ROLE.ADMIN && !onProject.has(person.id));

  return (
    <section className="panel">
      <header className="panel-header"><h2>People on this project</h2>{canAssign && <Button size="small" icon={UserPlus} onClick={() => setEditing({ userOptions: toOptions(available, 'name') })}>Assign employee</Button>}</header>
      <ul className="row-list">
        <li><Person user={project.manager} detail={project.manager?.jobTitle} /><span className="muted">Manager</span></li>
        {project.team.map((assignment) => (
          <li key={assignment.id}>
            <Person user={assignment.user} detail={assignment.user?.jobTitle} />
            {canAssign && (
              <span className="row-actions">
                <span className="muted">{describeAccess(assignment)}</span>
                <IconButton icon={SlidersHorizontal} label={`Change access for ${assignment.user?.name}`} onClick={() => setEditing({ assignment, user: assignment.user })} />
                <IconButton icon={UserMinus} label={`Remove ${assignment.user?.name}`} disabled={unassign.isPending} onClick={() => unassign.run(project.id, assignment.userId)} />
              </span>
            )}
          </li>
        ))}
      </ul>
      {!project.team.length && <EmptyState title="Nobody is assigned yet" message="Assigned employees see this project on their dashboard." />}
      {editing && <AccessModal project={project} {...editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
