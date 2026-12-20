import { useId, useState } from 'react';
import { ChevronDown, CircleDashed, Eye, FileCheck2, Link2, MessageSquare, Pencil, Trash2 } from 'lucide-react';
import { REQUIREMENT_STATUS as STATUS, REQUIREMENT_STATUSES, REQUIREMENT_STATUS_BY_ID, isClientInformation, isWordQuestionnaire } from '@/config';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Display';
import { FormModal } from '@/components/ui/FormModal';
import { Menu } from '@/components/ui/Menu';
import { ConfirmModal, Modal } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { canEditProject, canViewClient, documentAbilities } from '@/domain/permissions';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { plural, toOptions } from '@/lib/format';
import { checklistService, documentService } from '@/services';
import { ClientInformation } from './ClientInformation';
import { DocumentRow } from './DocumentRow';
import { UploadArea } from './UploadArea';

/** One checklist entry: what is needed, its status, its own upload area and its documents. */
export function RequirementItem({ requirement, project, onEdit }) {
  const { access } = useAuth();
  const [dialog, setDialog] = useState(null);
  const setStatus = useServiceAction(checklistService.updateRequirementStatus);
  const remove = useServiceAction(checklistService.deleteRequirement);

  const { id, title, status, documents, isNotApplicable } = requirement;
  const abilities = documentAbilities(access, { project, requirement });
  const filesId = useId();
  const [expanded, setExpanded] = useState(status === STATUS.REVISION_REQUIRED || isClientInformation(requirement));
  const isInformation = isClientInformation(requirement);
  const isWord = isWordQuestionnaire(requirement);
  const isForm = isInformation || isWord;
  const hasBoxes = isInformation && !isNotApplicable;
  const canUpload = abilities.upload && !isNotApplicable && !isForm;
  const isUnknown = hasBoxes && !canViewClient(access, { id: project.clientId });
  const isDetails = (hasBoxes && !isUnknown) || Boolean(isWord && !isNotApplicable && requirement.answered); // what is saved decides the status, not files added earlier
  const isComplete = isDetails && status === STATUS.REVIEWED;
  const links = documents.filter((doc) => doc.kind === 'link').length;
  const files = documents.length - links;
  const Indicator = files || isComplete ? FileCheck2 : links ? Link2 : CircleDashed;
  const missing = requirement.isRequired && !isNotApplicable && !isComplete && !isUnknown;
  const presence = [
    isDetails && (isWord ? `${requirement.answered.done} of ${requirement.answered.total} questions answered` : isComplete ? 'All details filled in' : 'Details missing'),
    files && `${plural(files, 'file')} uploaded`, links && plural(links, 'link'),
  ].filter(Boolean).join(' · ') || (isNotApplicable ? 'Exempt' : isUnknown ? 'Kept on the client record' : missing ? 'Missing' : 'Not provided');
  const canEdit = canEditProject(access, project);
  const canReference = abilities.upload && documentAbilities(access, { client: { id: project.clientId } }).view;
  // The boxes have nothing to review: they are either complete or not.
  const statusOptions = REQUIREMENT_STATUSES.filter((option) => option.id !== status
    && (!isForm || option.id === STATUS.NOT_APPLICABLE
      || (isNotApplicable ? option.id === (documents.length ? STATUS.UPLOADED : STATUS.PENDING) : !isDetails && documents.length > 0)));
  const shownStatus = isComplete ? { ...REQUIREMENT_STATUS_BY_ID[status], label: 'Complete' } : REQUIREMENT_STATUS_BY_ID[status];
  const badge = <StatusBadge status={shownStatus}>{abilities.review && <ChevronDown size={13} aria-hidden />}</StatusBadge>;
  const close = () => setDialog(null);

  return (
    <li className={`requirement ${isNotApplicable ? 'is-na' : ''}`}>
      <div className="requirement-head">
        <div className="grow">
          <h4>{title}</h4>
          <div className="requirement-meta">
            <span className={isComplete || (documents.length && !isDetails) ? 'has-document' : missing ? 'needs-document' : ''}>
              <Indicator size={14} aria-hidden />{presence}
            </span>
            <span className="optional">{requirement.isRequired ? 'Required' : 'If applicable'}</span>
          </div>
          {requirement.description && <p>{requirement.description}</p>}
        </div>
        {isWord && !isNotApplicable && (
          <Button size="small" icon={abilities.upload ? Pencil : Eye} to={`/projects/${project.id}/questionnaire`}>{abilities.upload ? 'Open questionnaire' : 'View answers'}</Button>
        )}
        {(documents.length > 0 || canUpload || hasBoxes) && (
          <button type="button" className="files-toggle" aria-controls={filesId} aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>
            {hasBoxes ? 'Details' : documents.length ? (canUpload ? 'Manage' : 'View') : 'Upload'}
            <span className="sr-only">{hasBoxes ? ` of ${title}` : ` documents for ${title}`}</span>
            <ChevronDown size={14} aria-hidden />
          </button>
        )}
        {abilities.review ? (
          <Menu label={`Status of ${title}: ${shownStatus.label}. Change status`} className="badge-button" trigger={badge}
            items={statusOptions.map((option) => ({
              label: option.label, disabled: setStatus.isPending,
              onSelect: () => (option.id === STATUS.REVISION_REQUIRED && documents.length ? setDialog('revision') : setStatus.run(id, option.id)),
            }))} />
        ) : badge}
        <span className="row-actions">
          <button type="button" className="icon-button comment-count" aria-label={`Comments on ${title}: ${requirement.commentCount}`} title="Internal comments" onClick={() => setDialog('comments')}>
            <MessageSquare size={16} aria-hidden />{requirement.commentCount > 0 && requirement.commentCount}
          </button>
          {canEdit && (
            <Menu label={`Actions for ${title}`} items={[
              { label: 'Edit entry', icon: Pencil, onSelect: () => onEdit(requirement) },
              { label: 'Remove entry', icon: Trash2, tone: 'danger', onSelect: () => setDialog('remove') },
            ]} />
          )}
        </span>
      </div>
      {(documents.length > 0 || canUpload || hasBoxes) && (
        <div id={filesId} className="requirement-files" hidden={!expanded}>
          {hasBoxes && <ClientInformation project={project} />}
          {documents.map((document) => <DocumentRow key={document.id} document={document} abilities={isWord ? { ...abilities, upload: false } : abilities} hasStatus={documents.length > 1} />)}
          {canUpload && (
            <UploadArea label={title} action={(files, options) => documentService.uploadDocument(id, files, options)}>
              <button type="button" aria-label={`Add link to ${title}`} onClick={() => setDialog('link')}>Add link</button>
              {canReference && <button type="button" aria-label={`Use a client document for ${title}`} onClick={() => setDialog('reference')}>Use client document</button>}
            </UploadArea>
          )}
        </div>
      )}

      {dialog === 'comments' && (
        <Modal title="Internal comments" description={title} size="large" onClose={close}>
          <div className="modal-body"><NotesPanel entityType="requirement" entityId={id} scope={{ project, requirement }} emptyMessage="Comments are visible to everyone who can see this entry." /></div>
        </Modal>
      )}
      {dialog === 'link' && (
        <FormModal title="Add link" description={title} submitLabel="Add link" initialValues={{ name: requirement.isLink ? title : '' }} onClose={close}
          action={(values) => documentService.addLink(id, values)}
          fields={[
            { name: 'url', label: 'Web address', type: 'url', placeholder: 'https://' },
            { name: 'name', label: 'Name' },
            { name: 'description', label: 'Description', type: 'textarea', optional: true },
          ]} />
      )}
      {dialog === 'reference' && <ReferenceModal requirement={requirement} clientId={project.clientId} onClose={close} />}
      {dialog === 'revision' && (
        <FormModal title="Request revision" description={title} submitLabel="Request revision" onClose={close}
          action={(values) => checklistService.updateRequirementStatus(id, STATUS.REVISION_REQUIRED, values)}
          fields={[{ name: 'comment', label: 'What needs to change?', type: 'textarea', hint: 'Shown next to the documents until they are replaced.' }]} />
      )}
      {dialog === 'remove' && (
        <ConfirmModal title={`Remove ${title}?`} message="It is removed from this project’s checklist only. To leave it out of the progress count instead, set its status to Not Applicable."
          confirmLabel="Remove entry" isLoading={remove.isPending} onClose={close} onConfirm={async () => { const result = await remove.run(id); if (!result.ok) close(); }} />
      )}
    </li>
  );
}

function ReferenceModal({ requirement, clientId, onClose }) {
  const documents = useServiceQuery(['attachments', 'client', clientId], () => documentService.getAttachments('client', clientId));
  return (
    <FormModal title="Use a client document" description={requirement.title} submitLabel="Add to entry" onClose={onClose}
      action={(values) => documentService.referenceClientDocument(requirement.id, values)}
      fields={[{
        name: 'documentId', label: 'Client document', type: 'select', options: toOptions(documents.data ?? [], 'name'),
        placeholder: documents.data?.length === 0 ? 'This client has no documents yet' : 'Choose a document', hint: 'It stays one file. Replacing it in the client’s documents updates it here too.',
      }]} />
  );
}
