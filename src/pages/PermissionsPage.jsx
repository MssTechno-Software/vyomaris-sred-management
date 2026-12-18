import { RolePermissions } from '@/components/employees/RolePermissions';
import { PageHeader } from '@/components/ui/Display';

export function PermissionsPage() {
  return (
    <>
      <PageHeader title="Permissions" description="The most each role can do. On a project, managers and employees are limited further by the access set when they are assigned." />
      <RolePermissions />
    </>
  );
}
