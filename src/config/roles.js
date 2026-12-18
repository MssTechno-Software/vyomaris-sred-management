export const ROLE = Object.freeze({ ADMIN: 'admin', MANAGER: 'manager', EMPLOYEE: 'employee' });

/** @type {import('@/models').Role[]} */
export const ROLES = [
  { id: ROLE.ADMIN, label: 'Administrator', description: 'Clients, projects and people' },
  { id: ROLE.MANAGER, label: 'Manager', description: 'Reviews and managed projects' },
  { id: ROLE.EMPLOYEE, label: 'Employee', description: 'Assigned projects only' },
];
export const ROLE_BY_ID = Object.fromEntries(ROLES.map((role) => [role.id, role]));
