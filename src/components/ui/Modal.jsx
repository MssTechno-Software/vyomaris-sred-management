import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { Button, IconButton } from './Button';

/** Native dialog: the browser handles focus trapping, Escape and the backdrop. */
export function Modal({ title, description, size = 'medium', onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={`modal modal-${size}`} aria-labelledby={titleId}
      onCancel={(event) => { if (event.target !== ref.current) return; event.preventDefault(); onClose(); }}>
      <header className="modal-header">
        <div>
          <h2 id={titleId}>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        <IconButton icon={X} label="Close" onClick={onClose} />
      </header>
      {children}
    </dialog>
  );
}

export function ConfirmModal({ title, message, confirmLabel, isLoading, onConfirm, onClose }) {
  return (
    <Modal title={title} size="small" onClose={onClose}>
      <p className="modal-body">{message}</p>
      <footer className="modal-footer">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger" isLoading={isLoading} onClick={onConfirm}>{confirmLabel}</Button>
      </footer>
    </Modal>
  );
}
