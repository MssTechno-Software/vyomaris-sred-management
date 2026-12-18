import { useState } from 'react';
import { PERMISSION, ROLE } from '@/config';
import { FiscalYearModal } from '@/components/clients/FiscalYearModal';
import { FormModal } from '@/components/ui/FormModal';
import { useAuth } from '@/context/AuthContext';
import { canAssignProject } from '@/domain/permissions';
import { useServiceQuery } from '@/hooks/useService';
import { today } from '@/lib/dates';
import { toOptions } from '@/lib/format';
import { clientService, employeeService, fiscalYearService, projectIdeaService, projectService } from '@/services';

/** Creates a project (with `client` fixed, or chosen in the form), edits one (`project`), or turns an idea into one (`idea`). */
export function ProjectFormModal({ project, idea, client, onSuccess, onClose }) {
  const { access, user, can } = useAuth();
  const [yearRequest, setYearRequest] = useState(null); // {clientId, select} while a fiscal year is being added
  const clientId = project?.clientId ?? client?.id;
  const years = useServiceQuery(['fiscalYears', { clientId }], () => fiscalYearService.getFiscalYears({ clientId }));
  const clients = useServiceQuery(['clients', {}], () => clientService.getClients(), { enabled: !clientId });
  const siblings = useServiceQuery(['projects', { clientId }], () => projectService.getProjects({ clientId }));
  const nextCode = useServiceQuery(['nextProjectCode'], projectService.getNextProjectCode, { enabled: !project, staleTime: 0 });
  const employees = useServiceQuery(['employees', {}], () => employeeService.getEmployees(), { enabled: can(PERMISSION.EMPLOYEE_VIEW) });

  const withCurrent = (list, current) => (!current || list.some((item) => item.id === current.id) ? list : [current, ...list]);
  const managers = withCurrent((employees.data ?? []).filter((person) => person.status === 'active' && person.roleId !== ROLE.EMPLOYEE), project?.manager ?? user);
  const yearOptions = (values) => toOptions(withCurrent((years.data ?? []).filter((year) => year.clientId === values.clientId), project?.fiscalYear));
  const yearPlaceholder = (values) => (!values.clientId ? 'Choose a client first' : years.data && !yearOptions(values).length ? 'No fiscal years yet' : 'Choose a fiscal year');
  const addYear = (values, select) => (values.clientId && can(PERMISSION.FISCAL_YEAR_MANAGE)
    ? { label: 'Add a fiscal year', onClick: () => setYearRequest({ clientId: values.clientId, select }) } : undefined);
  const clientName = (id) => (project?.client ?? client ?? clients.data?.find((item) => item.id === id))?.name;
  const otherProjects = (values) => (siblings.data ?? []).filter((item) => item.clientId === values.clientId && item.id !== project?.id).map((item) => ({ value: item.id, label: `${item.code} ${item.name}, ${item.fiscalYear.label}` }));

  const initialValues = project ?? {
    clientId: clientId ?? '', code: '', fiscalYearId: '', managerId: user.id, name: idea?.title ?? '', startDate: today(), dueDate: '',
    description: idea?.description ?? '', uncertainties: idea?.uncertainties ?? '',
  };
  const action = project ? (values) => projectService.updateProject(project.id, values)
    : idea ? (values) => projectIdeaService.convertIdeaToProject(idea.id, values) : projectService.createProject;
  const area = (name, label) => ({ name, label, type: 'textarea', optional: true });

  return (
    <>
      <FormModal size="large" title={project ? 'Edit project' : idea ? 'Convert to project' : 'New project'} submitLabel={project ? 'Save project' : 'Create project'}
        description={project ? project.client.name : `${client ? `${client.name}. ` : ''}It starts in Client Onboarding with the standard checklist.`}
        initialValues={initialValues} action={action} onSuccess={onSuccess} onClose={onClose}
        fields={[
          { name: 'name', label: 'Project name' },
          !clientId && { name: 'clientId', label: 'Client', type: 'select', placeholder: 'Choose a client', options: toOptions(clients.data ?? [], 'name'), resets: ['fiscalYearId', 'continuesProjectId'] },
          { name: 'code', label: 'Project ID', half: true, placeholder: nextCode.data, disabled: Boolean(project) && !can(PERMISSION.PROJECT_EDIT_ID), hint: project ? 'Links to the project keep working if this changes.' : 'Leave empty to use the next number.' },
          { name: 'fiscalYearId', label: 'Fiscal year', type: 'select', half: true, placeholder: yearPlaceholder, options: yearOptions, action: addYear },
          { name: 'managerId', label: 'Manager', type: 'select', half: true, options: toOptions(managers, 'name'), disabled: Boolean(project) && !canAssignProject(access, project) },
          { name: 'continuesProjectId', label: 'Continues an earlier project', type: 'select', half: true, placeholder: 'No', options: otherProjects },
          { name: 'startDate', label: 'Start date', type: 'date', half: true },
          { name: 'dueDate', label: 'Expected completion date', type: 'date', half: true, optional: true },
          project && { name: 'completedDate', label: 'Completed on', type: 'date', half: true, optional: true, hint: 'Set this when the project is finished.' },
          { heading: 'About the work' },
          area('description', 'Description'), area('objectives', 'Objectives'),
          area('uncertainties', 'Scientific or technological uncertainties'),
          area('technologyStack', 'Existing system and technology stack'), area('proposedSolution', 'Proposed solution'),
          { heading: 'Codes' },
          { name: 'identificationCode', label: 'Project identification code', half: true, optional: true },
          { name: 'scienceCode', label: 'Field of science or technology code', half: true, optional: true },
        ]} />
      {yearRequest && (
        <FiscalYearModal clientId={yearRequest.clientId} clientName={clientName(yearRequest.clientId)} onClose={() => setYearRequest(null)} onSuccess={(year) => yearRequest.select(year.id)} />
      )}
    </>
  );
}
