import { Download } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { QueryBoundary } from '@/components/ui/States';
import { useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { formatBytes } from '@/lib/format';
import { documentService } from '@/services';

/** Earlier files are kept out of the normal checklist, downloads and ZIPs. They are only reachable here. */
export function HistoryModal({ document, onDownload, onClose }) {
  const versions = useServiceQuery(['versions', document.id], () => documentService.getDocumentVersions(document.id));
  return (
    <Modal title="Document history" description={document.name} onClose={onClose}>
      <div className="modal-body">
        <QueryBoundary query={versions}>
          {(list) => (
            <ol className="panel row-list" reversed>
              {list.map((version) => (
                <li key={version.id}>
                  <span className="grow"><strong>{version.fileName}</strong>
                    <small>Version {version.versionNumber}, {version.uploadedBy?.name ?? 'Removed person'}, {formatDate(version.createdAt)}, {formatBytes(version.sizeBytes)}</small></span>
                  {version.id === document.currentVersion.id && <span className="badge badge-success">Current</span>}
                  {onDownload && <IconButton icon={Download} label={`Download version ${version.versionNumber}`} onClick={() => onDownload(version.id)} />}
                </li>
              ))}
            </ol>
          )}
        </QueryBoundary>
      </div>
    </Modal>
  );
}
