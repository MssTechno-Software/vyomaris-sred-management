import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, FolderPlus, Lightbulb, Pencil, Plus } from 'lucide-react';
import { IDEA_STATUS, IDEA_STATUSES, IDEA_STATUS_BY_ID, PERMISSION } from '@/config';
import { DocumentRow } from '@/components/documents/DocumentRow';
import { UploadArea } from '@/components/documents/UploadArea';
import { ProjectFormModal } from '@/components/projects/ProjectFormModal';
import { NotesPanel } from '@/components/shared/NotesPanel';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/Display';
import { FilterSelect } from '@/components/ui/Field';
import { Menu } from '@/components/ui/Menu';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { documentAbilities } from '@/domain/permissions';
import { useFilters } from '@/hooks/useFilters';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { formatDate } from '@/lib/dates';
import { toOptions } from '@/lib/format';
import { documentService, projectIdeaService } from '@/services';
import { IdeaFormModal } from './IdeaFormModal';

const DECISIONS = [IDEA_STATUS.POTENTIAL, IDEA_STATUS.APPROVED, IDEA_STATUS.REJECTED];

/** Ideas of one client, or of every client when `client` is not given. */
export function IdeaList({ client }) {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { filters: { status }, setFilter } = useFilters();
  const [openId, setOpenId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const filters = { clientId: client?.id, status };
  const ideas = useServiceQuery(['ideas', filters], () => projectIdeaService.getIdeas(filters));
  const decide = useServiceAction(projectIdeaService.updateIdeaStatus);
  const canDecide = can(PERMISSION.IDEA_DECIDE);
  const canSubmit = can(PERMISSION.IDEA_SUBMIT);
  const close = () => setDialog(null);

  return (
    <>
      <div className="filters">
        <FilterSelect label="Idea status" allLabel="All statuses" value={status} onChange={(value) => setFilter('status', value)} options={toOptions(IDEA_STATUSES)} />
        {canSubmit && <div className="filters-end"><Button icon={Plus} onClick={() => setDialog({ type: 'form' })}>New idea</Button></div>}
      </div>
      <QueryBoundary query={ideas} empty={<div className="panel"><EmptyState icon={Lightbulb} title="No project ideas" message="Keep possible SR&ED work here until it is ready to become a project." /></div>}>
        {(list) => (
          <ul className="panel">
            {list.map((idea) => {
              const isOpen = openId === idea.id;
              const isConverted = idea.status === IDEA_STATUS.CONVERTED;
              return (
                <li key={idea.id} className="idea">
                  <div className="idea-head">
                    <button type="button" className="idea-toggle" aria-expanded={isOpen} onClick={() => setOpenId(isOpen ? null : idea.id)}>
                      <ChevronRight size={17} aria-hidden /><span><strong>{idea.title}</strong><small>{!client && `${idea.client.name}, `}{client ? 'Added' : 'added'} {formatDate(idea.createdAt)} by {idea.submittedBy?.name ?? 'a removed person'}</small></span>
                    </button>
                    <StatusBadge status={IDEA_STATUS_BY_ID[idea.status]} />
                    {isConverted && <Button size="small" to={`/projects/${idea.projectId}`}>Open {idea.project?.code}</Button>}
                    {idea.status === IDEA_STATUS.APPROVED && canDecide && can(PERMISSION.PROJECT_CREATE) && <Button size="small" variant="primary" icon={FolderPlus} onClick={() => setDialog({ type: 'convert', idea })}>Convert to project</Button>}
                    {!isConverted && (
                      <Menu label={`Actions for ${idea.title}`} items={[
                        canSubmit && { label: 'Edit idea', icon: Pencil, onSelect: () => setDialog({ type: 'form', idea }) },
                        ...(canDecide ? DECISIONS.filter((id) => id !== idea.status).map((id) => ({ label: `Mark as ${IDEA_STATUS_BY_ID[id].label}`, onSelect: () => decide.run(idea.id, id) })) : []),
                        canDecide && can(PERMISSION.PROJECT_CREATE) && idea.status === IDEA_STATUS.POTENTIAL && { label: 'Convert to project', icon: FolderPlus, onSelect: () => setDialog({ type: 'convert', idea }) },
                      ]} />
                    )}
                  </div>
                  {isOpen && <IdeaDetails idea={idea} isConverted={isConverted} />}
                </li>
              );
            })}
          </ul>
        )}
      </QueryBoundary>
      {dialog?.type === 'form' && <IdeaFormModal idea={dialog.idea} clientId={client?.id} onClose={close} />}
      {dialog?.type === 'convert' && <ProjectFormModal idea={dialog.idea} client={dialog.idea.client} onClose={close} onSuccess={(project) => navigate(`/projects/${project.id}`)} />}
    </>
  );
}

function IdeaDetails({ idea, isConverted }) {
  const { access } = useAuth();
  const abilities = documentAbilities(access, { idea });
  return (
    <div className="idea-body">
      <div className="prose">
        <div><h3>Description</h3><p>{idea.description}</p></div>
        <div><h3>Potential scientific or technological uncertainties</h3><p>{idea.uncertainties || 'Not written yet'}</p></div>
        <div><h3>Proposed research possibilities</h3><p>{idea.researchPossibilities || 'Not written yet'}</p></div>
        {isConverted && <p className="muted">Converted to <Link to={`/projects/${idea.projectId}`}>{idea.project?.code} {idea.project?.name}</Link>. This record is kept as history.</p>}
      </div>
      <section>
        <h3>Attachments</h3>
        <div className="document-list">
          {idea.documents.map((document) => <DocumentRow key={document.id} document={document} abilities={abilities} />)}
          {abilities.upload && <UploadArea label={idea.title} action={(files, options) => documentService.uploadAttachment('idea', idea.id, files, options)} />}
        </div>
      </section>
      <section><h3>Internal notes</h3><NotesPanel entityType="idea" entityId={idea.id} scope={{ idea }} /></section>
    </div>
  );
}
