import { useState } from 'react';
import { Info, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { canEditClientInformation, canViewClient } from '@/domain/permissions';
import { missingClientInformation } from '@/domain/workflow';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { clientService, fiscalYearService } from '@/services';

const FIELDS = [
  { name: 'name', label: 'Client name', half: true },
  { name: 'businessNumber', label: 'Claimant or business number', half: true },
  { name: 'label', label: 'Tax year', placeholder: 'FY 2027' },
  { name: 'startDate', label: 'Tax year start date', type: 'date', half: true },
  { name: 'endDate', label: 'Tax year end date', type: 'date', half: true },
  { name: 'contactName', label: 'Contact person' },
  { name: 'contactEmail', label: 'Contact email', type: 'email', half: true },
  { name: 'contactPhone', label: 'Contact phone', type: 'tel', half: true },
  { heading: 'Claim preparer (optional)' },
  { name: 'claimPreparer', label: 'Claim preparer name', half: true, optional: true },
  { name: 'claimPreparerBusinessNumber', label: 'Claim preparer business number', half: true, optional: true },
  { name: 'billingArrangement', label: 'Billing arrangement', type: 'textarea', optional: true },
];
const LABELS = Object.fromEntries(FIELDS.map(({ name, label }) => [name, label]));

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
          {(list) => <Information client={clientData} year={list.find((item) => item.id === project.fiscalYearId)} canEdit={canEditClientInformation(access, project)} />}
        </QueryBoundary>
      )}
    </QueryBoundary>
  );
}

/** Opens for editing while details are missing. Otherwise it shows what is saved. */
function Information({ client, year, canEdit }) {
  const missing = missingClientInformation(client, year);
  const [isEditing, setIsEditing] = useState(canEdit && missing.length > 0);
  const saved = { ...client, label: year?.label, startDate: year?.startDate, endDate: year?.endDate };
  const stillNeeded = missing.length > 0 && (
    <p className="notice form-full"><Info size={16} aria-hidden /><span>Still needed: {missing.map((name) => LABELS[name].toLowerCase()).join(', ')}.</span></p>
  );

  if (isEditing) return <InformationForm client={client} year={year} saved={saved} onClose={() => setIsEditing(false)}>{stillNeeded}</InformationForm>;
  return (
    <div className="client-information form-grid">
      {stillNeeded}
      <dl className="facts">
        {FIELDS.filter(({ name }) => name).map(({ name, label, type }) => (
          <div key={name}>
            <dt>{label}</dt>
            <dd className={saved[name] ? undefined : 'is-missing'}>{saved[name] ? (type === 'date' ? formatDate(saved[name]) : saved[name]) : 'Not provided'}</dd>
          </div>
        ))}
      </dl>
      <footer>
        <p>{canEdit ? 'Kept on the client record.' : 'Kept on the client record. Only people who manage clients and fiscal years can edit it.'}</p>
        {canEdit && <Button icon={Pencil} onClick={() => setIsEditing(true)}>Edit information</Button>}
      </footer>
    </div>
  );
}

function InformationForm({ client, year, saved, onClose, children }) {
  const [edits, setEdits] = useState({}); // only what was typed, so saved values stay current
  const [error, setError] = useState(null);
  const { run, isPending } = useServiceAction(clientService.saveClientInformation, { toastErrors: false });
  const values = { ...saved, ...edits };
  const isChanged = Object.keys(edits).some((name) => edits[name] !== (saved[name] ?? ''));

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const result = await run(client, year, values);
    if (result.ok) return onClose();
    setError(result.error);
    return requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
  };

  return (
    <form className="client-information form-grid" onSubmit={submit} noValidate>
      {children}
      {error && !error.fields && <p className="form-error" role="alert">{error.message}</p>}
      {FIELDS.map(({ name, heading, half, ...field }) => (heading ? <h3 key={heading} className="form-heading">{heading}</h3> : (
        <div key={name} className={half ? 'form-half' : 'form-full'}>
          <Field {...field} name={name} value={values[name]} error={error?.fields?.[name]} disabled={isPending}
            onChange={(value) => {
              setEdits((current) => ({ ...current, [name]: value }));
              if (error?.fields?.[name]) setError({ ...error, fields: { ...error.fields, [name]: undefined } });
            }} />
        </div>
      )))}
      <footer>
        <p>Saving also updates the client and this tax year in their other projects.</p>
        <Button disabled={isPending} onClick={onClose}>Cancel</Button>
        <Button variant="primary" type="submit" disabled={!isChanged} isLoading={isPending}>{isPending ? 'Saving…' : 'Save information'}</Button>
      </footer>
    </form>
  );
}
