import { Fragment, useState } from 'react';
import { isBlockedGrant, isLockedGrant } from '@/config';
import { Button } from '@/components/ui/Button';
import { QueryBoundary } from '@/components/ui/States';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { plural } from '@/lib/format';
import { permissionService } from '@/services';

export function RolePermissions() {
  const matrix = useServiceQuery(['permissionMatrix'], permissionService.getPermissionMatrix);
  return <QueryBoundary query={matrix} rows={10}>{(data) => <Matrix key={JSON.stringify(data.grants)} {...data} />}</QueryBoundary>;
}

function Matrix({ roles, permissions, grants }) {
  const [draft, setDraft] = useState(grants);
  const { run, isPending } = useServiceAction(permissionService.updatePermissionMatrix);
  const groups = [...new Set(permissions.map((permission) => permission.group))];
  const changeCount = roles.reduce((count, { id }) => count + permissions.filter((p) => draft[id].includes(p.id) !== grants[id].includes(p.id)).length, 0);
  const toggle = (roleId, permissionId) => setDraft((current) => ({
    ...current, [roleId]: current[roleId].includes(permissionId) ? current[roleId].filter((id) => id !== permissionId) : [...current[roleId], permissionId],
  }));

  return (
    <>
      <div className="table-wrap panel">
        <table className="matrix">
          <thead><tr><th>Permission</th>{roles.map((role) => <th key={role.id} scope="col">{role.label}</th>)}</tr></thead>
          <tbody>
            {groups.map((group) => (
              <Fragment key={group}>
                <tr className="matrix-group"><th colSpan={roles.length + 1} scope="colgroup">{group}</th></tr>
                {permissions.filter((permission) => permission.group === group).map((permission) => (
                  <tr key={permission.id}>
                    <th scope="row">{permission.label}</th>
                    {roles.map((role) => {
                      const isLocked = isLockedGrant(role.id, permission.id);
                      const isBlocked = isBlockedGrant(role.id, permission.id);
                      const isChecked = draft[role.id].includes(permission.id);
                      const isChanged = isChecked !== grants[role.id].includes(permission.id);
                      return (
                        <td key={role.id} className={isChanged ? 'is-changed' : ''}>
                          <label title={isLocked ? 'Always on, so an administrator can never be locked out' : isBlocked ? 'Never available to this role' : undefined}>
                            <input type="checkbox" checked={isChecked} disabled={isLocked || isBlocked || isPending} aria-label={`${role.label}: ${permission.label}`} onChange={() => toggle(role.id, permission.id)} />
                          </label>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {changeCount > 0 && (
        <div className="save-bar" role="region" aria-label="Unsaved changes">
          <span>{plural(changeCount, 'unsaved change')}</span>
          <Button onClick={() => setDraft(grants)}>Discard</Button>
          <Button variant="primary" isLoading={isPending} onClick={() => run(draft)}>Save permissions</Button>
        </div>
      )}
    </>
  );
}
