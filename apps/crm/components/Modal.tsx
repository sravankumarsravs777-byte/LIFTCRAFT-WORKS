'use client';

import React, { useEffect } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

export function Modal({ open, title, onClose, children, wide = false }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleEscape);
    };
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-lcw-navy/60 p-0 sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lcw-dialog-title"
        className={"max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-slate-200 bg-lcw-white p-4 shadow-xl sm:max-h-[90vh] sm:rounded-xl sm:p-6 "+(wide?"max-w-7xl":"max-w-2xl")}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 id="lcw-dialog-title" className="pr-3 text-base font-bold text-lcw-navy sm:text-lg">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 rounded-md px-3 py-2 text-xs font-bold text-slate-500 hover:bg-lcw-bg hover:text-lcw-navy"
          >
            Close
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
