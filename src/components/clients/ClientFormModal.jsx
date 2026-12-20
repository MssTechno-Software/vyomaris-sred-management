import { CLIENT_STATUS, CLIENT_STATUSES, PERMISSION } from '@/config';
import { FormModal } from '@/components/ui/FormModal';
import { useAuth } from '@/context/AuthContext';
import { toOptions } from '@/lib/format';
import { clientService } from '@/services';

/** What is entered here fills Item 1, Client information, of the client's projects. A new client can start with its tax year. */
export function ClientFormModal({ client, onSuccess, onClose }) {
  const { can } = useAuth();
  const hasYear = !client && can(PERMISSION.FISCAL_YEAR_MANAGE);
  return (
    <FormModal size="large" title={client ? 'Edit client' : 'New client'} submitLabel={client ? 'Save client' : 'Add client'}
      description={client ? undefined : 'These details fill in Item 1 of the client’s projects. Anything left empty can be added there later.'} onSuccess={onSuccess} onClose={onClose}
      initialValues={client ?? { status: CLIENT_STATUS.POTENTIAL }}
      action={client ? (values) => clientService.saveClientInformation(client, null, values) : clientService.createClient}
      fields={[
        { name: 'name', label: 'Legal company name' },
        { name: 'businessNumber', label: 'Claimant or business number', half: true, optional: true },
        { name: 'industry', label: 'Industry', half: true, optional: true },
        { name: 'address', label: 'Business address', optional: true },
        { name: 'status', label: 'Status', type: 'select', half: true, options: toOptions(CLIENT_STATUSES) },
        hasYear && { heading: 'Tax year' },
        hasYear && { name: 'label', label: 'Tax year', optional: true, placeholder: 'FY 2027' },
        hasYear && { name: 'startDate', label: 'Tax year start date', type: 'date', half: true, optional: true },
        hasYear && { name: 'endDate', label: 'Tax year end date', type: 'date', half: true, optional: true },
        { heading: 'Contact' },
        { name: 'contactName', label: 'Contact person', optional: true },
        { name: 'contactEmail', label: 'Email', type: 'email', half: true, optional: true },
        { name: 'contactPhone', label: 'Phone', type: 'tel', half: true, optional: true },
        { heading: 'Claim preparer' },
        { name: 'claimPreparer', label: 'Claim preparer name', half: true, optional: true, hint: 'Only if someone outside the firm prepares the claim.' },
        { name: 'claimPreparerBusinessNumber', label: 'Claim preparer business number', half: true, optional: true },
        { name: 'billingArrangement', label: 'Billing arrangement', type: 'textarea', optional: true },
      ]} />
  );
}
