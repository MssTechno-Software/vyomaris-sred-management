/** Wraps a mock operation so it behaves like a network call: delayed, and always an envelope. */
import { USER_STATUS, env } from '@/config';
import { ERROR_CODE, ServiceError, fail, ok } from '@/lib/result';
import { db } from './database';
import { mockSession } from './session';

/** Operations that work without a signed-in user. */
export const publicAction = (operation) => async (...args) => {
  if (env.demoMode) await new Promise((resolve) => { setTimeout(resolve, env.mockLatencyMs); });
  try {
    const result = await operation(...args);
    return result?.ok === true ? result : ok(result ?? null);
  } catch (error) {
    if (!(error instanceof ServiceError)) console.error(error);
    return fail(error);
  }
};

/** Operations that receive the caller's access as their first argument. */
export const mockAction = (operation) => publicAction((...args) => operation(requireAccess(), ...args));

/** @returns {import('@/models').Access|null} */
export function loadAccess(userId) {
  const user = userId && db.get('users', userId);
  if (!user || user.status !== USER_STATUS.ACTIVE) return null;
  const projects = db.list('projects');
  const managed = projects.filter((project) => project.managerId === user.id).map((project) => ({
    projectId: project.id, clientId: project.clientId, isManager: true, stagePermissions: {}, projectPermissions: [], canViewConfidential: false,
  }));
  const assigned = db.list('employeeAssignments', (a) => a.userId === user.id && !managed.some((m) => m.projectId === a.projectId))
    .map(({ projectId, stagePermissions, projectPermissions, canViewConfidential }) => ({
      projectId, clientId: projects.find((project) => project.id === projectId)?.clientId, isManager: false,
      stagePermissions, projectPermissions, canViewConfidential,
    }));
  return {
    user,
    permissions: db.list('rolePermissions', (grant) => grant.roleId === user.roleId).map((grant) => grant.permissionId),
    assignments: [...managed, ...assigned],
  };
}

function requireAccess() {
  const access = loadAccess(mockSession.userId);
  if (!access) throw new ServiceError(ERROR_CODE.UNAUTHENTICATED, 'Your session has ended. Sign in again.');
  return access;
}

/* Checks shared by both data sources. */
export function requireAllowed(allowed, message = 'You do not have permission to do this.') {
  if (!allowed) throw new ServiceError(ERROR_CODE.FORBIDDEN, message);
}
export function requireValid(fields) {
  if (Object.keys(fields).length) throw new ServiceError(ERROR_CODE.VALIDATION, 'Check the highlighted fields.', fields);
}
export function requireNoConflict(hasConflict, message) {
  if (hasConflict) throw new ServiceError(ERROR_CODE.CONFLICT, message);
}
export function requireFound(table, id, noun) {
  const item = db.get(table, id);
  if (!item) throw new ServiceError(ERROR_CODE.NOT_FOUND, `This ${noun} no longer exists.`);
  return item;
}
/** @param target {entityType, entityId, clientId?, projectId?, requirementId?} */
export function logActivity(access, action, target, summary) {
  db.insert('activityLogs', 'act', { actorId: access.user.id, action, clientId: null, projectId: null, requirementId: null, ...target, summary });
}
/** Keep only known fields, as a backend would. */
export const pick = (data, keys) => Object.fromEntries(keys.filter((key) => key in data).map((key) => [key, data[key]]));
