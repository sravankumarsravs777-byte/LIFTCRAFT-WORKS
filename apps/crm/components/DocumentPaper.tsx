'use client';

import React from 'react';

export function editorDivision(value?: string) {
  const division=(value||'').toUpperCase();
  if(division.includes('CCTV')||division.includes('SECURITY'))return 'CCTV & SECURITY SYSTEMS';
  if(division.includes('ELECTRICAL'))return 'ELECTRICAL SERVICES';
  if(division.includes('LIFT')||division.includes('ELEVATOR'))return 'ELEVATOR SOLUTIONS';
  return 'ELEVATORS • SECURITY • ELECTRICAL';
}
/** The document itself is the creation form, not a second PDF preview. */
export function DocumentEditorFrame({ title, division, children, subtitle }: { title:string; division?:string; children:React.ReactNode; subtitle?:string }) {
 return <section className="relative isolate mx-auto w-full max-w-[1080px] min-w-0 bg-white px-3 py-5 shadow-sm ring-1 ring-slate-200 sm:px-8 sm:py-8 lg:px-12">
   <img src="/brand/lcw-logo-horizontal.png" aria-hidden="true" alt="" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-[65%] -translate-x-1/2 -translate-y-1/2 opacity-[0.045]"/>
   <header className="mb-6 grid grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] items-center gap-3 border-b-[3px] border-[#0c3055] pb-4">
    <div className="min-w-0"><img src="/brand/lcw-logo-horizontal.png" alt="LiftCraft Works logo" className="mb-2 h-9 max-w-full object-contain object-left"/><div className="break-words text-base font-extrabold leading-tight text-[#0c3055] sm:text-2xl">LIFTCRAFT WORKS (LCW)</div><div className="mt-1 break-words text-[10px] font-bold tracking-wider text-[#1383ab] sm:text-xs">{editorDivision(division)}</div><p className="mt-1 text-[10px] text-slate-600 sm:text-xs">Sales • Installation • Modernization • Service & AMC</p></div>
    <div className="min-w-0 bg-[#0c3055] px-3 py-4 text-right text-white sm:px-5"><h2 className="break-words text-sm font-extrabold uppercase leading-tight sm:text-xl">{title}</h2>{subtitle&&<p className="mt-1 break-words text-[10px] text-sky-100 sm:text-xs">{subtitle}</p>}</div>
   </header>
   <div className="min-w-0 space-y-5">{children}</div>
   <div className="mt-7 bg-[#0c3055] px-4 py-3 text-xs leading-relaxed text-white"><div className="font-bold text-sky-100">LIFTCRAFT WORKS (LCW) — {editorDivision(division)}</div><div>Hyderabad, Telangana, India</div><div className="break-words">+91 9440409484 | contact@liftcraftworks.in | liftcraftworks.in</div><div className="font-bold">AMC SERVICE | 24/7 RESPONSE</div></div>
   <footer className="mt-5 flex flex-wrap items-center justify-between gap-1 border-t border-slate-300 pt-2 text-[11px] text-slate-500"><span>LiftCraft Works (LCW) — {title}</span><span>Document editor</span></footer>
 </section>;
}
export const documentSectionHeading='border-l-[3px] border-[#0c3055] bg-[#dceefa] px-3 py-2.5 text-sm font-bold text-[#0c3055] sm:text-base';
