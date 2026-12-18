import { Lock } from 'lucide-react';
import { CLIENT_DOCUMENT_CATEGORIES } from '@/config';
import { DocumentRow } from '@/components/documents/DocumentRow';
import { UploadArea } from '@/components/documents/UploadArea';
import { QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { documentAbilities } from '@/domain/permissions';
import { useServiceQuery } from '@/hooks/useService';
import { documentService } from '@/services';

const OTHER = CLIENT_DOCUMENT_CATEGORIES.at(-1);

/** Confidential documents kept once per client. Projects reference them instead of storing copies. */
export function ClientDocuments({ client }) {
  const { access } = useAuth();
  const abilities = documentAbilities(access, { client });
  const documents = useServiceQuery(['attachments', 'client', client.id], () => documentService.getAttachments('client', client.id));
  return (
    <div className="stack">
      <p className="notice"><Lock size={16} aria-hidden /><span>These documents are confidential. Use them in a project with “Use client document” in its checklist, without uploading them again.</span></p>
      <QueryBoundary query={documents} rows={6}>
        {(list) => (
          <section className="panel">
            <ul>
              {CLIENT_DOCUMENT_CATEGORIES.map((category) => {
                const own = list.filter((document) => (document.category || OTHER) === category);
                return (
                  <li key={category} className="requirement">
                    <div className="requirement-head"><h3 className="grow">{category}</h3></div>
                    <div className="requirement-files">
                      {own.map((document) => <DocumentRow key={document.id} document={document} abilities={abilities} />)}
                      {abilities.upload ? <UploadArea label={category} action={(files, options) => documentService.uploadAttachment('client', client.id, files, { ...options, category })} />
                        : !own.length && <p className="muted">Nothing uploaded</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </QueryBoundary>
    </div>
  );
}
