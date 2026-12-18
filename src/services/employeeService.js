import { PERMISSION, ROLE, USER_STATUS } from '@/config';
import { DEFAULT_DEMO_PASSWORD } from '@/data/mock/credentials';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, pick, requireAllowed, requireFound, requireNoConflict, requireValid } from '@/data/mock/mockAction';
import { clientRef } from '@/data/mock/views';
import { hasPermission } from '@/domain/permissions';
import { validateEmployee } from '@/domain/validation';
import { ok } from '@/lib/result';

const FIELDS = ['name', 'email', 'phone', 'jobTitle', 'roleId', 'status'];
const isActiveAdmin = (user) => user.roleId === ROLE.ADMIN && user.status === USER_STATUS.ACTIVE;

const projectRef = ({ id, code, name, clientId }) => ({ id, code, name, client: clientRef(clientId) });
function withProjects(user) {
  return {
    ...user,
    managedProjects: db.list('projects', (project) => project.managerId === user.id).map(projectRef),
    assignments: db.list('employeeAssignments', (a) => a.userId === user.id).map((a) => ({ ...a, project: projectRef(db.get('projects', a.projectId)) })),
  };
}
function requireUniqueEmail(email, exceptId) {
  const taken = db.list('users', (u) => u.id !== exceptId && u.email.toLowerCase() === email.trim().toLowerCase()).length;
  if (taken) requireValid({ email: 'Someone already uses this email.' });
}

export const employeeService = {
  getEmployees: mockAction((access, { roleId, status, query } = {}) => {
    requireAllowed(hasPermission(access, PERMISSION.EMPLOYEE_VIEW));
    const text = query?.trim().toLowerCase();
    return db.list('users', (user) => (!roleId || user.roleId === roleId) && (!status || user.status === status)
      && (!text || `${user.name} ${user.email} ${user.jobTitle}`.toLowerCase().includes(text)))
      .sort((a, b) => a.name.localeCompare(b.name)).map(withProjects);
  }),

  createEmployee: mockAction((access, data) => {
    requireAllowed(hasPermission(access, PERMISSION.EMPLOYEE_MANAGE));
    requireValid(validateEmployee(data));
    requireUniqueEmail(data.email);
    const user = db.insert('users', 'usr', { phone: '', status: USER_STATUS.ACTIVE, ...pick(data, FIELDS), email: data.email.trim() });
    logActivity(access, 'employee.created', { entityType: 'user', entityId: user.id }, `added ${user.name} to the team`);
    return ok(withProjects(user), `${user.name} added. In this demo they sign in with ${DEFAULT_DEMO_PASSWORD}.`);
  }),

  updateEmployee: mockAction((access, id, data) => {
    requireAllowed(hasPermission(access, PERMISSION.EMPLOYEE_MANAGE));
    const current = requireFound('users', id, 'person');
    const next = { ...current, ...pick(data, FIELDS) };
    requireValid(validateEmployee(next));
    requireUniqueEmail(next.email, id);
    const isLastAdmin = isActiveAdmin(current) && !db.list('users', (u) => u.id !== id && isActiveAdmin(u)).length;
    requireNoConflict(isLastAdmin && !isActiveAdmin(next), 'This is the only active administrator. Give someone else that role first.');
    const user = db.update('users', id, pick(data, FIELDS));
    logActivity(access, 'employee.updated', { entityType: 'user', entityId: id }, `updated ${user.name}’s details`);
    return ok(withProjects(user), `${user.name} saved.`);
  }),
};
