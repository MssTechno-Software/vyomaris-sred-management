import { PERMISSION, PERMISSIONS, ROLES, isLockedGrant } from '@/config';
import { db } from '@/data/mock/database';
import { logActivity, mockAction, requireAllowed } from '@/data/mock/mockAction';
import { hasPermission } from '@/domain/permissions';
import { ok } from '@/lib/result';

const grantsByRole = () => Object.fromEntries(ROLES.map((role) => [
  role.id, db.list('rolePermissions', (grant) => grant.roleId === role.id).map((grant) => grant.permissionId),
]));

export const permissionService = {
  /** @returns {{roles: Role[], permissions: Permission[], grants: Record<roleId, permissionId[]>}} */
  getPermissionMatrix: mockAction((access) => {
    requireAllowed(hasPermission(access, PERMISSION.PERMISSION_MANAGE));
    return { roles: ROLES, permissions: PERMISSIONS, grants: grantsByRole() };
  }),

  updatePermissionMatrix: mockAction((access, grants) => {
    requireAllowed(hasPermission(access, PERMISSION.PERMISSION_MANAGE));
    for (const { id: roleId } of ROLES) {
      for (const { id: permissionId } of PERMISSIONS) {
        const wanted = grants[roleId].includes(permissionId) || isLockedGrant(roleId, permissionId);
        const matches = (grant) => grant.roleId === roleId && grant.permissionId === permissionId;
        const exists = db.list('rolePermissions', matches).length > 0;
        if (wanted && !exists) db.insert('rolePermissions', 'rp', { roleId, permissionId });
        if (!wanted && exists) db.remove('rolePermissions', matches);
      }
    }
    logActivity(access, 'permission.updated', { entityType: 'permission', entityId: 'matrix' }, 'changed role permissions');
    return ok({ roles: ROLES, permissions: PERMISSIONS, grants: grantsByRole() }, 'Permissions saved.');
  }),
};
