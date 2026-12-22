'use client';

import {useSearchParams} from 'next/navigation';
import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  BusinessDivision,
  ELEVATOR_QUOTATION_PRESETS,
  buildElevatorPresetQuotation,
  studioAllowedDivisions,
  QuotationItemType,
  QuotationStatus,
  freshQuoteLayout,
  computeQuotePrice,
  normalizeIndianMobile,
  visibleQuoteSections,
  type ElevatorQuotationPresetKey,
  type QuoteLayout,
  type QuoteCompany,
} from '@lcw/shared';
import { QuotationConfiguration, QuotationPricingMode, QuotationPdfSettings } from '../../components/quotations/QuotationConfiguration';
import { DocumentEditorFrame, documentSectionHeading } from '../../components/DocumentPaper';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, authorizedFetch, apiResponseError, downloadApiFile, fetchPaginated } from '../../modules/api-client';

interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
  division: BusinessDivision;
}

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
}

interface QuotationLineItem {
  itemType: QuotationItemType;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
}

interface QuotationRecord {
  _id: string;
  quotationCode: string;
  version: number;
  title: string;
  division: BusinessDivision;
  status: QuotationStatus;
  subtotal: number;
  discountPercent: number;
  discountAmount: number;
  taxableAmount: number;
  gstRatePercent: number;
  gstAmount: number;
  grandTotal: number;
  serviceSubtotal: number;
  materialSubtotal: number;
  labourSubtotal: number;
  notes?: string;
  layout?: QuoteLayout;
  projectDescription?: string;
  termsAndConditions?: string;
  validUntil?: string;
  rejectionReason?: string;
  customerId?: CustomerOption;
  projectId?: { _id: string; projectCode: string; title: string };
  items: QuotationLineItem[];
  history?: Array<{
    action: string;
    version: number;
    grandTotal: number;
    note?: string;
    recordedAt: string;
    actorUserId?: { fullName: string };
  }>;
  createdAt: string;
}

interface DraftLine {
  itemType: QuotationItemType;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

function QuotationsContent() {
  const { user, hasPermission } = useAuth();
  const params=useSearchParams(),requested=params.get('division') as BusinessDivision;
  const allowed=user?studioAllowedDivisions(user):[];
  const defaultDivision=allowed.includes(requested)?requested:allowed[0]||BusinessDivision.LIFTS_ELEVATORS;
  const quotationsTable = useServerTable<
    QuotationRecord,
    { status: string; division: string }
  >({
    endpoint: '/quotations',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '', division: Object.values(BusinessDivision).includes(requested)?requested:'' },
  });
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const error = quotationsTable.error;
  const setError = quotationsTable.setError;
  const loadData = quotationsTable.reload;

  const [createOpen, setCreateOpen] = useState(false);
  const [step,setStep]=useState(0);
  const stages=['Customer','Specifications','Pricing','PDF'];
  const stepNav=useRef<HTMLElement>(null);
  useEffect(()=>{if(createOpen)stepNav.current?.scrollIntoView({block:'start',behavior:'auto'});},[step,createOpen]);

  useEffect(() => {
    if (
      new URLSearchParams(window.location.search).get('new') === '1' &&
      hasPermission('quotations.write')
    ) {
      setCreateOpen(true);
    }
  }, [hasPermission]);
  const [selected, setSelected] = useState<QuotationRecord | null>(null);
  const [previewDoc, setPreviewDoc] = useState<QuotationRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [customerMode, setCustomerMode] = useState<'existing' | 'new'>('existing');
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [newCustName, setNewCustName] = useState('');
  const [newCustCompany, setNewCustCompany] = useState('');
  const [newCustMobile, setNewCustMobile] = useState('');
  const [newCustGst, setNewCustGst] = useState('');
  const [newCustEmail,setNewCustEmail]=useState('');
  const [newCustAddress,setNewCustAddress]=useState('');
  const [title, setTitle] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [division, setDivision] = useState<BusinessDivision>(
    defaultDivision,
  );
  const [discountPercent, setDiscountPercent] = useState('0');
  const [gstRatePercent, setGstRatePercent] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState(
    '',
  );
  const [layout, setLayout] = useState<QuoteLayout>(()=>{
    const init=freshQuoteLayout(defaultDivision);
    if(defaultDivision===BusinessDivision.LIFTS_ELEVATORS){init.includeCustomerContact=true;init.includeSignature=false;}
    return init;
  });
  const divisionDrafts=useRef<Partial<Record<BusinessDivision,QuoteLayout>>>({});
  function changeDivision(next:BusinessDivision){if(next===division)return;divisionDrafts.current[division]=layout;const target=divisionDrafts.current[next]||freshQuoteLayout(next);setLayout({...target,company:layout.company,pricingMode:layout.pricingMode,includeScope:layout.includeScope,includeTerms:layout.includeTerms,includeSignature:layout.includeSignature,includeCustomerContact:layout.includeCustomerContact,engineeringReviewed:false});setDivision(next);setProjects([]);setProjectId('');}
  const [editingId, setEditingId] = useState<string|null>(null);
  const [submitting,setSubmitting] = useState(false);
  const [generatingPdf,setGeneratingPdf] = useState(false);
  const [formError,setFormError] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<DraftLine[]>([
    {
      itemType: QuotationItemType.SERVICE,
      description: '',
      quantity: 1,
      unit: 'lot',
      unitPrice: 0,
    },
  ]);

  const [lookupBusy,setLookupBusy]=useState(false);
  async function loadCustomerOptions(){
    if(lookupBusy)return;setLookupBusy(true);
    try{const r=await fetchPaginated<CustomerOption>('/customers',{page:1,limit:100});setCustomers(old=>[...old.filter(v=>v._id===customerId&&!r.data.some(c=>c._id===v._id)),...r.data]);}
    catch(err){setFormError(err instanceof Error?err.message:'Unable to load customers');}finally{setLookupBusy(false);}
  }
  async function loadProjectOptions(){
    if(lookupBusy)return;setLookupBusy(true);
    try{const r=await fetchPaginated<ProjectOption>('/projects',{page:1,limit:100,filters:{division}});setProjects(old=>[...old.filter(v=>v._id===projectId&&v.division===division&&!r.data.some(c=>c._id===v._id)),...r.data.filter(p=>p.division===division)]);}
    catch(err){setFormError(err instanceof Error?err.message:'Unable to load projects');}finally{setLookupBusy(false);}
  }

  const pricing = computeQuotePrice(items, Number(discountPercent)||0, Number(gstRatePercent)||0);
  const draftSubtotal=pricing.subtotal, draftGst=pricing.gstAmount, draftTotal=pricing.grandTotal;
  const payload = () => ({
    ...(customerMode==='new'?{newCustomer:{name:newCustName.trim(),companyName:newCustCompany.trim()||undefined,primaryMobile:newCustMobile.trim(),gstNumber:newCustGst.trim()||undefined,email:newCustEmail.trim()||undefined,billingAddress:newCustAddress.trim()||undefined}}:{customerId:customerId||undefined,projectId:projectId||undefined}),
    title, division, projectDescription, discountPercent:Number(discountPercent)||0, gstRatePercent:Number(gstRatePercent)||0,
    validUntil:validUntil||undefined, termsAndConditions, notes, layout,
    items:layout.pricingMode==='technical'?items.filter(i=>i.description.trim()):items,
  });
  function applyElevatorPreset(presetKey: ElevatorQuotationPresetKey) {
    const built = buildElevatorPresetQuotation(presetKey, layout.company);
    setTitle(built.title);
    setProjectDescription(built.projectDescription);
    setTermsAndConditions(built.termsAndConditions);
    setGstRatePercent(String(built.gstRatePercent));
    if (!validUntil) {
      const plus30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      setValidUntil(plus30);
    }
    setItems(
      built.items.map((item) => ({
        itemType: item.itemType as QuotationItemType,
        description: item.description,
        quantity: item.quantity,
        unit: item.unit,
        unitPrice: item.unitPrice,
      })),
    );
    setLayout(built.layout);
    setFormError('');
  }
  async function startNew(){
    setCustomers([]);setProjects([]);divisionDrafts.current={};setStep(0);setDivision(defaultDivision);setEditingId(null);setCustomerMode('existing');setCustomerId('');setProjectId('');setTitle('');setProjectDescription('');setNewCustName('');setNewCustCompany('');setNewCustMobile('');setNewCustGst('');setNewCustEmail('');setNewCustAddress('');setNotes('');setTermsAndConditions('');setValidUntil('');setDiscountPercent('0');setGstRatePercent('');setItems([{itemType:QuotationItemType.SERVICE,description:'',quantity:1,unit:'lot',unitPrice:0}]);setFormError('');
    const next=freshQuoteLayout(defaultDivision);
    if(defaultDivision===BusinessDivision.LIFTS_ELEVATORS){next.includeCustomerContact=true;next.includeSignature=false;}
    setLayout(next);setCreateOpen(true);
    try{const company=await apiFetch<QuoteCompany>('/quotations/company-profile');setLayout(prev=>({...prev,company}));}catch{/* shared brand defaults remain */}
  }
  function editQuote(q:QuotationRecord, duplicate=false){
    setCustomers(q.customerId?[q.customerId]:[]);setProjects(q.projectId?[{...q.projectId,division:q.division}]:[]);
    divisionDrafts.current={};setStep(0);setEditingId(duplicate?null:q._id);setCustomerMode('existing');setCustomerId(q.customerId?._id||'');setProjectId(q.projectId?._id||'');setTitle(q.title);setDivision(q.division);setProjectDescription(q.projectDescription||'');setNotes(q.notes||'');setTermsAndConditions(q.termsAndConditions||'');setValidUntil(q.validUntil?.slice(0,10)||'');setDiscountPercent(String(q.discountPercent));setGstRatePercent(String(q.gstRatePercent));setItems(q.items.length?q.items.map(({itemType,description,quantity,unit,unitPrice})=>({itemType,description,quantity,unit,unitPrice})): [{itemType:QuotationItemType.SERVICE,description:'',quantity:1,unit:'lot',unitPrice:0}]);
    setLayout({... (q.layout||freshQuoteLayout(q.division)),engineeringReviewed:false});setSelected(null);setFormError('');setCreateOpen(true);
  }
  async function saveCompany(){try{await apiFetch('/quotations/company-profile',{method:'PUT',body:JSON.stringify(layout.company)});setFormError('Company default saved.');}catch(err){setFormError(err instanceof Error?err.message:'Unable to save company details');}}
  function stepError(index:number):string {
    if(index===0){
      if(!title.trim())return 'Enter a quotation title.';
      if(title.trim().length>200)return 'Quotation title must be at most 200 characters.';
      if(customerMode==='new'){
        if(!newCustName.trim())return 'Enter the customer full name.';
        if(!normalizeIndianMobile(newCustMobile))return 'Enter a valid Indian mobile number.';
        if(newCustEmail.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newCustEmail))return 'Enter a valid customer email.';
      }else if(!customerId&&!projectId)return 'Select an existing customer or linked project.';
    }
    if(index===1 && layout.sections.some(s=>!s.title.trim()||s.fields.some(f=>!f.label.trim())))return 'Enter a name for every section and field.';
    if(index===2&&layout.pricingMode!=='technical'){
      if(!items.length||items.some(i=>!i.description.trim()||!i.unit.trim()||!Number.isFinite(i.quantity)||i.quantity<0.01||i.quantity>10000||!Number.isFinite(i.unitPrice)||i.unitPrice<0||i.unitPrice>100000000))return 'Complete all commercial line items with valid quantities, descriptions and prices.';
      if(gstRatePercent.trim()===''||!Number.isFinite(Number(gstRatePercent))||Number(gstRatePercent)<0||Number(gstRatePercent)>50)return 'Confirm the GST rate (0–50%).';
      if(!Number.isFinite(Number(discountPercent))||Number(discountPercent)<0||Number(discountPercent)>100)return 'Enter a discount between 0 and 100%.';
    }
    if(index===3&&!layout.company.name.trim())return 'Enter the company name.';
    return '';
  }
  function validateThrough(last:number){for(let i=0;i<=last;i++){const message=stepError(i);if(message){setStep(i);setFormError(message);return false;}}setFormError('');return true;}
  function goStep(index:number){if(index<=step||validateThrough(index-1)){setFormError('');setStep(index);}}
  async function downloadDraftPdf(){
    if(generatingPdf||!validateThrough(3))return;
    setGeneratingPdf(true);
    try{
      const res=await authorizedFetch('/quotations/preview-pdf',{method:'POST',body:JSON.stringify(payload())});
      if(!res.ok)throw new Error(await apiResponseError(res,'Unable to generate PDF'));
      const blob=await res.blob();
      if(!blob.size||!blob.type.includes('application/pdf'))throw new Error('Server did not return a PDF. Please retry.');
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='LCW-draft.pdf';document.body.appendChild(a);a.click();a.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(err){setFormError(err instanceof Error?err.message:'Unable to generate PDF');}finally{setGeneratingPdf(false);}
  }
  async function handleCreate(e:React.FormEvent){
    e.preventDefault();if(submitting||!validateThrough(3))return;setSubmitting(true);setFormError('');
    try{const saved=await apiFetch<QuotationRecord>(editingId?'/quotations/'+editingId:'/quotations',{method:editingId?'PATCH':'POST',body:JSON.stringify(payload())});setCreateOpen(false);setSelected(saved);await loadData();}
    catch(err){setFormError(err instanceof Error?err.message:'Failed to save quotation');}finally{setSubmitting(false);}
  }

  async function sharePdf(q:QuotationRecord){
    try{
      const res=await authorizedFetch('/quotations/'+q._id+'/pdf');
      if(!res.ok)throw new Error(await apiResponseError(res,'Unable to download PDF'));
      const file=new File([await res.blob()],q.quotationCode+'-v'+q.version+'.pdf',{type:'application/pdf'});
      if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'LCW quotation'});return;}
      await downloadApiFile('/quotations/'+q._id+'/pdf',file.name);
      setError('PDF downloaded. Attach it in WhatsApp or email, then confirm sent.');
    }catch(err){if(err instanceof Error&&err.name==='AbortError')return;setError(err instanceof Error?err.message:'PDF sharing unavailable');}
  }
  async function runAction(path: string, body?: unknown) {
    setError(null);
    try {
      const updated = await apiFetch<QuotationRecord>(path, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined,
      });
      setSelected(updated);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  }

  async function handleConvertToProject(id: string) {
    setError(null);
    try {
      const res = await apiFetch<{ quotation: QuotationRecord }>(
        `/quotations/${id}/convert-to-project`,
        { method: 'POST' },
      );
      setSelected(res.quotation);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    }
  }

  const columns: ColumnDef<QuotationRecord>[] = [
    {
      key: 'code',
      sortKey: 'quotationCode',
      sortable: true,
      header: 'Quotation ID',
      render: (r) => (
        <button
          type="button"
          onClick={() => apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)}
          className="font-bold text-lcw-blue hover:underline"
        >
          {r.quotationCode} (v{r.version})
        </button>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {r.customerId?.name || 'Customer'}
          </p>
          <p className="text-xs text-slate-500">{r.customerId?.customerCode}</p>
        </div>
      ),
    },
    {
      key: 'title',
      sortKey: 'title',
      sortable: true,
      header: 'Proposal',
      render: (r) => (
        <div>
          <p className="font-medium text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.division.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      sortKey: 'grandTotal',
      sortable: true,
      header: 'Grand Total',
      render: (r) => (
        <span className="font-bold text-lcw-navy">
          Rs. {r.grandTotal.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'status',
      sortable: true,
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => apiFetch<QuotationRecord>(`/quotations/${r._id}`).then(setSelected)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Inspect
          </button>
          <button
            type="button"
            onClick={() => setPreviewDoc(r)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(
                `/quotations/${r._id}/pdf`,
                `${r.quotationCode}-v${r.version}.pdf`,
              ).catch((err) =>
                setError(err instanceof Error ? err.message : 'PDF export failed'),
              )
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            PDF
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Quotations & Proposals"
      subtitle="Generate itemized service, material & labour quotes with GST, approvals, and project conversion"
      actions={
        hasPermission('quotations.write') && (
          <button
            type="button"
            onClick={startNew}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white hover:bg-lcw-navy"
          >
            + New Quotation
          </button>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      <DataTable
        columns={columns}
        rowKey={(r) => r._id}
        emptyMessage="No quotations found."
        {...quotationsTable.tableProps}
        toolbar={
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <TableSearch
              value={quotationsTable.search}
              onChange={quotationsTable.setSearch}
              placeholder="Search quotation code or title..."
              className="sm:max-w-xs"
            />
            <div className="flex flex-wrap items-center gap-2">
              <TableFilters
                onFilterChange={quotationsTable.setFilter}
                onResetFilters={quotationsTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: quotationsTable.filters.status,
                    options: Object.values(QuotationStatus).map((st) => ({
                      value: st,
                      label: st,
                    })),
                  },
                  {
                    key: 'division',
                    label: 'Division',
                    value: quotationsTable.filters.division,
                    options: allowed.map((d) => ({
                      value: d,
                      label: d.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
              <button
                type="button"
                onClick={loadData}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
              >
                Refresh
              </button>
            </div>
          </div>
        }
      />

      <Modal
        open={createOpen}
        title={editingId ? "Edit quotation draft" : "New quotation"}
        wide
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} noValidate className="space-y-4">
          <nav ref={stepNav} aria-label="Quotation steps" className="sticky top-0 z-20 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 shadow-sm sm:grid-cols-4">
            {stages.map((name,i)=><button key={name} type="button" onClick={()=>goStep(i)} aria-current={step===i?'step':undefined} className={'flex items-center gap-2 rounded-lg px-3 py-3 text-left text-xs font-bold sm:text-sm '+(step===i?'bg-lcw-navy text-white':'bg-white text-lcw-navy hover:bg-sky-50')}><span className={'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs '+(step===i?'bg-lcw-blue text-white':i<step?'bg-sky-100 text-lcw-blue':'bg-slate-100 text-slate-500')}>{i<step?'✓':i+1}</span>{name}</button>)}
          </nav>
          {formError && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">{formError}</div>}
          <DocumentEditorFrame title="Quotation" division={division} subtitle="Technical & commercial proposal"><div className="min-w-0 space-y-4">
          {step===0&&<section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className={documentSectionHeading}>Customer & Project Details</h3>
          <div className="flex flex-wrap items-center gap-3 rounded-lg bg-lcw-bg p-2.5 text-xs">
            <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
              <input
                type="radio"
                checked={customerMode === 'existing'}
                onChange={() => setCustomerMode('existing')}
              />
              Existing Customer
            </label>
            <label className="flex items-center gap-1.5 font-bold text-lcw-navy">
              <input
                type="radio"
                disabled={Boolean(editingId)}
                checked={customerMode === 'new'}
                onChange={() => setCustomerMode('new')}
              />
              Create New Customer Inline
            </label>
          </div>

          {customerMode === 'new' ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                required
                maxLength={120}
                value={newCustName}
                onChange={(e) => setNewCustName(e.target.value)}
                placeholder="Customer Full Name *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                maxLength={25}
                value={newCustMobile}
                onChange={(e) => setNewCustMobile(e.target.value)}
                placeholder="Mobile (+91 / 10-digit) *"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                maxLength={120}
                value={newCustCompany}
                onChange={(e) => setNewCustCompany(e.target.value)}
                placeholder="Company Name (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                maxLength={30}
                value={newCustGst}
                onChange={(e) => setNewCustGst(e.target.value)}
                placeholder="GSTIN (optional)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input type="email" value={newCustEmail} onChange={e=>setNewCustEmail(e.target.value)} placeholder="Email (optional)" maxLength={120} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
              <input value={newCustAddress} onChange={e=>setNewCustAddress(e.target.value)} placeholder="Billing address (optional)" maxLength={300} className="rounded-lg border border-slate-300 px-3 py-2 text-sm"/>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-lcw-navy">Customer *</label> {hasPermission('customers.read')&&<button type="button" disabled={lookupBusy} className="ml-2 text-xs font-semibold text-lcw-blue" onClick={loadCustomerOptions}>Load customers</button>}
                <select
                  required={!projectId}
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.customerCode} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-lcw-navy">Link Project (Optional)</label> {hasPermission('projects.read')&&<button type="button" disabled={lookupBusy} className="ml-2 text-xs font-semibold text-lcw-blue" onClick={loadProjectOptions}>Load projects</button>}
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Standalone Manual Quote</option>
                  {projects.filter(p=>p.division===division).map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.projectCode} — {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-lcw-navy">Division *</label>
            <select
              value={division}
              onChange={(e) => changeDivision(e.target.value as BusinessDivision)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {allowed.map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>

          {division === BusinessDivision.LIFTS_ELEVATORS && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3">
              <p className="text-xs font-bold text-lcw-navy">
                Quick-Fill 3-Page LCW Elevator Template
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                Example specifications, prices and terms — verify and edit before issuing:
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['passenger', 'goods', 'home'] as ElevatorQuotationPresetKey[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => applyElevatorPreset(key)}
                    className="rounded-lg border border-lcw-blue/40 bg-white px-3 py-1.5 text-xs font-semibold text-lcw-navy hover:border-lcw-navy hover:bg-lcw-navy hover:text-white"
                  >
                    {ELEVATOR_QUOTATION_PRESETS[key].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-lcw-navy">Quotation Title *</label>
            <input
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., 2x 13-Passenger Elevator Supply & Commissioning"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <input
            maxLength={1500}
            value={projectDescription}
            onChange={(e) => setProjectDescription(e.target.value)}
            placeholder="Project Scope / Description (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          </section>}
          {step===1&&<QuotationConfiguration layout={layout} onChange={setLayout} division={division}/>}
          {step===2&&<section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className={documentSectionHeading}>Commercial Offer</h3>
          <QuotationPricingMode layout={layout} onChange={setLayout}/>
          {layout.pricingMode !== 'technical' && <div className="space-y-3"><div className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase text-lcw-navy">
                Line Items (Service / Material / Labour)
              </p>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    {
                      itemType: QuotationItemType.MATERIAL,
                      description: '',
                      quantity: 1,
                      unit: 'unit',
                      unitPrice: 0,
                    },
                  ])
                }
                className="text-xs font-bold text-lcw-blue hover:underline"
              >
                + Add Line
              </button>
            </div>
            {items.map((item, idx) => (
              <div key={idx} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-700">Line item {idx+1}</p>{items.length>1&&<button type="button" onClick={()=>setItems(prev=>prev.filter((_,i)=>i!==idx))} className="text-xs font-semibold text-red-700">Remove</button>}</div>
                <div className="grid gap-2 sm:grid-cols-[minmax(100px,0.8fr)_minmax(0,2fr)]">
                  <label className="text-xs font-semibold text-slate-700">Item type<select value={item.itemType} onChange={e=>setItems(prev=>prev.map((row,i)=>i===idx?{...row,itemType:e.target.value as QuotationItemType}:row))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">{Object.values(QuotationItemType).map(t=><option key={t} value={t}>{t}</option>)}</select></label>
                  <label className="text-xs font-semibold text-slate-700">Description<select aria-label={'Description suggestion '+(idx+1)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs" value="" onChange={e=>{if(e.target.value)setItems(prev=>prev.map((row,i)=>i===idx?{...row,description:e.target.value}:row))}}><option value="">Select suggestion (optional)</option>{['Supply, installation and commissioning of elevator','Elevator supply','Installation and commissioning','Transportation','Additional works'].map(v=><option key={v} value={v}>{v}</option>)}</select><input value={item.description} maxLength={300} onChange={e=>setItems(prev=>prev.map((row,i)=>i===idx?{...row,description:e.target.value}:row))} placeholder="Type or edit description" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"/></label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="min-w-0 text-xs font-semibold text-slate-700">Quantity<input type="number" min="0.01" step="0.01" value={item.quantity} onChange={e=>setItems(prev=>prev.map((row,i)=>i===idx?{...row,quantity:Number(e.target.value)}:row))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"/></label>
                  <label className="min-w-0 text-xs font-semibold text-slate-700">Unit<input maxLength={24} value={item.unit} onChange={e=>setItems(prev=>prev.map((row,i)=>i===idx?{...row,unit:e.target.value}:row))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"/></label>
                  <label className="min-w-0 text-xs font-semibold text-slate-700">Unit price (INR)<input type="number" min="0" step="0.01" value={item.unitPrice} onChange={e=>setItems(prev=>prev.map((row,i)=>i===idx?{...row,unitPrice:Number(e.target.value)}:row))} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"/></label>
                </div>
                <p className="text-right text-xs font-bold text-lcw-navy">Line total: Rs. {(Math.round(item.quantity*item.unitPrice*100)/100).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})}</p>
              </div>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Discount (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={discountPercent}
                onChange={(e) => setDiscountPercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-lcw-navy">GST Rate (%)</label>
              <input
                type="number"
                min="0"
                max="50"
                step="0.1"
                required
                placeholder="Confirm GST rate"
                value={gstRatePercent}
                onChange={(e) => setGstRatePercent(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-lg bg-lcw-bg p-3 text-xs font-semibold text-lcw-navy">
            Subtotal: Rs. {draftSubtotal.toLocaleString('en-IN')} &bull; GST: Rs.{' '}
            {draftGst.toLocaleString('en-IN')} &bull; Estimated Total:{' '}
            <span className="font-bold text-lcw-blue">
              Rs. {draftTotal.toLocaleString('en-IN')}
            </span>
          </div>

          </div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-bold text-lcw-navy">Valid Until</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

          </div>

          <textarea
            maxLength={3000}
            value={termsAndConditions}
            onChange={(e) => setTermsAndConditions(e.target.value)}
            rows={2}
            placeholder="Terms & conditions (write or paste selected terms)..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          </section>}
          {step===3&&<section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className={documentSectionHeading}>Terms, Signatures & PDF</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Customer</p><p className="font-semibold text-lcw-navy">{customerMode==='new'?newCustName:customers.find(c=>c._id===customerId)?.name||'Linked project'}</p></div>
            <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Selected specifications</p><p className="font-semibold text-lcw-navy">{visibleQuoteSections(layout).reduce((n,s)=>n+s.fields.length,0)} fields · {visibleQuoteSections(layout).length} sections</p></div>
          </div>
          <QuotationPdfSettings layout={layout} onChange={setLayout} onSaveCompany={saveCompany} canManageCompany={hasPermission('settings.payment.manage')}/>
          <textarea
            maxLength={2000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Internal notes (never shown in PDF)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          </section>}
          </div>
          </DocumentEditorFrame>
          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-sm">
            <button type="button" onClick={()=>goStep(step-1)} disabled={step===0} className="rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-semibold text-lcw-navy disabled:opacity-40">← Back</button>
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={submitting} className="rounded-lg border border-lcw-navy px-4 py-2.5 text-sm font-bold text-lcw-navy hover:bg-slate-50 disabled:opacity-50">{submitting?'Saving…':'Save draft'}</button>
              {step<3?<button type="button" onClick={()=>goStep(step+1)} className="rounded-lg bg-lcw-blue px-4 py-2.5 text-sm font-bold text-white hover:bg-lcw-navy">Continue to {stages[step+1]} →</button>:<button type="button" onClick={downloadDraftPdf} disabled={generatingPdf||submitting} className="rounded-lg bg-lcw-blue px-4 py-2.5 text-sm font-bold text-white hover:bg-lcw-navy disabled:opacity-50">{generatingPdf?'Generating…':'Generate & download PDF'}</button>}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        title={selected ? `${selected.quotationCode} — ${selected.title}` : ''}
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-sm">
            {error&&<p role="alert" className="rounded bg-amber-50 p-2 text-sm text-amber-900">{error}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusBadge status={selected.status} />
              <span className="text-xs font-bold text-lcw-navy">
                v{selected.version} &bull; Customer: {selected.customerId?.name}
              </span>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-lcw-bg text-lcw-navy">
                  <tr>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Qty</th>
                    <th className="px-3 py-2">Rate</th>
                    <th className="px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.items.map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-semibold">{item.itemType}</td>
                      <td className="px-3 py-2">{item.description}</td>
                      <td className="px-3 py-2">
                        {item.quantity} {item.unit}
                      </td>
                      <td className="px-3 py-2">
                        Rs. {item.unitPrice.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-2 font-bold">
                        Rs. {item.lineTotal.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg bg-lcw-bg p-3 text-xs space-y-1">
              <p>Subtotal: Rs. {selected.subtotal.toLocaleString('en-IN')}</p>
              <p>
                Discount ({selected.discountPercent}%): - Rs.{' '}
                {selected.discountAmount.toLocaleString('en-IN')}
              </p>
              <p>
                GST ({selected.gstRatePercent}%): + Rs.{' '}
                {selected.gstAmount.toLocaleString('en-IN')}
              </p>
              <p className="text-sm font-bold text-lcw-navy">
                Grand Total: Rs. {selected.grandTotal.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {hasPermission('quotations.write')&&<>
                {selected.status===QuotationStatus.DRAFT&&<button type="button" className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-white" onClick={()=>editQuote(selected)}>Edit draft</button>}
                <button type="button" className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue" onClick={()=>editQuote(selected,true)}>Duplicate</button>
              </>}
              <button type="button" className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue" onClick={()=>setPreviewDoc(selected)}>Preview PDF</button>
              <button
                type="button"
                onClick={() =>
                  downloadApiFile(
                    `/quotations/${selected._id}/pdf`,
                    `${selected.quotationCode}-v${selected.version}.pdf`,
                  ).catch((err) =>
                    setError(err instanceof Error ? err.message : 'Download failed'),
                  )
                }
                className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy"
              >
                Download PDF
              </button>

              {selected.status !== QuotationStatus.DRAFT && <button type="button" className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue" onClick={()=>sharePdf(selected)}>Share PDF</button>}
              {selected.status === QuotationStatus.APPROVED &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => {if(window.confirm("Confirm you have already sent the approved PDF to the customer."))runAction("/quotations/"+selected._id+"/send", {confirmed:true});}}
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Confirm sent
                  </button>
                )}

              {selected.status === QuotationStatus.SENT &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => runAction(`/quotations/${selected._id}/viewed`, {})}
                    className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue"
                  >
                    Mark Viewed
                  </button>
                )}

              {(selected.status === QuotationStatus.DRAFT ||
                selected.status === QuotationStatus.SENT ||
                selected.status === QuotationStatus.VIEWED) &&
                hasPermission('quotations.approve') && (
                  <>
                    {selected.status!==QuotationStatus.DRAFT&&<button
                      type="button"
                      onClick={() => runAction(`/quotations/${selected._id}/accept`, {})}
                      className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Mark Accepted
                    </button>}
                    {selected.status===QuotationStatus.DRAFT&&<button
                      type="button"
                      onClick={() => runAction(`/quotations/${selected._id}/approve`, {})}
                      className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-white"
                    >
                      Approve Quote
                    </button>}
                  </>
                )}

              {selected.status === QuotationStatus.ACCEPTED &&
                hasPermission('projects.write') && (
                  <button
                    type="button"
                    onClick={() => handleConvertToProject(selected._id)}
                    className="rounded-lg bg-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-white"
                  >
                    Convert to Project
                  </button>
                )}

              {(selected.status === QuotationStatus.SENT ||
                selected.status === QuotationStatus.VIEWED) &&
                hasPermission('quotations.write') && (
                  <button
                    type="button"
                    onClick={() => runAction(`/quotations/${selected._id}/expire`, {})}
                    className="rounded-lg border border-slate-400 px-3 py-1.5 text-xs font-bold text-slate-700"
                  >
                    Mark Expired
                  </button>
                )}
            </div>

            {(selected.status === QuotationStatus.DRAFT ||
              selected.status === QuotationStatus.SENT) &&
              hasPermission('quotations.approve') && (
                <div className="flex gap-2 pt-2">
                  <input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Rejection reason (min 3 chars)..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={rejectReason.trim().length < 3}
                    onClick={() => {
                      runAction(`/quotations/${selected._id}/reject`, {
                        reason: rejectReason.trim(),
                      });
                      setRejectReason('');
                    }}
                    className="rounded-lg border border-lcw-navy px-3 py-1.5 text-xs font-bold text-lcw-navy disabled:opacity-40"
                  >
                    Reject
                  </button>
                </div>
              )}

            {selected.history && selected.history.length > 0 && (
              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs font-bold uppercase text-slate-500">
                  Revision History
                </p>
                <ul className="mt-2 space-y-1 text-xs text-slate-600">
                  {selected.history.map((h, i) => (
                    <li key={i}>
                      <strong>{h.action}</strong> (v{h.version}) &mdash; Rs.{' '}
                      {h.grandTotal.toLocaleString('en-IN')} &bull;{' '}
                      {h.note || ''} &bull;{' '}
                      {new Date(h.recordedAt).toLocaleString()}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      <PdfPreviewModal
        topLevel
        open={Boolean(previewDoc)}
        title={previewDoc ? `Quotation Preview — ${previewDoc.quotationCode}` : ''}
        fileName={`${previewDoc?.quotationCode || 'quotation'}-v${previewDoc?.version || 1}.pdf`}
        pdfPath={previewDoc ? `/quotations/${previewDoc._id}/pdf` : undefined}
        onClose={() => setPreviewDoc(null)}
      />
    </CrmShell>
  );
}

export default function QuotationsPage(){return <Suspense><QuotationsContent/></Suspense>;}
