'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { authorizedFetch, formatPdfErrorResponse } from '../modules/api-client';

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
}

export function PdfPreviewModal({
  open,
  title,
  fileName = 'document.pdf',
  pdfPath,
  previewPayload,
  previewEndpoint = '/documents/preview-pdf',
  onClose,
}: PdfPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  const serializedPayload = useMemo(
    () => (previewPayload ? JSON.stringify(previewPayload) : null),
    [previewPayload],
  );

  function revokeActiveBlobUrl() {
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  }

  useEffect(() => {
    if (!open || (!pdfPath && !serializedPayload)) {
      revokeActiveBlobUrl();
      setBlobUrl(null);
      setError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadPdf() {
      setLoading(true);
      setError(null);
      revokeActiveBlobUrl();
      setBlobUrl(null);
      try {
        const options: RequestInit = serializedPayload
          ? {
              method: 'POST',
              body: serializedPayload,
            }
          : { method: 'GET' };

        const targetPath = serializedPayload ? previewEndpoint : pdfPath!;
        const res = await authorizedFetch(targetPath, options);
        if (!res.ok) {
          const text = await res.text().catch(() => '');
          throw new Error(formatPdfErrorResponse(res.status, text));
        }

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        if (contentType && !contentType.includes('application/pdf')) {
          throw new Error(
            `Unexpected server response type (${contentType}). Expected a valid PDF file.`,
          );
        }

        const blob = await res.blob();
        if (blob.size === 0) {
          throw new Error('Server returned an empty PDF document.');
        }
        const header = await blob.slice(0, 5).text();
        if (header !== '%PDF-') {
          throw new Error(
            'Server returned an invalid PDF payload that could not be opened.',
          );
        }

        const createdUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          activeUrlRef.current = createdUrl;
          setBlobUrl(createdUrl);
        } else {
          URL.revokeObjectURL(createdUrl);
        }
      } catch (err) {
        if (!cancelled) {
          const message =
            err instanceof Error
              ? err.message
              : 'Network error while fetching PDF preview.';
          setError(
            message === 'Failed to fetch'
              ? 'Network failure while loading PDF preview. Check connection and retry.'
              : message,
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
      revokeActiveBlobUrl();
    };
  }, [open, pdfPath, serializedPayload, previewEndpoint, retryCount]);

  if (!open) return null;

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-lcw-navy px-4 py-3 text-white">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold">{title}</h3>
            <p className="text-[11px] text-slate-300">
              A4 Portrait (210 × 297 mm) • Live Server-Generated PDF Preview
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {blobUrl && !loading && !error && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="rounded-lg bg-white/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/25"
                >
                  Print PDF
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

        <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-200 p-2 sm:p-4">
          {loading && (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-300 bg-white px-6 py-5 shadow-sm">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-lcw-blue border-t-transparent" />
              <p className="text-sm font-semibold text-lcw-navy">
                Rendering A4 PDF Preview...
              </p>
            </div>
          )}
          {!loading && error && (
            <div className="max-w-lg rounded-xl border border-slate-300 bg-white p-5 text-center shadow-sm">
              <p className="text-sm font-bold text-lcw-navy">
                Unable to display PDF preview
              </p>
              <p className="mt-1.5 text-xs font-medium text-slate-700">{error}</p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRetryCount((c) => c + 1)}
                  className="rounded-lg bg-lcw-blue px-4 py-1.5 text-xs font-bold text-white hover:opacity-90"
                >
                  Retry Preview
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-300 px-4 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Close
                </button>
              </div>
            </div>
          )}
          {!loading && !error && blobUrl && (
            <div className="h-full w-full max-w-[820px] overflow-hidden rounded-lg border border-slate-300 bg-white shadow-lg">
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
}
