import { useState } from 'react';
import { Link } from 'react-router-dom';
import { STAGE_BY_KEY } from '@/config';
import { Button } from '@/components/ui/Button';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { documentAbilities } from '@/domain/permissions';
import { useServiceQuery } from '@/hooks/useService';
import { plural } from '@/lib/format';
import { documentService } from '@/services';
import { DocumentRow } from './DocumentRow';

const PAGE_SIZE = 25;

/**
 * Checklist documents from several projects. `filters` go to documentService.getAllDocuments.
 * `limit` shows only the first few; without it the list grows a page at a time.
 */
export function DocumentQueue({ filters, limit, empty, hasCount }) {
  const { access } = useAuth();
  const [pages, setPages] = useState(1);
  const visible = limit ?? pages * PAGE_SIZE;
  const documents = useServiceQuery(['documents', filters], () => documentService.getAllDocuments(filters), { placeholderData: (previous) => previous });
  return (
    <QueryBoundary query={documents} rows={4} empty={empty}>
      {(list) => (
        <div className="document-list is-plain">
          {hasCount && <p className="list-count">{plural(list.length, 'document')}</p>}
          {list.slice(0, visible).map((document) => (
            <DocumentRow key={document.id} document={document} abilities={documentAbilities(access, document)} hasReviewButtons={document.status === 'uploaded'} hasStatus
              context={<Link className="document-context" to={`/projects/${document.project.id}?stage=${document.requirement.stageKey}`}>{document.project.code} {document.project.name}, {STAGE_BY_KEY[document.requirement.stageKey].label}, item {document.requirement.itemNumber}</Link>} />
          ))}
          {!limit && list.length > visible && (
            <div className="more"><span>Showing {visible} of {list.length}</span><Button size="small" onClick={() => setPages(pages + 1)}>Show more</Button></div>
          )}
        </div>
      )}
    </QueryBoundary>
  );
}
