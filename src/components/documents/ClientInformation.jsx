import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { canEditClientInformation, canViewClient } from '@/domain/permissions';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { clientService, fiscalYearService } from '@/services';

const FIELDS = [
  { name: 'name', label: 'Client name' },
  { name: 'businessNumber', label: 'Business number', half: true },
  { name: 'label', label: 'Tax year', half: true, placeholder: 'FY 2027' },
  { name: 'startDate', label: 'Tax year start date', type: 'date', half: true },
  { name: 'endDate', label: 'Tax year end date', type: 'date', half: true },
  { name: 'contactName', label: 'Contact person' },
  { name: 'contactEmail', label: 'Contact email', type: 'email', half: true, hint: 'An email or a phone number is enough.' },
  { name: 'contactPhone', label: 'Contact phone', type: 'tel', half: true },
  { name: 'claimPreparer', label: 'Claim preparer information', optional: true, hint: 'Name, firm and contact details, if someone outside the firm prepares the claim.' },
];

/** Item 1 as boxes. They show the client and the project's fiscal year, and save back to both. */
export function ClientInformation({ project }) {
  const { access } = useAuth();
  const canView = canViewClient(access, { id: project.clientId });
  const client = useServiceQuery(['client', project.clientId], () => clientService.getClientById(project.clientId), { enabled: canView });
  const years = useServiceQuery(['fiscalYears', { clientId: project.clientId }], () => fiscalYearService.getFiscalYears({ clientId: project.clientId }), { enabled: canView });

  if (!canView) return <p className="notice">These details are kept on the client record, which you do not have access to. Ask an administrator to fill them in.</p>;
  return (
    <QueryBoundary query={client} rows={4}>
      {(clientData) => (
        <QueryBoundary query={years} rows={4}>
          {(list) => <InformationForm client={clientData} year={list.find((item) => item.id === project.fiscalYearId)} canEdit={canEditClientInformation(access, project)} />}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

function InformationForm({ client, year, canEdit }) {
  const [edits, setEdits] = useState({}); // only what was typed, so saved values stay current
  const [error, setError] = useState(null);
  const { run, isPending } = useServiceAction(clientService.saveClientInformation, { toastErrors: false });
  const saved = { ...client, label: year?.label, startDate: year?.startDate, endDate: year?.endDate };
  const values = { ...saved, ...edits };
  const isChanged = Object.keys(edits).some((name) => edits[name] !== (saved[name] ?? ''));

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await run(client, year, values);
    setError(result.ok ? null : result.error);
    if (result.ok) setEdits({});
    else requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
  };

  return (
    <form className="client-information form-grid" onSubmit={submit} noValidate>
      {error && !error.fields && <p className="form-error" role="alert">{error.message}</p>}
      {FIELDS.map(({ name, half, ...field }) => (
        <div key={name} className={half ? 'form-half' : 'form-full'}>
          <Field {...field} name={name} value={values[name]} error={error?.fields?.[name]} disabled={!canEdit || isPending}
            onChange={(value) => {
              setEdits((current) => ({ ...current, [name]: value }));
              if (error?.fields?.[name]) setError({ ...error, fields: { ...error.fields, [name]: undefined } });
            }} />
        </div>
      ))}
      <footer>
        <p>{canEdit ? 'Filled in from the client record. Saving also updates the client and this tax year in their other projects.' : 'Filled in from the client record. Only people who manage clients and fiscal years can edit it.'}</p>
        {canEdit && isChanged && <Button disabled={isPending} onClick={() => { setEdits({}); setError(null); }}>Discard changes</Button>}
        {canEdit && <Button variant="primary" type="submit" disabled={!isChanged} isLoading={isPending}>{isPending ? 'Saving…' : 'Save information'}</Button>}
      </footer>
    </form>
  );
}
