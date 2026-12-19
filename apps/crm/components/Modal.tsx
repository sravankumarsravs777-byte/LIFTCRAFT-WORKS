'use client';

import React from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}

export function Modal({ open, title, onClose, children, wide = false }: ModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-lcw-navy/60 p-4">
      <div className={"max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-200 bg-lcw-white p-4 sm:p-6 shadow-xl " + (wide ? "max-w-7xl" : "max-w-2xl")}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="text-lg font-bold text-lcw-navy">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2.5 py-1 text-xs font-bold text-slate-500 hover:bg-lcw-bg hover:text-lcw-navy"
          >
            Close
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
