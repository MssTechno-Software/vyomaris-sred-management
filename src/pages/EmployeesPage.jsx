import { useState } from 'react';
import { FolderKanban, Pencil, UserCheck, UserPlus, UserX, Users } from 'lucide-react';
import { PERMISSION, ROLE, ROLES, ROLE_BY_ID, USER_STATUS, USER_STATUSES, USER_STATUS_BY_ID, env } from '@/config';
import { PersonModal } from '@/components/employees/PersonModal';
import { Button } from '@/components/ui/Button';
import { PageHeader, Person, StatusBadge } from '@/components/ui/Display';
import { FilterInput, FilterSelect } from '@/components/ui/Field';
import { FormModal } from '@/components/ui/FormModal';
import { Menu } from '@/components/ui/Menu';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useFilters } from '@/hooks/useFilters';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { plural, toOptions } from '@/lib/format';
import { employeeService } from '@/services';

export function EmployeesPage() {
  const { can } = useAuth();
  const { filters, setFilter } = useFilters();
  const [editing, setEditing] = useState(null);
  const canManage = can(PERMISSION.EMPLOYEE_MANAGE);
  return (
    <>
      <PageHeader title="Employees" description="People in the firm, their projects and what they may do."
        actions={canManage && <Button variant="primary" icon={UserPlus} onClick={() => setEditing({ roleId: ROLE.EMPLOYEE, status: USER_STATUS.ACTIVE })}>Add employee</Button>} />
      <People filters={filters} setFilter={setFilter} canManage={canManage} onEdit={setEditing} />
      {editing && (
        <FormModal title={editing.id ? 'Edit employee' : 'Add employee'} submitLabel={editing.id ? 'Save employee' : 'Add employee'} initialValues={editing} onClose={() => setEditing(null)}
          action={editing.id ? (values) => employeeService.updateEmployee(editing.id, values) : employeeService.createEmployee}
          fields={[
            { name: 'name', label: 'Full name' },
            { name: 'email', label: 'Email', type: 'email', half: true, disabled: Boolean(editing.id) && !env.demoMode, hint: env.demoMode ? undefined : editing.id ? 'The sign-in email cannot be changed here.' : 'They get an email to choose a password.' },
            { name: 'phone', label: 'Phone', type: 'tel', half: true, optional: true },
            { name: 'jobTitle', label: 'Role or designation' },
            { name: 'roleId', label: 'Access role', type: 'select', half: true, options: toOptions(ROLES) },
            { name: 'status', label: 'Status', type: 'select', half: true, options: toOptions(USER_STATUSES), hint: 'Inactive people cannot sign in.' },
          ]} />
      )}
    </>
  );
}

function People({ filters, setFilter, canManage, onEdit }) {
  const [openId, setOpenId] = useState(null);
  const employees = useServiceQuery(['employees', filters], () => employeeService.getEmployees(filters), { placeholderData: (previous) => previous });
  const update = useServiceAction(employeeService.updateEmployee);
  const open = employees.data?.find((person) => person.id === openId);
  return (
    <>
      <div className="filters">
        <FilterInput label="Search employees" placeholder="Search name or designation" value={filters.query} onChange={(value) => setFilter('query', value)} />
        <FilterSelect label="Access role" allLabel="All roles" value={filters.roleId} onChange={(value) => setFilter('roleId', value)} options={toOptions(ROLES)} />
        <FilterSelect label="Status" allLabel="All statuses" value={filters.status} onChange={(value) => setFilter('status', value)} options={toOptions(USER_STATUSES)} />
      </div>
      <QueryBoundary query={employees} rows={6} empty={<EmptyState icon={Users} title="Nobody matches" message="Try fewer filters." />}>
        {(list) => (
          <div className="table-wrap panel">
            <table className="stacks">
              <thead><tr><th>Name</th><th>Email</th><th>Access role</th><th>Projects</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.map((person) => {
                  const count = person.assignments.length + person.managedProjects.length;
                  const isActive = person.status === USER_STATUS.ACTIVE;
                  return (
                    <tr key={person.id}>
                      <td><button type="button" className="text-button" onClick={() => setOpenId(person.id)}><Person user={person} detail={person.jobTitle} /></button></td>
                      <td data-label="Email">{person.email}</td>
                      <td data-label="Access role">{ROLE_BY_ID[person.roleId].label}</td>
                      <td data-label="Projects">{count ? plural(count, 'project') : <span className="muted">None</span>}</td>
                      <td data-label="Status"><span><StatusBadge status={USER_STATUS_BY_ID[person.status]} /></span></td>
                      <td>
                        <Menu label={`Actions for ${person.name}`} items={[
                          { label: 'Projects and access', icon: FolderKanban, onSelect: () => setOpenId(person.id) },
                          canManage && { label: 'Edit', icon: Pencil, onSelect: () => onEdit(person) },
                          canManage && { label: isActive ? 'Deactivate' : 'Activate', icon: isActive ? UserX : UserCheck, onSelect: () => update.run(person.id, { status: isActive ? USER_STATUS.INACTIVE : USER_STATUS.ACTIVE }) },
                        ]} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </QueryBoundary>
      {open && <PersonModal person={open} onClose={() => setOpenId(null)} />}
    </>
  );
}
