import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, Plus } from 'lucide-react';
import { CLIENT_STATUSES, CLIENT_STATUS_BY_ID, PERMISSION } from '@/config';
import { ClientFormModal } from '@/components/clients/ClientFormModal';
import { Button } from '@/components/ui/Button';
import { PageHeader, StatusBadge } from '@/components/ui/Display';
import { FilterInput, FilterSelect } from '@/components/ui/Field';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useFilters } from '@/hooks/useFilters';
import { useServiceQuery } from '@/hooks/useService';
import { toOptions } from '@/lib/format';
import { clientService } from '@/services';

export function ClientsPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { filters, setFilter } = useFilters();
  const [isCreating, setIsCreating] = useState(false);
  const clients = useServiceQuery(['clients', filters], () => clientService.getClients(filters), { placeholderData: (previous) => previous });
  return (
    <>
      <PageHeader title="Clients" description="Open a client to work on its documents, projects, ideas and notes."
        actions={can(PERMISSION.CLIENT_MANAGE) && <Button variant="primary" icon={Plus} onClick={() => setIsCreating(true)}>New client</Button>} />
      <div className="filters">
        <FilterInput label="Search clients" placeholder="Search clients" value={filters.query} onChange={(value) => setFilter('query', value)} />
        <FilterSelect label="Status" allLabel="All statuses" value={filters.status} onChange={(value) => setFilter('status', value)} options={toOptions(CLIENT_STATUSES)} />
      </div>
      <QueryBoundary query={clients} rows={6} empty={<EmptyState icon={Building2} title="No clients found" message="Try fewer filters, or add a client." />}>
        {(list) => (
          <div className="table-wrap panel">
            <table className="stacks">
              <thead><tr><th>Client</th><th>Industry</th><th>Contact</th><th>Active projects</th><th>Status</th></tr></thead>
              <tbody>
                {list.map((client) => (
                  <tr key={client.id}>
                    <td><Link className="row-link" to={`/clients/${client.id}`}>{client.name}</Link><small>{client.address}</small></td>
                    <td data-label="Industry">{client.industry || 'Not set'}</td>
                    <td data-label="Contact"><span>{client.contactName || 'Not set'}<small>{client.contactEmail}</small></span></td>
                    <td data-label="Active projects"><span>{client.activeProjectCount}{client.projectCount > client.activeProjectCount && <span className="muted"> of {client.projectCount}</span>}</span></td>
                    <td data-label="Status"><span><StatusBadge status={CLIENT_STATUS_BY_ID[client.status]} /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryBoundary>
      {isCreating && <ClientFormModal onClose={() => setIsCreating(false)} onSuccess={(client) => navigate(`/clients/${client.id}`)} />}
    </>
  );
}
