import { CLIENT_STATUS, CLIENT_STATUSES } from '@/config';
import { FormModal } from '@/components/ui/FormModal';
import { toOptions } from '@/lib/format';
import { clientService } from '@/services';

export function ClientFormModal({ client, onSuccess, onClose }) {
  return (
    <FormModal size="large" title={client ? 'Edit client' : 'New client'} submitLabel={client ? 'Save client' : 'Add client'} onSuccess={onSuccess} onClose={onClose}
      initialValues={client ?? { status: CLIENT_STATUS.POTENTIAL }}
      action={client ? (values) => clientService.updateClient(client.id, values) : clientService.createClient}
      fields={[
        { name: 'name', label: 'Legal company name' },
        { name: 'businessNumber', label: 'Claimant or business number', half: true, optional: true },
        { name: 'industry', label: 'Industry', half: true, optional: true },
        { name: 'address', label: 'Business address', optional: true },
        { name: 'status', label: 'Status', type: 'select', half: true, options: toOptions(CLIENT_STATUSES) },
        { name: 'claimPreparer', label: 'Claim preparer', half: true, optional: true, hint: 'Only if someone outside the firm prepares the claim.' },
        { heading: 'Contact' },
        { name: 'contactName', label: 'Contact person', optional: true },
        { name: 'contactEmail', label: 'Email', type: 'email', half: true, optional: true },
        { name: 'contactPhone', label: 'Phone', type: 'tel', half: true, optional: true },
      ]} />
  );
}
