import { PERMISSION } from '@/config';
import { pick, requireAllowed, requireValid } from '@/data/checks';
import { readAction, writeAction } from '@/data/source';
import { invitePerson } from '@/data/supabase/auth';
import { rpc } from '@/data/supabase/client';
import { hasPermission } from '@/domain/permissions';
import { validateEmployee } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['name', 'email', 'phone', 'jobTitle', 'roleId', 'status'];

function withProjects({ db, views }, user) {
  const projectRef = ({ id, code, name, clientId }) => ({ id, code, name, client: views.clientRef(clientId) });
  return {
    ...user,
    managedProjects: db.list('projects', (project) => project.managerId === user.id).map(projectRef),
    assignments: db.list('employeeAssignments', (a) => a.userId === user.id).map((a) => ({ ...a, project: projectRef(db.get('projects', a.projectId)) })),
  };
}

export const employeeService = {
  getEmployees: readAction(['users', 'projects', 'employeeAssignments'], ({ access, db, views }, { roleId, status, query } = {}) => {
    requireAllowed(hasPermission(access, PERMISSION.EMPLOYEE_VIEW));
    const text = query?.trim().toLowerCase();
    return db.list('users', (user) => (!roleId || user.roleId === roleId) && (!status || user.status === status)
      && (!text || `${user.name} ${user.email} ${user.jobTitle}`.toLowerCase().includes(text)))
      .sort((a, b) => a.name.localeCompare(b.name)).map((user) => withProjects({ db, views }, user));
  }),

  createEmployee: writeAction(async (data) => {
    requireValid(validateEmployee(data));
    const user = await invitePerson(pick(data, FIELDS));
    return ok(user, `${user.name} added. An email invites them to choose a password.`);
  }),

  updateEmployee: writeAction(async (id, data) => {
    const user = await rpc('update_person', { p_id: id, p_data: pick(data, FIELDS) });
    return ok(user, `${user.name} saved.`);
  }),
};
