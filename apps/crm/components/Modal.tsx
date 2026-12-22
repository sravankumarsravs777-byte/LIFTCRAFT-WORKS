'use client';

import React from 'react';
import { createPortal } from 'react-dom';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

export function Modal({ open, title, onClose, children, wide = false }: ModalProps) {
  if (!open || typeof document==='undefined') return null;

  const dialog=(
    <div role="dialog" aria-modal="true" aria-label={title} className={'fixed inset-0 flex items-center justify-center bg-lcw-navy/60 p-2 sm:p-4 '+(wide?'z-[120]':'z-50')}>
      <div className={wide?'flex h-[94vh] w-full max-w-[1480px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-lcw-white shadow-xl':'max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-lcw-white p-4 sm:p-6 shadow-xl'}>
        <div className={'flex shrink-0 items-center justify-between border-b border-slate-200 '+(wide?'px-4 py-3 sm:px-6':'pb-3')}>
          <h3 className="text-lg font-bold text-lcw-navy">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-lcw-bg hover:text-lcw-navy">Close</button>
        </div>
        <div className={wide?'min-h-0 flex-1 overflow-y-auto p-3 sm:p-4':'mt-4'}>{children}</div>
      </div>
    </div>
  );
  // Escape the CRM shell's stacking context for the full-width quotation workspace.
  return wide?createPortal(dialog,document.body):dialog;
}
