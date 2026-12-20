import { PERMISSION, PERMISSIONS, ROLES } from '@/config';
import { requireAllowed } from '@/data/checks';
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

  updatePermissionMatrix: writeAction(async (grants) => {
    await rpc('update_role_permissions', { p_grants: grants });
    return ok({ roles: ROLES, permissions: PERMISSIONS, grants }, 'Permissions saved.');
  }),
};
