import { PERMISSION, PERMISSIONS, ROLES, isBlockedGrant, isLockedGrant } from '@/config';
import { db as demoDb } from '@/data/mock/database';
import { logActivity, requireAllowed } from '@/data/mock/mockAction';
import { readAction, writeAction } from '@/data/source';
import { rpc } from '@/data/supabase/client';
import { hasPermission } from '@/domain/permissions';
import { ok } from '@/lib/result';

const grantsByRole = (db) => Object.fromEntries(ROLES.map((role) => [
  role.id, db.list('rolePermissions', (grant) => grant.roleId === role.id).map((grant) => grant.permissionId),
]));

export const permissionService = {
  /** @returns {{roles: Role[], permissions: Permission[], grants: Record<roleId, permissionId[]>}} */
  getPermissionMatrix: readAction(['rolePermissions'], ({ access, db }) => {
    requireAllowed(hasPermission(access, PERMISSION.PERMISSION_MANAGE));
    return { roles: ROLES, permissions: PERMISSIONS, grants: grantsByRole(db) };
  }),

  updatePermissionMatrix: writeAction((access, grants) => {
    requireAllowed(hasPermission(access, PERMISSION.PERMISSION_MANAGE));
    for (const { id: roleId } of ROLES) {
      for (const { id: permissionId } of PERMISSIONS) {
        const wanted = isLockedGrant(roleId, permissionId) || (grants[roleId].includes(permissionId) && !isBlockedGrant(roleId, permissionId));
        const matches = (grant) => grant.roleId === roleId && grant.permissionId === permissionId;
        const exists = demoDb.list('rolePermissions', matches).length > 0;
        if (wanted && !exists) demoDb.insert('rolePermissions', 'rp', { roleId, permissionId });
        if (!wanted && exists) demoDb.remove('rolePermissions', matches);
      }
    }
    logActivity(access, 'permission.updated', { entityType: 'permission', entityId: 'matrix' }, 'changed role permissions');
    return ok({ roles: ROLES, permissions: PERMISSIONS, grants: grantsByRole(demoDb) }, 'Permissions saved.');
  }, async (grants) => {
    await rpc('update_role_permissions', { p_grants: grants });
    return ok({ roles: ROLES, permissions: PERMISSIONS, grants }, 'Permissions saved.');
  }),
};
