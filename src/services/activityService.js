import { PERMISSION } from '@/config';
import { requireAllowed } from '@/data/mock/mockAction';
import { readAction } from '@/data/source';
import { canViewClient, canViewProject, canViewRequirement, hasPermission } from '@/domain/permissions';

/** An entry is visible only when the thing it describes is. */
function canViewEntry({ access, views }, entry) {
  if (entry.requirementId) {
    const { project, requirement } = views.entityScope('requirement', entry.requirementId);
    if (requirement) return canViewRequirement(access, project, requirement);
  }
  if (entry.projectId) return canViewProject(access, { id: entry.projectId });
  if (entry.clientId) return canViewClient(access, { id: entry.clientId });
  return hasPermission(access, PERMISSION.EMPLOYEE_VIEW);
}

export const activityService = {
  /** Everything the person may see, or one client, project or person. */
  getActivity: readAction(['activityLogs', 'projects', 'clients', 'documentationStages', 'checklistRequirements'], (context, { clientId, projectId, actorId, limit = 100 } = {}) => {
    const { access, db, views, requireFound } = context;
    requireAllowed(hasPermission(access, PERMISSION.ACTIVITY_VIEW));
    if (projectId) requireAllowed(canViewProject(access, requireFound('projects', projectId, 'project')));
    if (clientId) requireAllowed(canViewClient(access, requireFound('clients', clientId, 'client')));
    return db.list('activityLogs', (entry) => (!clientId || entry.clientId === clientId)
      && (!projectId || entry.projectId === projectId) && (!actorId || entry.actorId === actorId) && canViewEntry(context, entry))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit)
      .map((entry) => ({ ...entry, actor: views.userRef(entry.actorId) }));
  }, ({ projectId } = {}) => projectId),
};
