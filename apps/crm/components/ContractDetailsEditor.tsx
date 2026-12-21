'use client';
import React from 'react';
import { documentSectionHeading } from './DocumentPaper';

const input='w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-lcw-blue';
const label=(value:string)=>value.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/^./,s=>s.toUpperCase());
type Props={value:Record<string,unknown>;onChange:(value:Record<string,unknown>)=>void};
function Field({name,value,change}:{name:string;value:unknown;change:(next:unknown)=>void}){
 if(typeof value==='string')return <label className="block min-w-0 space-y-1"><span className="text-xs font-semibold text-slate-700">{label(name)}</span>{value.length>90?<textarea className={input} rows={3} value={value} onChange={e=>change(e.target.value)}/>:<input className={input} value={value} onChange={e=>change(e.target.value)}/>}</label>;
 if(typeof value==='number')return <label className="block space-y-1 text-xs font-semibold">{label(name)}<input className={input} type="number" min={0} value={value} onChange={e=>change(Number(e.target.value))}/></label>;
 if(Array.isArray(value)){
  if(value.every(v=>typeof v==='string'))return <label className="block space-y-1 text-xs font-semibold">{label(name)}<textarea className={input} rows={Math.min(Math.max(value.length,3),10)} value={value.join('\n')} onChange={e=>change(e.target.value.split('\n'))}/></label>;
  return <div className="space-y-3"><h4 className="font-semibold text-lcw-navy">{label(name)}</h4>{value.map((v,i)=><div key={i} className="rounded-md border border-slate-200 p-3"><Field name={'Item '+(i+1)} value={v} change={next=>change(value.map((old,j)=>i===j?next:old))}/></div>)}</div>;
 }
 if(value&&typeof value==='object')return <div className="grid gap-3 sm:grid-cols-2">{Object.entries(value as Record<string,unknown>).map(([key,v])=><Field key={key} name={key} value={v} change={next=>change({...value,[key]:next})}/>)}</div>;
 return null;
}
export function ContractDetailsEditor({value,onChange}:Props){
 return <section className="space-y-3"><h3 className={documentSectionHeading}>Works contract details</h3>
 <p className="text-sm text-slate-600">Complete project name and location, key department specifications, scope, payment percentages (100%), warranty and schedules. Recipient, totals, numbering and approval are taken from this document. Annexures for future handover and acceptance remain unsigned.</p>
 {Object.entries(value).map(([k,v])=><details key={k} className="rounded-lg border border-slate-300 bg-slate-50 p-3"><summary className="cursor-pointer font-semibold text-lcw-navy">{label(k)}</summary><div className="mt-3"><Field name={k} value={v} change={next=>onChange({...value,[k]:next})}/></div></details>)}</section>;
}
