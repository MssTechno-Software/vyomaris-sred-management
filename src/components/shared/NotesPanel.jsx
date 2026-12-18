import { useRef, useState } from 'react';
import { Bold, Italic, List, Paperclip, Pencil, Pin, PinOff, StickyNote, Trash2, X } from 'lucide-react';
import { NOTE_VISIBILITY } from '@/config';
import { ACCEPTED_FILES } from '@/components/documents/UploadArea';
import { DocumentRow } from '@/components/documents/DocumentRow';
import { Button, IconButton } from '@/components/ui/Button';
import { FormattedText, Person } from '@/components/ui/Display';
import { Menu } from '@/components/ui/Menu';
import { ConfirmModal } from '@/components/ui/Modal';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { canAddNote, canDeleteNote, canEditNote, documentAbilities } from '@/domain/permissions';
import { useServiceAction, useServiceQuery } from '@/hooks/useService';
import { formatRelative } from '@/lib/dates';
import { documentService, notesService } from '@/services';

const VISIBILITY_LABEL = { [NOTE_VISIBILITY.TEAM]: 'Visible to assigned employees', [NOTE_VISIBILITY.PRIVATE]: 'Private note' };

/**
 * Notes on a client, project or idea, and internal comments on a checklist entry.
 * `scope` is what the note hangs off, in the shape domain/permissions expects.
 */
export function NotesPanel({ entityType, entityId, scope, emptyMessage = 'Write down decisions and things to remember.' }) {
  const { access } = useAuth();
  const [editingId, setEditingId] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const notes = useServiceQuery(['notes', entityType, entityId], () => notesService.getNotes(entityType, entityId));
  const pin = useServiceAction(notesService.setNotePinned);
  const remove = useServiceAction(notesService.deleteNote);
  const canAdd = canAddNote(access, scope);
  const hasVisibility = entityType === 'project';

  return (
    <div className="notes">
      {canAdd && (
        <NoteForm hasVisibility={hasVisibility} submitLabel="Add note" save={(values) => notesService.createNote(entityType, entityId, values)} />
      )}
      <QueryBoundary query={notes} rows={3} empty={<EmptyState icon={StickyNote} title="No notes yet" message={emptyMessage} />}>
        {(list) => list.map((note) => (editingId === note.id ? (
          <NoteForm key={note.id} initial={note} hasVisibility={hasVisibility} submitLabel="Save note"
            save={(values) => notesService.updateNote(note.id, values)} onDone={() => setEditingId(null)} />
        ) : (
          <article key={note.id} className="panel note">
            <header>
              <Person user={note.author} detail={`${formatRelative(note.createdAt)}${note.editedAt ? ', edited' : ''}`} />
              <Menu label="Note actions" items={[
                canEditNote(access, note) && { label: 'Edit', icon: Pencil, onSelect: () => setEditingId(note.id) },
                canAdd && { label: note.isPinned ? 'Unpin' : 'Pin to top', icon: note.isPinned ? PinOff : Pin, onSelect: () => pin.run(note.id, !note.isPinned) },
                canDeleteNote(access, note) && { label: 'Delete', icon: Trash2, tone: 'danger', onSelect: () => setDeleting(note) },
              ]} />
            </header>
            <FormattedText text={note.body} />
            {note.documents.length > 0 && (
              <div className="document-list">
                {note.documents.map((document) => <DocumentRow key={document.id} document={document} abilities={documentAbilities(access, { ...scope, note })} />)}
              </div>
            )}
            {(note.isPinned || (hasVisibility && note.visibility === NOTE_VISIBILITY.PRIVATE)) && (
              <p className="note-tags">
                {note.isPinned && <span className="badge">Pinned</span>}
                {hasVisibility && note.visibility === NOTE_VISIBILITY.PRIVATE && <span className="badge">Private</span>}
              </p>
            )}
          </article>
        )))}
      </QueryBoundary>
      {deleting && (
        <ConfirmModal title="Delete this note?" message="The note and its attachments are removed for everyone." confirmLabel="Delete note" isLoading={remove.isPending}
          onClose={() => setDeleting(null)} onConfirm={async () => { await remove.run(deleting.id); setDeleting(null); }} />
      )}
    </div>
  );
}

/** Plain text with light formatting marks, so notes stay searchable and easy to store. */
function NoteForm({ initial, hasVisibility, submitLabel, save, onDone }) {
  const [body, setBody] = useState(initial?.body ?? '');
  const [visibility, setVisibility] = useState(initial?.visibility ?? NOTE_VISIBILITY.PRIVATE);
  const [files, setFiles] = useState([]);
  const [error, setError] = useState('');
  const textarea = useRef(null);
  const fileInput = useRef(null);
  const toast = useToast();
  /** The note is saved first, because its attachments need its id. */
  const { run, isPending } = useServiceAction(async (values) => {
    const result = await save(values);
    if (result.ok && files.length) {
      const upload = await documentService.uploadAttachment('note', result.data.id, files);
      if (!upload.ok) toast.error(`The note was saved without its files. ${upload.error.message}`);
    }
    return result;
  }, { toastErrors: false });

  /** Wrap the selection, or start each selected line with the mark. */
  const format = (mark, isLine) => {
    const { selectionStart: start, selectionEnd: end } = textarea.current;
    const from = isLine ? body.lastIndexOf('\n', start - 1) + 1 : start;
    const selected = body.slice(from, end);
    const next = isLine ? selected.split('\n').map((line) => mark + line).join('\n') : `${mark}${selected}${mark}`;
    setBody(body.slice(0, from) + next + body.slice(end));
    requestAnimationFrame(() => {
      textarea.current.focus();
      const caret = isLine ? from + next.length : from + mark.length;
      textarea.current.setSelectionRange(caret, isLine ? caret : caret + selected.length);
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    const result = await run({ body, visibility: hasVisibility ? visibility : NOTE_VISIBILITY.TEAM });
    setError(result.ok ? '' : result.error.fields?.body ?? result.error.message);
    if (!result.ok) return;
    setBody('');
    setFiles([]);
    onDone?.();
  };

  return (
    <form className="panel note-form" onSubmit={submit}>
      <div className="note-editor">
        <textarea ref={textarea} rows={3} value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a note" aria-label={initial ? 'Edit note' : 'New note'} aria-invalid={Boolean(error) || undefined} />
        <div className="note-toolbar">
          <IconButton icon={Bold} label="Bold" onClick={() => format('**')} />
          <IconButton icon={Italic} label="Italic" onClick={() => format('*')} />
          <IconButton icon={List} label="Bulleted list" onClick={() => format('- ', true)} />
          <IconButton icon={Paperclip} label="Attach files" onClick={() => fileInput.current.click()} />
          <input ref={fileInput} type="file" multiple hidden accept={ACCEPTED_FILES} aria-label="Files for this note"
            onChange={(event) => { setFiles([...files, ...event.target.files]); event.target.value = ''; }} />
        </div>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
      {files.length > 0 && (
        <div className="chips">
          {files.map((file, index) => (
            <span key={index} className="chip">{file.name}<IconButton icon={X} label={`Remove ${file.name}`} onClick={() => setFiles(files.filter((_, i) => i !== index))} /></span>
          ))}
        </div>
      )}
      <div className="note-form-footer">
        {hasVisibility && (
          <select className="input" aria-label="Who can see this note" value={visibility} onChange={(event) => setVisibility(event.target.value)}>
            {Object.entries(VISIBILITY_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        )}
        {onDone && <Button onClick={onDone}>Cancel</Button>}
        <Button variant="primary" type="submit" isLoading={isPending}>{submitLabel}</Button>
      </div>
    </form>
  );
}
