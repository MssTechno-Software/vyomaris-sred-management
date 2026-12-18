import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ChevronDown, Download, Pencil, Plus, Trash2 } from 'lucide-react';
import { CLIENT_STATUSES, CLIENT_STATUS_BY_ID, PERMISSION } from '@/config';
import { ClientDocuments } from '@/components/clients/ClientDocuments';
import { ClientFormModal } from '@/components/clients/ClientFormModal';
import { ClientOverview } from '@/components/clients/ClientOverview';
import { ClientProjects } from '@/components/clients/ClientProjects';
import { useDownload } from '@/components/documents/useDownload';
import { IdeaList } from '@/components/ideas/IdeaList';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { ActivityFeed } from '@/components/shared/ActivityFeed';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { Button } from '@/components/ui/Button';
import { PageHeader, StatusBadge, Tabs } from '@/components/ui/Display';
import { Menu } from '@/components/ui/Menu';
import { ConfirmModal } from '@/components/ui/Modal';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { documentAbilities } from '@/domain/permissions';
import { useFilters } from '@/hooks/useFilters';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { clientService, downloadService } from '@/services';

export function ClientPage() {
  const { clientId } = useParams();
  const client = useServiceQuery(['client', clientId], () => clientService.getClientById(clientId));
  return <QueryBoundary query={client} rows={8}>{(data) => <Workspace key={data.id} client={data} />}</QueryBoundary>;
}

function Workspace({ client }) {
  const { access, can } = useAuth();
  const navigate = useNavigate();
  const download = useDownload();
  const { filters: { tab = 'overview' }, setFilter } = useFilters();
  const [dialog, setDialog] = useState(null);
  const remove = useServiceAction(clientService.deleteClient);
  const update = useServiceAction(clientService.updateClient);
  const canManage = can(PERMISSION.CLIENT_MANAGE);
  const close = () => setDialog(null);
  const tabs = [
    { id: 'overview', label: 'Overview' }, documentAbilities(access, { client }).view && { id: 'documents', label: 'Documents' },
    { id: 'projects', label: 'Projects' }, can(PERMISSION.IDEA_VIEW) && { id: 'ideas', label: 'Project ideas' }, { id: 'notes', label: 'Notes' },
    can(PERMISSION.ACTIVITY_VIEW) && { id: 'activity', label: 'Activity' },
  ].filter(Boolean);
  const badge = <StatusBadge status={CLIENT_STATUS_BY_ID[client.status]}>{canManage && <ChevronDown size={13} aria-hidden />}</StatusBadge>;

  const confirmDelete = async () => {
    const result = await remove.run(client.id);
    if (result.ok) navigate('/clients'); else close();
  };

  return (
    <>
      <PageHeader title={client.name} description={client.industry} back={{ to: '/clients', label: 'Clients' }}
        aside={canManage ? (
          <Menu label={`Client status: ${CLIENT_STATUS_BY_ID[client.status].label}. Change status`} className="badge-button" trigger={badge}
            items={CLIENT_STATUSES.map(({ id, label }) => id !== client.status && { label, onSelect: () => update.run(client.id, { status: id }) })} />
        ) : badge}
        actions={(
          <>
            {canManage && <Button icon={Pencil} onClick={() => setDialog('edit')}>Edit client</Button>}
            {can(PERMISSION.PROJECT_CREATE) && <Button variant="primary" icon={Plus} onClick={() => setDialog('project')}>New project</Button>}
            <Menu label="More client actions" items={[
              can(PERMISSION.DOCUMENT_DOWNLOAD) && { label: 'Download all documents', icon: Download, onSelect: () => download(downloadService.getBundle({ clientId: client.id })) },
              can(PERMISSION.CLIENT_DELETE) && { label: 'Delete client', icon: Trash2, tone: 'danger', onSelect: () => setDialog('delete') },
            ]} />
          </>
        )} />
      <Tabs label="Client sections" tabs={tabs} active={tab} onChange={(id) => setFilter('tab', id === 'overview' ? '' : id)} />
      {tab === 'overview' && <ClientOverview client={client} />}
      {tab === 'documents' && <ClientDocuments client={client} />}
      {tab === 'projects' && <ClientProjects clientId={client.id} />}
      {tab === 'ideas' && <IdeaList client={client} />}
      {tab === 'notes' && <NotesPanel entityType="client" entityId={client.id} scope={{ client }} emptyMessage="Client notes are never shown to employees." />}
      {tab === 'activity' && <section className="panel"><ActivityFeed filters={{ clientId: client.id }} /></section>}

      {dialog === 'edit' && <ClientFormModal client={client} onClose={close} />}
      {dialog === 'project' && <ProjectFormModal client={client} onClose={close} onSuccess={(project) => navigate(`/projects/${project.id}`)} />}
      {dialog === 'delete' && (
        <ConfirmModal title={`Delete ${client.name}?`} message="Its documents, fiscal years, ideas and notes are deleted too. This cannot be undone." confirmLabel="Delete client"
          isLoading={remove.isPending} onClose={close} onConfirm={confirmDelete} />
      )}
    </>
  );
}
