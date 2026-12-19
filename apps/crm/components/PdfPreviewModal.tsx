'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { authorizedFetch, apiResponseError } from '../modules/api-client';

interface PdfPreviewModalProps {
  open: boolean;
  title: string;
  fileName?: string;
  /** Either a GET endpoint path like /finance/invoices/123/pdf... */
  pdfPath?: string;
  /** ...or a POST payload sent to previewEndpoint (defaults to /documents/preview-pdf) */
  previewPayload?: Record<string, unknown>;
  previewEndpoint?: string;
  onClose: () => void;
  topLevel?: boolean;
}

export function PdfPreviewModal({
  open,
  title,
  fileName = 'document.pdf',
  pdfPath,
  previewPayload,
  previewEndpoint = '/documents/preview-pdf',
  onClose,
  topLevel = false,
}: PdfPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry,setRetry]=useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!open || (!pdfPath && !previewPayload)) {
      setBlobUrl(null);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      setBlobUrl(null);
      try {
        const options: RequestInit = previewPayload
          ? {
              method: 'POST',
              body: JSON.stringify(previewPayload),
            }
          : { method: 'GET' };

        const targetPath = previewPayload ? previewEndpoint : pdfPath!;
        const res = await authorizedFetch(targetPath, options);
        if (!res.ok) {
          throw new Error(await apiResponseError(res,'Unable to render PDF preview'));
        }
        const blob = await res.blob();
        if (!blob.size || !blob.type.includes('application/pdf')) throw new Error('Server did not return a PDF. Please retry.');
        createdUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setBlobUrl(createdUrl);
        } else {
          URL.revokeObjectURL(createdUrl);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'PDF preview failed');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [open, pdfPath, previewPayload, previewEndpoint, retry]);

  if (!open || typeof document === 'undefined') return null;

  function handleDownload() {
    if (!blobUrl) return;
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function handlePrint() {
    if (!blobUrl) return;
    try {
      const win = iframeRef.current?.contentWindow;
      if (win) {
        win.focus();
        win.print();
        return;
      }
    } catch {
      // Fallback to new tab print
    }
    const w = window.open(blobUrl, '_blank');
    w?.print();
  }

  const dialog = (
    <div role="dialog" aria-modal="true" aria-label={title} className={"fixed inset-0 flex items-center justify-center bg-slate-900/60 p-4 "+(topLevel?"z-[130]":"z-50")}>
      <div className="flex h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-lcw-navy px-4 py-3 text-white">
          <div>
            <h3 className="text-sm font-bold">{title}</h3>
            <p className="text-[11px] text-slate-300">
              A4 Portrait (210 × 297 mm) • Live Server-Generated PDF Preview
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {blobUrl && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                >
                  Print
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                >
                  Download PDF
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/30 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/10"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200 p-4">
          {loading && (
            <p className="text-sm font-semibold text-lcw-navy">
              Rendering A4 PDF Preview...
            </p>
          )}
          {error && (
            <div className="rounded-lg border border-red-300 bg-white p-4 text-xs font-semibold text-red-700">
              {error}<div className="mt-3 flex gap-2"><button type="button" onClick={()=>setRetry(n=>n+1)} className="rounded-lg bg-lcw-navy px-3 py-2 text-xs font-bold text-white">Retry preview</button><button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700">Back to quotation</button></div>
            </div>
          )}
          {!loading && !error && blobUrl && (
            <div className="h-full w-full max-w-[800px] overflow-hidden rounded-lg border border-slate-300 bg-white shadow-lg">
              <iframe
                ref={iframeRef}
                src={blobUrl}
                title={title}
                className="h-full w-full border-0"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
  return topLevel ? createPortal(dialog, document.body) : dialog;
}
