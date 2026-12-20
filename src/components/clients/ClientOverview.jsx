import { useState } from 'react';
import { CalendarPlus, Download, Pencil } from 'lucide-react';
import { PERMISSION } from '@/config';
import { useDownload } from '@/components/documents/useDownload';
import { ActivityFeed } from '@/components/shared/ActivityFeed';
import { Button, IconButton } from '@/components/ui/Button';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { downloadService, fiscalYearService } from '@/services';
import { FiscalYearModal } from './FiscalYearModal';

export function ClientOverview({ client }) {
  const { can } = useAuth();
  const download = useDownload();
  const [editing, setEditing] = useState(null);
  const years = useServiceQuery(['fiscalYears', { clientId: client.id }], () => fiscalYearService.getFiscalYears({ clientId: client.id }));
  const canManage = can(PERMISSION.FISCAL_YEAR_MANAGE);
  const details = [
    ['Claimant or business number', client.businessNumber], ['Industry', client.industry], ['Business address', client.address],
    ['Contact person', client.contactName], ['Email', client.contactEmail && <a href={`mailto:${client.contactEmail}`}>{client.contactEmail}</a>],
    ['Phone', client.contactPhone], ['Claim preparer name', client.claimPreparer],
    ['Claim preparer business number', client.claimPreparerBusinessNumber], ['Billing arrangement', client.billingArrangement],
  ];
  return (
    <div className="columns">
      <div className="stack">
        <section className="panel">
          <header className="panel-header"><h2>Client details</h2></header>
          <dl className="panel-body facts">{details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || 'Not set'}</dd></div>)}</dl>
        </section>
        <section className="panel">
          <header className="panel-header"><h2>Fiscal years</h2>{canManage && <Button size="small" icon={CalendarPlus} onClick={() => setEditing({})}>Add fiscal year</Button>}</header>
          <QueryBoundary query={years} rows={2} empty={<EmptyState title="No fiscal years yet" message="Add one before creating a project. It does not have to match the calendar year." />}>
            {(list) => (
              <ul className="row-list">
                {list.map((year) => (
                  <li key={year.id}>
                    <span className="grow"><strong>{year.label}</strong><small>{formatDate(year.startDate)} to {formatDate(year.endDate)}</small></span>
                    <span className="row-actions">
                      {can(PERMISSION.DOCUMENT_DOWNLOAD) && <IconButton icon={Download} label={`Download all documents of ${year.label}`} onClick={() => download(downloadService.getBundle({ fiscalYearId: year.id }))} />}
                      {canManage && <IconButton icon={Pencil} label={`Edit ${year.label}`} onClick={() => setEditing(year)} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </QueryBoundary>
        </section>
      </div>
      {can(PERMISSION.ACTIVITY_VIEW) && (
        <section className="panel">
          <header className="panel-header"><h2>Recent activity</h2></header>
          <ActivityFeed filters={{ clientId: client.id, limit: 8 }} />
        </section>
      )}
      {editing && (
        <FiscalYearModal clientId={client.id} clientName={client.name} year={editing.id ? editing : undefined} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}
