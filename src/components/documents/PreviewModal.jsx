import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { useServiceQuery } from '@/hooks/useService';
import { saveBlob } from '@/lib/browser';
import { formatBytes } from '@/lib/format';
import { downloadService } from '@/services';

export function PreviewModal({ document, onClose }) {
  const version = document.currentVersion;
  const file = useServiceQuery(['file', document.id, version.id], () => downloadService.getVersionFile(document.id, version.id), { gcTime: 0, retry: false });
  return (
    <Modal title={document.name} size="large" description={`${version.fileName}, ${formatBytes(version.sizeBytes)}`} onClose={onClose}>
      <div className="preview"><QueryBoundary query={file}>{(data) => <FileContent file={data} />}</QueryBoundary></div>
      <footer className="modal-footer">
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" icon={Download} disabled={!file.data} onClick={() => saveBlob(file.data)}>Download</Button>
      </footer>
    </Modal>
  );
}

/** The object URL exists only while the preview is open. */
function FileContent({ file: { blob, fileName } }) {
  const [content, setContent] = useState({});
  useEffect(() => {
    let isCurrent = true;
    const url = URL.createObjectURL(blob);
    setContent({ url });
    if (blob.type.startsWith('text/')) blob.slice(0, 200_000).text().then((text) => isCurrent && setContent({ url, text }));
    return () => {
      isCurrent = false;
      URL.revokeObjectURL(url);
    };
  }, [blob]);

  if (content.text !== undefined) return <pre>{content.text}</pre>;
  if (!content.url) return null;
  if (blob.type.startsWith('image/')) return <img src={content.url} alt={fileName} />;
  if (blob.type.startsWith('video/')) return <video src={content.url} controls aria-label={fileName} />;
  if (blob.type === 'application/pdf') return <iframe src={content.url} title={fileName} />;
  return <EmptyState title="No preview for this file type" message="Download it to open it on your computer." />;
}
