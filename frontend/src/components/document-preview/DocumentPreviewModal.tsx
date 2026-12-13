/**
 * Shared document preview shell.
 *
 * Files are fetched as blobs through the caller's authenticated API, turned
 * into a short-lived object URL and revoked on close. The original file is
 * never modified and no permanent public URL exists.
 */
import { useEffect, useRef, useState } from 'react';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { Button, Dialog } from '../ui';
import { detectPreviewKind, formatBytes, type PreviewSource } from './types';
import PdfPreview from './PdfPreview';
import ImagePreview from './ImagePreview';
import TablePreview from './TablePreview';
import TextPreview from './TextPreview';
import DocxPreview from './DocxPreview';
import XlsxPreview from './XlsxPreview';

type Status = 'loading' | 'ready' | 'error' | 'unsupported';

export default function DocumentPreviewModal({
  source,
  onClose,
}: {
  source: PreviewSource;
  onClose: () => void;
}) {
  const [status, setStatus] = useState<Status>('loading');
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [error, setError] = useState('');
  const [fullscreen, setFullscreen] = useState(false);
  const urlRef = useRef<string | null>(null);

  const kind = detectPreviewKind(source.file.mimeType, source.file.name);

  useEffect(() => {
    let cancelled = false;
    setStatus(kind === 'unsupported' ? 'unsupported' : 'loading');
    setBlob(null);
    setError('');

    source.getBlob()
      .then((fileBlob) => {
        if (cancelled) return;
        const typed = fileBlob.type
          ? fileBlob
          : new Blob([fileBlob], { type: source.file.mimeType || 'application/octet-stream' });
        const objectUrl = URL.createObjectURL(typed);
        urlRef.current = objectUrl;
        setBlob(typed);
        setUrl(objectUrl);
        if (kind !== 'unsupported') setStatus('ready');
      })
      .catch(() => {
        if (cancelled) return;
        setError('دریافت فایل انجام نشد. دسترسی خود یا اتصال شبکه را بررسی کنید.');
        setStatus('error');
      });

    return () => {
      cancelled = true;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [source.file.name, source.file.mimeType, kind]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const download = () => {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = source.file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const renderBody = () => {
    if (status === 'loading') {
      return <p className="py-16 text-center text-sm text-slate-500 dark:text-nx-mist">در حال بارگذاری پیش‌نمایش…</p>;
    }
    if (status === 'error') {
      return <p className="py-16 text-center text-sm text-nx-danger">{error}</p>;
    }
    if (status === 'unsupported' || !blob) {
      return (
        <div className="py-16 text-center">
          <p className="text-sm text-nx-navy dark:text-white">پیش‌نمایش این قالب در سیستم پشتیبانی نمی‌شود.</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-nx-mist">می‌توانید فایل اصلی را دانلود کنید.</p>
        </div>
      );
    }
    switch (kind) {
      case 'pdf':
        return <PdfPreview blob={blob} />;
      case 'image':
        return <ImagePreview blob={blob} fileName={source.file.name} />;
      case 'table':
        return <TablePreview blob={blob} />;
      case 'text':
        return <TextPreview blob={blob} />;
      case 'docx':
        return <DocxPreview blob={blob} />;
      case 'xlsx':
        return <XlsxPreview blob={blob} />;
      default:
        return null;
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      size="lg"
      className={fullscreen ? 'nx-dialog-studio' : 'nx-dialog-wide'}
      title={
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-bold">{source.file.name}</span>
          <span className="text-[10px] font-normal text-nx-muted dark:text-nx-mist">
            {kind === 'unsupported' ? 'قالب ناشناخته' : kind.toUpperCase()} · {formatBytes(source.file.sizeBytes)}
          </span>
        </span>
      }
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" icon={Download} onClick={download} disabled={!url}>
            دانلود فایل اصلی
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={fullscreen ? Minimize2 : Maximize2}
            onClick={() => setFullscreen((value) => !value)}
          >
            {fullscreen ? 'خروج از تمام‌صفحه' : 'تمام‌صفحه'}
          </Button>
          <Button variant="secondary" size="sm" onClick={onClose}>
            بستن
          </Button>
        </div>
      }
    >
        <div className={`min-h-0 overflow-hidden rounded-xl bg-slate-100 dark:bg-nx-navy-elevated ${fullscreen ? 'h-[70vh]' : 'h-[62vh]'}`}>
          {renderBody()}
        </div>
    </Dialog>
  );
}
