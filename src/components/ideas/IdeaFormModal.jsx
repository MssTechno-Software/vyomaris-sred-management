import { FormModal } from '@/components/ui/FormModal';
import { useServiceQuery } from '@/hooks/useService';
import { toOptions } from '@/lib/format';
import { clientService, projectIdeaService } from '@/services';

/** Without `clientId` the person chooses the client first. */
export function IdeaFormModal({ idea, clientId, onClose }) {
  const needsClient = !idea && !clientId;
  const clients = useServiceQuery(['clients', {}], () => clientService.getClients(), { enabled: needsClient });
  return (
    <FormModal size="large" title={idea ? 'Edit project idea' : 'New project idea'} submitLabel={idea ? 'Save idea' : 'Add idea'} onClose={onClose}
      initialValues={idea ?? { clientId }} action={idea ? (values) => projectIdeaService.updateIdea(idea.id, values) : projectIdeaService.createIdea}
      fields={[
        needsClient && { name: 'clientId', label: 'Client', type: 'select', placeholder: 'Choose a client', options: toOptions(clients.data ?? [], 'name') },
        { name: 'title', label: 'Idea name' },
        { name: 'description', label: 'Description', type: 'textarea' },
        { name: 'uncertainties', label: 'Potential scientific or technological uncertainties', type: 'textarea', optional: true },
        { name: 'researchPossibilities', label: 'Proposed research possibilities', type: 'textarea', optional: true },
      ]} />
  );
}
