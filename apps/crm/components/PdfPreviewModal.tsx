'use client';

import React, { useEffect, useRef, useState } from 'react';
import { fetchApi, getStoredTokens } from '../modules/api-client';

interface PdfPreviewModalProps {
  open: boolean;
  title: string;
  fileName?: string;
  /** Either a GET endpoint path like /finance/invoices/123/pdf... */
  pdfPath?: string;
  /** ...or a POST payload sent to /documents/preview-pdf for unsaved drafts */
  previewPayload?: Record<string, unknown>;
  onClose: () => void;
}

export function PdfPreviewModal({
  open,
  title,
  fileName = 'document.pdf',
  pdfPath,
  previewPayload,
  onClose,
}: PdfPreviewModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      try {
        const { accessToken } = getStoredTokens();
        const headers = new Headers();
        if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
        const options: RequestInit = previewPayload
          ? {
              method: 'POST',
              headers: (() => {
                headers.set('Content-Type', 'application/json');
                return headers;
              })(),
              body: JSON.stringify(previewPayload),
            }
          : { method: 'GET', headers };

        const targetPath = previewPayload ? '/documents/preview-pdf' : pdfPath!;
        const res = await fetchApi(targetPath, options);
        if (!res.ok) {
          throw new Error(`Unable to render PDF preview (${res.status})`);
        }
        const blob = await res.blob();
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
  }, [open, pdfPath, previewPayload]);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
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
              {error}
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
}
