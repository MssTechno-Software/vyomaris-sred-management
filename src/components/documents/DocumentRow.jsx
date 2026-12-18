import { useRef, useState } from 'react';
import { Check, Download, ExternalLink, Eye, FileArchive, FileCode, FileImage, FileSpreadsheet, FileText, FileVideo, History, Link2, MessageSquareWarning, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { DOCUMENT_STATUS, DOCUMENT_STATUS_BY_ID } from '@/config';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Display';
import { FormModal } from '@/components/ui/FormModal';
import { Menu } from '@/components/ui/Menu';
import { ConfirmModal } from '@/components/ui/Modal';
import { useServiceAction } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { fileExtension, formatBytes } from '@/lib/format';
import { documentService, downloadService } from '@/services';
import { HistoryModal } from './HistoryModal';
import { PreviewModal } from './PreviewModal';
import { ACCEPTED_FILES } from './UploadArea';
import { useDownload } from './useDownload';

const ICONS = [
  [FileSpreadsheet, ['xls', 'xlsx', 'csv']], [FileImage, ['png', 'jpg', 'jpeg', 'webp', 'drawio', 'vsdx']],
  [FileVideo, ['mp4', 'mov', 'webm']], [FileArchive, ['zip']], [FileCode, ['json', 'xml', 'yml', 'yaml', 'sql', 'md', 'log']],
];

/**
 * A document with every action the signed-in person may take on it.
 * @param abilities from domain/permissions documentAbilities
 * @param context optional line above the name, used where documents of several projects are listed
 * @param hasReviewButtons show review decisions as buttons instead of only in the menu
 * @param hasStatus show the document's own status
 */
export function DocumentRow({ document, abilities, context, hasReviewButtons, hasStatus }) {
  const fileInput = useRef(null);
  const [dialog, setDialog] = useState(null);
  const download = useDownload();
  const review = useServiceAction(documentService.updateDocumentStatus);
  const replace = useServiceAction(documentService.replaceDocument);
  const remove = useServiceAction(documentService.deleteDocument);

  const { currentVersion: version, isReference, status } = document;
  const isLink = document.kind === 'link';
  const extension = fileExtension(version.fileName);
  const Icon = isLink ? Link2 : ICONS.find(([, extensions]) => extensions.includes(extension))?.[0] ?? FileText;
  const close = () => setDialog(null);
  const canOpen = abilities.download && !isLink;
  const canMarkReviewed = abilities.review && status !== DOCUMENT_STATUS.REVIEWED;
  const canRequestRevision = abilities.review && status !== DOCUMENT_STATUS.REVISION_REQUIRED;
  const markReviewed = () => review.run(document.id, DOCUMENT_STATUS.REVIEWED);
  const downloadVersion = (versionId) => download(downloadService.getVersionFile(document.id, versionId));

  return (
    <div className="document-row">
      <span className="document-icon"><Icon size={18} strokeWidth={1.8} aria-hidden /></span>
      <div className="document-main">
        {context}
        {isLink ? <a className="text-button" href={version.url} target="_blank" rel="noopener noreferrer">{document.name}</a>
          : canOpen ? <button type="button" className="text-button" onClick={() => setDialog('preview')}>{document.name}</button>
            : <strong>{document.name}</strong>}
        <small>
          {abilities.history && version.versionNumber > 1 && `Version ${version.versionNumber}, `}{isLink ? version.url : `${extension.toUpperCase()}, ${formatBytes(version.sizeBytes)}`}
          {isReference ? `, from ${document.entityType === 'project' ? 'the project idea' : 'client documents'}` : `, ${version.uploadedBy?.name ?? 'Removed person'}`}, {formatDate(version.createdAt)}
        </small>
        {document.description && <small>{document.description}</small>}
        {document.reviewComment && <p className="review-comment"><MessageSquareWarning size={14} aria-hidden /><span><strong>{document.reviewedBy?.name ?? 'Reviewer'}:</strong> {document.reviewComment}</span></p>}
      </div>
      {hasReviewButtons && canMarkReviewed && canRequestRevision ? (
        <div className="row-actions">
          <Button size="small" onClick={() => setDialog('revision')}>Request revision</Button>
          <Button size="small" variant="primary" icon={Check} isLoading={review.isPending} onClick={markReviewed}>Mark reviewed</Button>
        </div>
      ) : hasStatus && <StatusBadge status={DOCUMENT_STATUS_BY_ID[status]} />}
      <Menu label={`Actions for ${document.name}`} items={[
        isLink && { label: 'Open link', icon: ExternalLink, onSelect: () => window.open(version.url, '_blank', 'noopener,noreferrer') },
        canOpen && { label: 'Preview', icon: Eye, onSelect: () => setDialog('preview') },
        canOpen && { label: 'Download', icon: Download, onSelect: () => downloadVersion(version.id) },
        canMarkReviewed && { label: 'Mark as Reviewed', icon: Check, onSelect: markReviewed },
        canRequestRevision && { label: 'Request revision', icon: MessageSquareWarning, onSelect: () => setDialog('revision') },
        abilities.upload && !isLink && !isReference && { label: 'Replace file', icon: RefreshCw, disabled: replace.isPending, onSelect: () => fileInput.current.click() },
        abilities.edit && { label: 'Edit name and description', icon: Pencil, onSelect: () => setDialog('edit') },
        abilities.history && !isLink && { label: 'View history', icon: History, onSelect: () => setDialog('history') },
        abilities.delete && { label: isReference ? 'Remove from this entry' : 'Delete', icon: Trash2, tone: 'danger', onSelect: () => setDialog('delete') },
      ]} />
      <input ref={fileInput} type="file" hidden accept={ACCEPTED_FILES} aria-label={`Replace ${document.name}`} onChange={(event) => {
        const [file] = event.target.files;
        event.target.value = '';
        if (file) replace.run(document.id, file);
      }} />

      {dialog === 'preview' && <PreviewModal document={document} onClose={close} />}
      {dialog === 'history' && <HistoryModal document={document} onDownload={abilities.download && downloadVersion} onClose={close} />}
      {dialog === 'edit' && (
        <FormModal title="Edit document details" submitLabel="Save details" initialValues={document} onClose={close}
          action={({ name, description }) => documentService.updateDocument(document.id, { name, description })}
          fields={[{ name: 'name', label: 'Name' }, { name: 'description', label: 'Description', type: 'textarea', optional: true }]} />
      )}
      {dialog === 'revision' && (
        <FormModal title="Request revision" description={document.name} submitLabel="Request revision" onClose={close}
          action={(values) => documentService.updateDocumentStatus(document.id, DOCUMENT_STATUS.REVISION_REQUIRED, values)}
          fields={[{ name: 'comment', label: 'What needs to change?', type: 'textarea', hint: 'Shown next to the document until it is replaced.' }]} />
      )}
      {dialog === 'delete' && (
        <ConfirmModal title={isReference ? `Remove ${document.name}?` : `Delete ${document.name}?`} confirmLabel={isReference ? 'Remove' : 'Delete document'}
          message={isReference ? 'It stays in the client’s documents.' : 'The document and its history are removed. This cannot be undone.'}
          isLoading={remove.isPending} onClose={close} onConfirm={async () => { const result = await remove.run(document.id); if (!result.ok) close(); }} />
      )}
    </div>
  );
}
