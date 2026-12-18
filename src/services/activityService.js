import { PERMISSION } from '@/config';
import { db } from '@/data/mock/database';
import { mockAction, requireAllowed, requireFound } from '@/data/mock/mockAction';
import { entityScope, userRef } from '@/data/mock/views';
import { canViewClient, canViewProject, canViewRequirement, hasPermission } from '@/domain/permissions';

/** An entry is visible only when the thing it describes is. */
function canViewEntry(access, entry) {
  if (entry.requirementId) {
    const { project, requirement } = entityScope('requirement', entry.requirementId);
    if (requirement) return canViewRequirement(access, project, requirement);
  }
  if (entry.projectId) return canViewProject(access, { id: entry.projectId });
  if (entry.clientId) return canViewClient(access, { id: entry.clientId });
  return hasPermission(access, PERMISSION.EMPLOYEE_VIEW);
}

export const activityService = {
  /** Everything the person may see, or one client, project or person. */
  getActivity: mockAction((access, { clientId, projectId, actorId, limit = 100 } = {}) => {
    requireAllowed(hasPermission(access, PERMISSION.ACTIVITY_VIEW));
    if (projectId) requireAllowed(canViewProject(access, requireFound('projects', projectId, 'project')));
    if (clientId) requireAllowed(canViewClient(access, requireFound('clients', clientId, 'client')));
    return db.list('activityLogs', (entry) => (!clientId || entry.clientId === clientId)
      && (!projectId || entry.projectId === projectId) && (!actorId || entry.actorId === actorId) && canViewEntry(access, entry))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
      .map((entry) => ({ ...entry, actor: userRef(entry.actorId) }));
  }),
};
