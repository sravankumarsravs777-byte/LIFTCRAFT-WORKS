'use client';
import React, {useState} from 'react';
import { freshQuoteLayout, quotationFieldSuggestions, visibleQuoteSections, type QuoteLayout, type QuoteSection, type QuoteField, type QuotePriceLine, computeQuotePrice } from '@lcw/shared';

const input='w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-lcw-navy focus:border-lcw-blue focus:outline-none focus:ring-1 focus:ring-lcw-blue';
const btn='rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-lcw-navy hover:border-lcw-blue disabled:opacity-40';
const newId=()=>crypto.randomUUID();
function move<T>(items:T[],from:number,to:number){const out=[...items];if(to<0||to>=out.length)return out;const [item]=out.splice(from,1);out.splice(to,0,item);return out;}
function count(s:QuoteSection){return s.include?s.fields.filter(f=>f.include&&f.value.trim()).length:0;}
export function QuotationConfiguration({layout,onChange}:{layout:QuoteLayout;onChange:(next:QuoteLayout)=>void}){
  const [activeId,setActiveId]=useState('elevator');
  const [manage,setManage]=useState(false);
  const section=layout.sections.find(s=>s.id===activeId)||layout.sections[0];
  const updateSection=(id:string,next:Partial<QuoteSection>)=>onChange({...layout,engineeringReviewed:false,sections:layout.sections.map(s=>s.id===id?{...s,...next}:s)});
  const updateField=(s:QuoteSection,id:string,next:Partial<QuoteField>)=>updateSection(s.id,{fields:s.fields.map(f=>f.id===id?{...f,...next}:f)});
  function addSection(){const id=newId();onChange({...layout,engineeringReviewed:false,sections:[...layout.sections,{id,title:'Custom section',include:true,fields:[{id:newId(),label:'Custom specification',value:'',include:true}]}]});setActiveId(id);setManage(true);}
  function addStandard(){const standard=freshQuoteLayout().sections, sections=layout.sections.map(s=>{const template=standard.find(t=>t.id===s.id);return template?{...s,fields:[...s.fields,...template.fields.filter(f=>!s.fields.some(x=>x.id===f.id)).slice(0,40-s.fields.length)]}:s;});onChange({...layout,engineeringReviewed:false,sections:[...sections,...standard.filter(s=>!sections.some(x=>x.id===s.id)).slice(0,16-sections.length)]});}
  const idx=section?layout.sections.indexOf(section):-1;
  return <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3"><div><h3 className="text-base font-bold text-lcw-navy">Configure quotation</h3><p className="text-xs text-slate-500">Tick to include. Select an option or type your own value.</p></div><button type="button" className={btn} onClick={addSection} disabled={layout.sections.length>=16}>+ Add section</button></div>
    <div className="grid min-w-0 xl:grid-cols-[minmax(138px,0.7fr)_minmax(0,2.3fr)]">
      <nav aria-label="Quotation sections" className="flex flex-wrap content-start gap-1 border-b border-slate-200 bg-slate-50 p-2 xl:flex-col xl:border-b-0 xl:border-r">
        {layout.sections.map(s=><button key={s.id} type="button" onClick={()=>{setActiveId(s.id);setManage(false)}} aria-pressed={section?.id===s.id} className={'flex items-center justify-between gap-2 rounded-lg px-2.5 py-2.5 text-left text-xs font-semibold transition-colors '+(s.id===section?.id?'bg-lcw-navy text-white':'text-slate-700 hover:bg-white')}><span>{s.title}</span><span className={'shrink-0 rounded px-1.5 py-0.5 text-[10px] '+(s.id===section?.id?'bg-white/15 text-white':'bg-white text-slate-500')}>{s.include?count(s):'Off'}</span></button>)}
        <div className="mt-1 flex flex-wrap gap-1 border-t border-slate-200 pt-2 xl:flex-col"><button type="button" className={btn} onClick={()=>onChange({...layout,engineeringReviewed:false,sections:layout.sections.map(s=>({...s,include:true,fields:s.fields.map(f=>({...f,include:true}))}))})}>Select all</button><button type="button" className={btn} onClick={()=>onChange({...layout,engineeringReviewed:false,sections:layout.sections.map(s=>({...s,include:false}))})}>Hide all</button><button type="button" className={btn} onClick={addStandard}>Add standard fields</button></div>
      </nav>
      {section?<div className="min-w-0 xl:max-h-[calc(94vh-250px)] xl:overflow-y-auto">
        <div className="flex flex-wrap items-center gap-2 bg-lcw-navy px-4 py-3 text-white"><h4 className="flex-1 text-sm font-bold">{section.title}</h4><label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={section.include} onChange={e=>updateSection(section.id,{include:e.target.checked})}/> Show section</label><button type="button" onClick={()=>setManage(v=>!v)} aria-expanded={manage} className="rounded border border-white/30 px-2 py-1 text-xs">{manage?'Done':'Edit section'}</button></div>
        {manage&&<div className="space-y-2 border-b border-slate-200 bg-slate-50 p-3"><input aria-label="Section name" maxLength={90} className={input} value={section.title} onChange={e=>updateSection(section.id,{title:e.target.value})}/><div className="flex flex-wrap gap-2"><button type="button" className={btn} disabled={idx===0} onClick={()=>onChange({...layout,sections:move(layout.sections,idx,idx-1)})}>Move up</button><button type="button" className={btn} disabled={idx===layout.sections.length-1} onClick={()=>onChange({...layout,sections:move(layout.sections,idx,idx+1)})}>Move down</button><button type="button" className={btn+' text-red-700'} onClick={()=>onChange({...layout,engineeringReviewed:false,sections:layout.sections.filter(s=>s.id!==section.id)})}>Remove section</button></div></div>}
        {['hoistway','components','elevator'].includes(section.id)&&<p className="mx-3 mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-slate-600">Reference options only. Enter site-specific dimensions, ratings and confirmed makes; no engineering sizes are prefilled.</p>}
        <div className="divide-y divide-slate-100 px-3">
          {section.fields.map((f,i)=>{
            const suggestions=quotationFieldSuggestions(section.id,f.id);
            return <div key={f.id} className={'grid gap-2 py-3 sm:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] '+(!section.include?'opacity-60':'')}>
              <div className="flex min-w-0 items-start gap-2">
                <input type="checkbox" className="mt-1.5 h-4 w-4 accent-sky-600" aria-label={'Show '+f.label+' in PDF'} checked={f.include} onChange={e=>updateField(section,f.id,{include:e.target.checked})}/>
                <div className="min-w-0 flex-1">{manage?<input className={input} maxLength={100} aria-label="Field name" value={f.label} onChange={e=>updateField(section,f.id,{label:e.target.value})}/>:<p className="pt-1 text-sm font-semibold text-lcw-navy">{f.label}</p>}
                {manage&&<div className="mt-1 flex flex-wrap gap-1"><button type="button" className={btn} onClick={()=>updateSection(section.id,{fields:move(section.fields,i,i-1)})} disabled={i===0} aria-label={'Move '+f.label+' up'}>↑</button><button type="button" className={btn} onClick={()=>updateSection(section.id,{fields:move(section.fields,i,i+1)})} disabled={i===section.fields.length-1} aria-label={'Move '+f.label+' down'}>↓</button><button type="button" className={btn} onClick={()=>updateSection(section.id,{fields:section.fields.filter(v=>v.id!==f.id)})} aria-label={'Remove '+f.label}>×</button></div>}</div>
              </div>
              <div className="min-w-0 space-y-1.5">
                {suggestions.length>0&&<select aria-label={'Suggestions for '+f.label} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700" value={suggestions.includes(f.value)?f.value:''} onChange={e=>{if(e.target.value)updateField(section,f.id,{value:e.target.value});}}><option value="">Select suggestion (optional)</option>{suggestions.map(v=><option key={v} value={v}>{v}</option>)}</select>}
                <textarea className={input+' min-h-[40px] resize-y'} rows={1} aria-label={f.label+' value'} maxLength={600} value={f.value} placeholder="Enter or edit value manually" onChange={e=>updateField(section,f.id,{value:e.target.value})}/>
              </div>
            </div>;
          })}
        </div>
        <div className="space-y-3 border-t border-slate-200 p-3"><button type="button" className={btn+' border-lcw-blue text-lcw-blue'} disabled={section.fields.length>=40} onClick={()=>{updateSection(section.id,{fields:[...section.fields,{id:newId(),label:'Custom specification',value:'',include:true}]});setManage(true);}}>+ Add custom field</button>
        {section.id==='safety'&&<label className="flex gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900"><input type="checkbox" checked={layout.engineeringReviewed} onChange={e=>onChange({...layout,engineeringReviewed:e.target.checked})}/> Applicable safety systems and project-specific engineering specifications have been reviewed by a qualified person.</label>}</div>
      </div>:<div className="p-4 text-sm text-slate-500">Add a section to begin.</div>}
    </div>
  </div>;
}

export function QuotationPricingMode({layout,onChange}:{layout:QuoteLayout;onChange:(next:QuoteLayout)=>void}){
 return <fieldset className="rounded-xl border border-slate-200 bg-white p-4"><legend className="px-1 text-sm font-bold text-lcw-navy">PDF pricing</legend><div className="grid gap-2 sm:grid-cols-3">{([{value:'itemized',label:'Itemized'},{value:'total',label:'Total only'},{value:'technical',label:'No prices'}] as const).map(mode=><label key={mode.value} className={'flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-xs font-semibold '+(layout.pricingMode===mode.value?'border-lcw-blue bg-sky-50 text-lcw-navy':'border-slate-200 text-slate-600')}><input type="radio" name="pricing-mode" checked={layout.pricingMode===mode.value} onChange={()=>onChange({...layout,pricingMode:mode.value})}/>{mode.label}</label>)}</div></fieldset>;
}

export function QuotationPdfSettings({layout,onChange,onSaveCompany,canManageCompany}:{layout:QuoteLayout;onChange:(next:QuoteLayout)=>void;onSaveCompany:()=>void;canManageCompany:boolean}){
 return <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4">
   <h3 className="font-bold text-lcw-navy">Final PDF settings</h3>
   <div className="grid gap-2 sm:grid-cols-3">{([['includeScope','Project scope'],['includeTerms','Terms & conditions'],['includeSignature','Signature space']] as const).map(([key,label])=><label key={key} className="flex items-center gap-2 rounded-lg border border-slate-200 p-3 text-xs font-semibold"><input type="checkbox" checked={layout[key]} onChange={e=>onChange({...layout,[key]:e.target.checked})}/>{label}</label>)}</div>
   <div className="rounded-lg border border-slate-200 p-3 space-y-2"><label className="flex items-center gap-2 text-sm font-semibold text-lcw-navy"><input type="checkbox" checked={layout.includeCustomerContact??false} onChange={e=>onChange({...layout,includeCustomerContact:e.target.checked})}/> Show customer phone & email</label><label className="flex items-center gap-2 text-sm font-semibold text-lcw-navy"><input type="checkbox" checked={layout.illustration?.include??false} onChange={e=>onChange({...layout,illustration:{include:e.target.checked,caption:layout.illustration?.caption??'Illustrative elevator image - final design as selected'}})}/> Include illustrative lift image</label>{layout.illustration?.include&&<div className="grid gap-3 sm:grid-cols-[120px_1fr]"><img src="/images/hero-elevator.jpg" alt="Optional LCW elevator illustration" className="h-20 w-full rounded-lg object-cover"/><label className="text-xs font-medium">Image caption<input className={input+' mt-1'} maxLength={180} value={layout.illustration.caption} onChange={e=>onChange({...layout,illustration:{include:true,caption:e.target.value}})}/></label></div>}</div>
   <div className="flex items-center gap-3 rounded-lg bg-slate-50 p-3"><img src="/brand/lcw-logo-horizontal.png" alt="LiftCraft Works original logo" className="h-12 max-w-[45%] object-contain"/><div><p className="font-semibold text-lcw-navy">LCW branded A4</p><p className="text-xs text-slate-500">Original logo, blue proposal panels, subtle watermark and optional image.</p></div></div>
   <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer text-sm font-bold">Company details</summary><div className="mt-3 grid gap-2 sm:grid-cols-2">{([['name','Company name',75],['website','Website',60],['email','Email',70],['phone','Phone',30],['address','Registered address',260],['gstin','GSTIN',30]] as const).map(([key,label,max])=><label key={key} className="text-xs font-medium">{label}<input className={input+' mt-1'} value={layout.company[key]} maxLength={max} onChange={e=>onChange({...layout,company:{...layout.company,[key]:e.target.value}})}/></label>)}</div>{canManageCompany&&<button type="button" onClick={onSaveCompany} className={btn+' mt-3'}>Save as company default</button>}<p className="mt-2 text-xs text-slate-500">Use confirmed company registration and contact details only.</p></details>
 </div>;
}

export function QuotationLivePreview({layout,title,customer,scope,terms,items,discount,gst,validUntil}:{layout:QuoteLayout;title:string;customer:string;scope:string;terms:string;items:QuotePriceLine[];discount:number;gst:number;validUntil:string}){
 const price=computeQuotePrice(items,discount,gst);
 const money=(v:number)=>'₹'+v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
 const selected=visibleQuoteSections(layout);
 return <aside className="min-w-0 self-start rounded-2xl border border-slate-200 bg-slate-100 p-3 lg:sticky lg:top-[76px]">
  <div className="mb-3 flex items-center justify-between text-xs font-semibold text-slate-600"><span>Live PDF preview</span><span>A4 · Draft</span></div>
  <article className="relative isolate min-h-[480px] overflow-hidden break-words rounded bg-white px-5 pb-5 pt-4 text-xs shadow-sm">
   <img aria-hidden="true" alt="" src="/brand/lcw-logo-horizontal.png" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-[72%] -translate-x-1/2 -translate-y-1/2 opacity-[0.055]"/>
   <div className="mb-3 h-1 rounded bg-lcw-navy"/>
   <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-200 pb-3"><img className="h-12 w-auto max-w-[55%] object-contain" src="/brand/lcw-logo-horizontal.png" alt={layout.company.name}/><span className="rounded bg-lcw-navy px-3 py-3 text-white font-bold tracking-wide">DRAFT QUOTATION</span></div>
   <h3 className="mt-4 text-lg font-bold leading-snug text-lcw-navy">{title||'Quotation title'}</h3>
   <div className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1"><span className="text-slate-500">Prepared for</span><span className="font-medium">{customer||'Select customer'}</span>{validUntil&&<><span className="text-slate-500">Valid until</span><span>{validUntil}</span></>}</div>
   {layout.company.address&&<p className="mt-2 text-slate-600">{layout.company.address}</p>}{layout.company.gstin&&<p className="text-slate-600">GSTIN: {layout.company.gstin}</p>}
   {layout.includeScope&&scope.trim()&&<p className="mt-3 whitespace-pre-wrap text-slate-700">{scope}</p>}
   {layout.illustration?.include&&<figure className="mt-3 overflow-hidden rounded-lg border border-slate-200"><img src="/images/hero-elevator.jpg" alt="LCW elevator illustration" className="w-full max-h-40 object-cover"/>{layout.illustration.caption.trim()&&<figcaption className="px-2 py-1 text-[10px] text-slate-500">{layout.illustration.caption}</figcaption>}</figure>}
   {selected.map(s=><section key={s.id} className="mt-4"><h4 className="rounded-sm border-l-4 border-lcw-blue bg-sky-100 px-2 py-1.5 font-bold text-lcw-navy">{s.title}</h4><dl>{s.fields.map(f=><div key={f.id} className="grid grid-cols-[40%_1fr] gap-2 border-b border-slate-200/80 px-1 py-1.5 odd:bg-slate-50/70"><dt className="font-medium text-slate-600">{f.label}</dt><dd className="whitespace-pre-wrap text-lcw-navy">{f.value}</dd></div>)}</dl></section>)}
   {layout.pricingMode!=='technical'&&<section className="mt-4"><h4 className="rounded-sm border-l-4 border-lcw-blue bg-sky-100 px-2 py-1.5 font-bold text-lcw-navy">Commercial offer</h4>{layout.pricingMode==='itemized'&&price.items.filter(i=>i.description.trim()).map((i,index)=><div key={index} className="flex justify-between gap-2 border-b border-slate-200/80 py-1.5"><span>{i.description} · {i.quantity} {i.unit}</span><span className="shrink-0">{money(i.lineTotal)}</span></div>)}<div className="mt-2 flex justify-between"><span>Subtotal</span><span>{money(price.subtotal)}</span></div>{price.discountAmount>0&&<div className="flex justify-between"><span>Discount</span><span>- {money(price.discountAmount)}</span></div>}<div className="flex justify-between"><span>GST ({gst}%)</span><span>{money(price.gstAmount)}</span></div><div className="mt-2 flex justify-between rounded-lg bg-lcw-navy p-3 font-bold text-white"><span>Grand total</span><span>{money(price.grandTotal)}</span></div></section>}
   {layout.includeTerms&&terms.trim()&&<section className="mt-4"><h4 className="font-bold text-lcw-navy">Terms & conditions</h4><p className="mt-1 whitespace-pre-wrap">{terms}</p></section>}
   {layout.includeSignature&&<div className="mt-8 grid grid-cols-2 gap-4 text-[10px] text-slate-500"><div className="border-t border-slate-300 pt-1">Client acceptance</div><div className="border-t border-slate-300 pt-1">LCW authorized signatory</div></div>}
   <p className="mt-4 text-[10px] text-slate-500">Draft — subject to authorized review.</p>
   <footer className="mt-5 border-t border-slate-200 pt-2 text-[10px] text-slate-500">{[layout.company.phone,layout.company.email,layout.company.website].filter(Boolean).join(' · ')}</footer>
  </article>
 </aside>;
}
