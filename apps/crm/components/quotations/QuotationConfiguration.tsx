'use client';
import React from 'react';
import { QUOTE_OPTIONS, visibleQuoteSections, type QuoteLayout, type QuoteSection, type QuoteField, type QuotePriceLine, computeQuotePrice } from '@lcw/shared';

const input='w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none';
const btn='rounded-md border border-slate-200 px-2 py-1.5 text-xs font-semibold text-lcw-navy hover:bg-slate-100 disabled:opacity-40';
const options=(section:QuoteSection,field:QuoteField)=>QUOTE_OPTIONS[field.id] || (section.id==='safety'?QUOTE_OPTIONS.feature:[]);
const newId=()=>crypto.randomUUID();
function move<T>(items:T[],from:number,to:number){const out=[...items];if(to<0||to>=out.length)return out;const [item]=out.splice(from,1);out.splice(to,0,item);return out;}
export function QuotationConfiguration({layout,onChange,onSaveCompany,canManageCompany}:{layout:QuoteLayout;onChange:(next:QuoteLayout)=>void;onSaveCompany:()=>void;canManageCompany:boolean}){
  const updateSection=(id:string,next:Partial<QuoteSection>)=>onChange({...layout,engineeringReviewed:false,sections:layout.sections.map(s=>s.id===id?{...s,...next}:s)});
  const updateField=(section:QuoteSection,id:string,next:Partial<QuoteField>)=>updateSection(section.id,{fields:section.fields.map(f=>f.id===id?{...f,...next}:f)});
  return <div className="space-y-3">
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-lcw-navy">Quotation content</h3><button type="button" className={btn} onClick={()=>onChange({...layout,sections:[...layout.sections,{id:newId(),title:'Custom section',include:true,fields:[{id:newId(),label:'Custom specification',value:'',include:true}]}]})} disabled={layout.sections.length>=16}>+ Section</button></div>
      <p className="mb-2 mt-1 text-xs text-slate-500">Choose a suggestion or enter your own text. Only checked, non-empty fields appear in the PDF.</p>
      <div className="flex flex-wrap gap-2 pb-2"><button type="button" className={btn} onClick={()=>onChange({...layout,sections:layout.sections.map(s=>({...s,include:true,fields:s.fields.map(f=>({...f,include:true}))}))})}>Select all</button><button type="button" className={btn} onClick={()=>onChange({...layout,sections:layout.sections.map(s=>({...s,include:false}))})}>Hide all sections</button></div>
      {layout.sections.map((s,index)=><details key={s.id} className="mb-2 rounded-lg border border-slate-200">
        <summary className="cursor-pointer bg-slate-50 px-3 py-2 text-sm font-semibold text-lcw-navy">
          {s.title} <span className="ml-1 text-xs font-normal text-slate-500">{s.include?s.fields.filter(f=>f.include&&f.value.trim()).length+' selected':'Hidden'}</span>
        </summary>
        <div className="space-y-2 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs font-medium"><input type="checkbox" checked={s.include} onChange={e=>updateSection(s.id,{include:e.target.checked})}/> Include section</label>
            <input aria-label="Section name" maxLength={90} required className={input+' flex-1'} value={s.title} onChange={e=>updateSection(s.id,{title:e.target.value})}/>
            <button type="button" className={btn} disabled={index===0} onClick={()=>onChange({...layout,sections:move(layout.sections,index,index-1)})} aria-label="Move section up">↑</button>
            <button type="button" className={btn} disabled={index===layout.sections.length-1} onClick={()=>onChange({...layout,sections:move(layout.sections,index,index+1)})} aria-label="Move section down">↓</button>
            <button type="button" className={btn} onClick={()=>onChange({...layout,sections:layout.sections.filter(v=>v.id!==s.id)})}>Remove</button>
          </div>
          <div className="space-y-2">
            {s.fields.map((f,i)=><div key={f.id} className="grid grid-cols-[auto_1fr_1.4fr_auto] items-start gap-1.5">
              <input type="checkbox" className="mt-3" aria-label={'Show '+f.label+' in PDF'} checked={f.include} onChange={e=>updateField(s,f.id,{include:e.target.checked})}/>
              <input className={input} required maxLength={100} aria-label="Field name" value={f.label} onChange={e=>updateField(s,f.id,{label:e.target.value})}/>
              <div className="min-w-0"><textarea className={input+' min-h-[38px] resize-y'} rows={1} aria-label={f.label+' value'} maxLength={600} value={f.value} placeholder="Type value" onChange={e=>updateField(s,f.id,{value:e.target.value})}/>
                {options(s,f).length>0&&<select aria-label={'Suggestions for '+f.label} className="mt-1 w-full rounded border border-slate-200 p-1 text-xs text-slate-600" value="" onChange={e=>{if(e.target.value)updateField(s,f.id,{value:e.target.value});}}><option value="">Choose suggestion</option>{options(s,f).map(v=><option key={v} value={v}>{v}</option>)}</select>}
              </div>
              <div className="flex flex-col gap-1"><button type="button" className={btn} onClick={()=>updateSection(s.id,{fields:move(s.fields,i,i-1)})} disabled={i===0} aria-label={'Move '+f.label+' up'}>↑</button><button type="button" className={btn} onClick={()=>updateSection(s.id,{fields:s.fields.filter(v=>v.id!==f.id)})} aria-label={'Remove '+f.label}>×</button></div>
            </div>)}
          </div>
          <button type="button" className={btn} disabled={s.fields.length>=40} onClick={()=>updateSection(s.id,{fields:[...s.fields,{id:newId(),label:'Custom specification',value:'',include:true}]})}>+ Add field</button>
          {s.id==='safety'&&<label className="flex gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><input type="checkbox" checked={layout.engineeringReviewed} onChange={e=>onChange({...layout,engineeringReviewed:e.target.checked})}/> Applicable safety systems and project-specific engineering specifications have been reviewed by a qualified person.</label>}
        </div>
      </details>)}
    </div>
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="font-bold text-lcw-navy">PDF settings</h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">{([{value:'itemized',label:'Itemized prices'},{value:'total',label:'Total only'},{value:'technical',label:'No prices'}] as const).map(mode=><label key={mode.value} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs"><input type="radio" checked={layout.pricingMode===mode.value} onChange={()=>onChange({...layout,pricingMode:mode.value})}/>{mode.label}</label>)}</div>
      <div className="flex flex-wrap gap-3 text-xs">{([['includeScope','Project scope'],['includeTerms','Terms & conditions'],['includeSignature','Signature space']] as const).map(([key,label])=><label key={key} className="flex items-center gap-1.5"><input type="checkbox" checked={layout[key]} onChange={e=>onChange({...layout,[key]:e.target.checked})}/>{label}</label>)}</div>
      <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-bold">Company details</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">{([['name','Company name',75],['website','Website',60],['email','Email',70],['phone','Phone',30],['address','Registered address',260],['gstin','GSTIN',30]] as const).map(([key,label,max])=><label key={key} className="text-xs font-medium">{label}<input className={input+' mt-1'} value={layout.company[key]} required={key==='name'} maxLength={max} onChange={e=>onChange({...layout,company:{...layout.company,[key]:e.target.value}})}/></label>)}</div>{canManageCompany&&<button type="button" onClick={onSaveCompany} className={btn+' mt-3'}>Save as company default</button>}<p className="mt-2 text-xs text-slate-500">Enter only confirmed registration and contact details. They are saved with this quotation.</p></details>
    </div>
  </div>;
}
export function QuotationLivePreview({layout,title,customer,scope,terms,items,discount,gst,validUntil}:{layout:QuoteLayout;title:string;customer:string;scope:string;terms:string;items:QuotePriceLine[];discount:number;gst:number;validUntil:string}){
  const price=computeQuotePrice(items,discount,gst);
  const money=(v:number)=>'₹'+v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
  return <aside className="min-w-0 self-start rounded-xl bg-slate-100 p-3 lg:sticky lg:top-0">
    <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-600"><span>Live PDF layout</span><span>A4 • Draft</span></div>
    <article className="min-h-[460px] break-words rounded-sm bg-white p-5 text-xs shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3"><img className="h-12 w-auto max-w-[58%] object-contain" src="/brand/lcw-logo-horizontal.png" alt={layout.company.name}/><span className="font-bold tracking-wide text-lcw-blue">QUOTATION</span></div>
      <h3 className="mt-4 text-lg font-bold text-lcw-navy">{title||'Quotation title'}</h3>
      <p className="mt-1 text-slate-600">{customer||'Select customer'}{validUntil&&' • Valid until '+validUntil}</p>
      {layout.company.address&&<p className="mt-2">{layout.company.address}</p>}{layout.company.gstin&&<p>GSTIN: {layout.company.gstin}</p>}
      {layout.includeScope&&scope.trim()&&<p className="mt-3 whitespace-pre-wrap">{scope}</p>}
      {visibleQuoteSections(layout).map(s=><section key={s.id} className="mt-4"><h4 className="border-b border-slate-200 pb-1 font-bold text-lcw-blue">{s.title}</h4><dl>{s.fields.map(f=><div key={f.id} className="grid grid-cols-[40%_1fr] gap-2 border-b border-slate-100 py-1.5"><dt className="text-slate-600">{f.label}</dt><dd className="whitespace-pre-wrap font-medium">{f.value}</dd></div>)}</dl></section>)}
      {layout.pricingMode!=='technical'&&<section className="mt-4"><h4 className="border-b border-slate-200 pb-1 font-bold text-lcw-blue">Commercial offer</h4>{layout.pricingMode==='itemized'&&price.items.filter(i=>i.description.trim()).map((i,index)=><div key={index} className="flex justify-between gap-2 border-b border-slate-100 py-1.5"><span>{i.description} · {i.quantity} {i.unit}</span><span>{money(i.lineTotal)}</span></div>)}<div className="mt-2 flex justify-between"><span>Subtotal</span><span>{money(price.subtotal)}</span></div>{price.discountAmount>0&&<div className="flex justify-between"><span>Discount</span><span>- {money(price.discountAmount)}</span></div>}<div className="flex justify-between"><span>GST ({gst}%)</span><span>{money(price.gstAmount)}</span></div><div className="mt-2 flex justify-between rounded bg-sky-50 p-3 font-bold text-lcw-navy"><span>Total</span><span>{money(price.grandTotal)}</span></div></section>}
      {layout.includeTerms&&terms.trim()&&<section className="mt-4"><h4 className="font-bold text-lcw-blue">Terms & conditions</h4><p className="mt-1 whitespace-pre-wrap">{terms}</p></section>}
      <p className="mt-4 text-[10px] text-slate-500">Draft — subject to authorized review.</p>
      <footer className="mt-5 border-t border-slate-200 pt-2 text-[10px] text-slate-500">{[layout.company.phone,layout.company.email,layout.company.website].filter(Boolean).join(' · ')}</footer>
    </article>
  </aside>;
}
