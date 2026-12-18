import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { UPLOAD_RULES } from '@/config';
import { useServiceAction } from '@/hooks/useService';

export const ACCEPTED_FILES = UPLOAD_RULES.extensions.map((extension) => `.${extension}`).join(',');

/**
 * One upload area for one requirement or category. Files can be dropped or chosen.
 * @param action (files, {onProgress}) => service call
 * @param children extra actions, such as "Add link"
 */
export function UploadArea({ label, action, children }) {
  const fileInput = useRef(null);
  const [progress, setProgress] = useState(null);
  const [isOver, setIsOver] = useState(false);
  const { run } = useServiceAction(action);

  const send = async (files) => {
    if (!files.length || progress !== null) return;
    setProgress(0);
    await run(files, { onProgress: setProgress });
    setProgress(null);
  };

  return (
    <div className={`upload-area ${isOver ? 'is-over' : ''}`}
      onDragOver={(event) => { event.preventDefault(); setIsOver(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setIsOver(false); }}
      onDrop={(event) => { event.preventDefault(); setIsOver(false); send([...event.dataTransfer.files]); }}>
      <UploadCloud size={17} aria-hidden />
      {progress === null ? (
        <>
          <span><button type="button" aria-label={`Choose files for ${label}`} onClick={() => fileInput.current.click()}>Choose files</button><span className="upload-hint"> or drop them here</span></span>
          {children && <span className="upload-extra">{children}</span>}
        </>
      ) : <><span>Uploading {progress}%</span><progress max={100} value={progress} aria-label={`Uploading to ${label}`} /></>}
      <input ref={fileInput} type="file" multiple hidden accept={ACCEPTED_FILES} aria-label={`Upload files for ${label}`}
        onChange={(event) => { const files = [...event.target.files]; event.target.value = ''; send(files); }} />
    </div>
  );
}
