'use client';

import React from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export function Modal({ open, title, onClose, children }: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-3 sm:p-6">
      <div role="dialog" aria-label={title} aria-modal="true" className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-lg sm:p-6">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-lg font-semibold tracking-tight text-lcw-navy">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="min-h-9 rounded-md px-3 py-1 text-sm font-medium text-slate-500 hover:bg-lcw-bg hover:text-lcw-navy"
          >
            Close
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
