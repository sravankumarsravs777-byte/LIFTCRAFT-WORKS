'use client';

import React, { useRef, useState } from 'react';
import { DocumentEditorFrame } from '../../components/DocumentPaper';
import { apiFetch, downloadApiFile, fetchPaginated } from '../../modules/api-client';

interface Assignment {
  assignmentId: string; jobCode: string; jobTitle: string; technicianCode: string; technicianName: string; assignmentStatus: string;
}
interface Lookup { projectCode: string; projectTitle: string; assignments: Assignment[] }
interface Slip {
  _id: string; slipCode: string; projectCode: string; projectTitle: string; jobCode: string; technicianCode: string; technicianName: string; amountPaise: number; paidOn: string; paymentType: string; method: string; status: string; voidReason?: string;
}

const field = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-lcw-navy';
const primary = 'rounded-xl bg-lcw-blue px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50';
const secondary = 'rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-lcw-navy disabled:opacity-50';

export function TechnicianPaymentSlips({ canWrite }: { canWrite: boolean }) {
  const [projectCode, setProjectCode] = useState('');
  const [jobCode, setJobCode] = useState('');
  const [lookup, setLookup] = useState<Lookup | null>(null);
  const [assignmentId, setAssignmentId] = useState('');
  const [amount, setAmount] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [paymentType, setPaymentType] = useState('MILESTONE');
  const [method, setMethod] = useState('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Slip[] | null>(null);
  const [page, setPage] = useState(1);
  const [next, setNext] = useState(false);
  const [previous, setPrevious] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [issued, setIssued] = useState<Slip | null>(null);
  const [voidId, setVoidId] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const lock = useRef(false);
  const requestId = useRef('');
  const appliedSearch = useRef('');

  async function action(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try { await fn(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Request failed. Try again manually.'); }
    finally { lock.current = false; setBusy(false); }
  }
  function clearLookup() { setLookup(null); setAssignmentId(''); }
  function loadAssignments() {
    void action(async () => {
      if (!projectCode.trim()) throw new Error('Enter a project code.');
      const result = await apiFetch<Lookup>('/finance/technician-payment-slips/assignments?projectCode=' + encodeURIComponent(projectCode.trim()) + (jobCode.trim() ? '&jobCode=' + encodeURIComponent(jobCode.trim()) : ''));
      setLookup(result); setAssignmentId(''); setIssued(null);
    });
  }
  function issue(e: React.FormEvent) {
    e.preventDefault();
    void action(async () => {
      if (!lookup || !assignmentId || !canWrite) throw new Error('Select an assigned technician.');
      if (!requestId.current) requestId.current = crypto.randomUUID();
      const result = await apiFetch<Slip>('/finance/technician-payment-slips', {
        method: 'POST', body: JSON.stringify({ requestId: requestId.current, assignmentId, amount: amount.trim(), paidOn, paymentType, method, reference, note }),
      });
      setIssued(result); setNotice('Payment slip issued. The technician can download it after refreshing Payments.');
      setAmount(''); setReference(''); setNote(''); requestId.current = '';
      if (rows) setRows(null);
    });
  }
  function list(p = 1, query = search) {
    void action(async () => {
      const result = await fetchPaginated<Slip>('/finance/technician-payment-slips', { page: p, limit: 20, search: query.trim() });
      setRows(result.items); setPage(result.page); setNext(result.hasNextPage); setPrevious(result.hasPreviousPage); appliedSearch.current = query;
    });
  }
  function download(row: Slip) {
    void action(async () => { await downloadApiFile('/finance/technician-payment-slips/' + row._id + '/pdf', row.slipCode + '.pdf'); });
  }
  function voidSlip(e: React.FormEvent) {
    e.preventDefault();
    void action(async () => {
      const result = await apiFetch<Slip>('/finance/technician-payment-slips/' + voidId + '/void', { method: 'POST', body: JSON.stringify({ reason: voidReason }) });
      setRows(old => old?.map(row => row._id === result._id ? result : row) ?? null);
      if (issued?._id === result._id) setIssued(result);
      setVoidId(''); setVoidReason(''); setNotice('Slip voided. The original record remains in history.');
    });
  }
  const selected = lookup?.assignments.find(a => a.assignmentId === assignmentId);
  const money = (value: number) => '₹' + (value / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="grid gap-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-xl font-extrabold text-lcw-navy">Technician payment slips</h2>
        <p className="mt-1 text-sm text-slate-600">Record a payment already made for an assigned job. This creates a private LCW PDF; it does not transfer money or change customer receipts.</p>
        {canWrite && <div className="mt-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto]">
            <label className="text-sm font-semibold text-lcw-navy">Project code<input value={projectCode} onChange={e => { setProjectCode(e.target.value); clearLookup(); }} placeholder="LCW-PRJ-…" className={field + ' mt-1'} /></label>
            <label className="text-sm font-semibold text-lcw-navy">Job code (optional)<input value={jobCode} onChange={e => { setJobCode(e.target.value); clearLookup(); }} placeholder="LCW-JOB-…" className={field + ' mt-1'} /></label>
            <button type="button" disabled={busy || !projectCode.trim()} onClick={loadAssignments} className={primary + ' self-end'}>Find assigned technicians</button>
          </div>
          {lookup && <form onSubmit={issue} className="mt-5"><DocumentEditorFrame title="Technician Payment Slip" subtitle={lookup.projectCode}><div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><p className="font-bold text-lcw-navy">{lookup.projectCode} — {lookup.projectTitle}</p><p className="text-xs text-slate-500">{lookup.assignments.length} eligible assignments</p></div>
            <label className="sm:col-span-2 text-sm font-semibold">Assigned technician and job<select required value={assignmentId} onChange={e => setAssignmentId(e.target.value)} className={field + ' mt-1'}><option value="">Select assignment</option>{lookup.assignments.map(a => <option key={a.assignmentId} value={a.assignmentId}>{a.technicianName} ({a.technicianCode}) · {a.jobCode} · {a.jobTitle} · {a.assignmentStatus}</option>)}</select></label>
            <label className="text-sm font-semibold">Amount paid (INR)<input required type="text" inputMode="decimal" pattern="[0-9]{1,8}(\.[0-9]{1,2})?" value={amount} onChange={e => setAmount(e.target.value)} className={field + ' mt-1'} placeholder="2500.00" /></label>
            <label className="text-sm font-semibold">Payment date<input required type="date" value={paidOn} onChange={e => setPaidOn(e.target.value)} className={field + ' mt-1'} /></label>
            <label className="text-sm font-semibold">Payment type<select value={paymentType} onChange={e => setPaymentType(e.target.value)} className={field + ' mt-1'}>{['ADVANCE','MILESTONE','FINAL','EXTRA','REIMBURSEMENT'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label className="text-sm font-semibold">Method<select value={method} onChange={e => setMethod(e.target.value)} className={field + ' mt-1'}>{['BANK_TRANSFER','UPI','CASH','CHEQUE','OTHER'].map(x => <option key={x}>{x}</option>)}</select></label>
            <label className="text-sm font-semibold">Transaction reference (optional)<input maxLength={100} value={reference} onChange={e => setReference(e.target.value)} className={field + ' mt-1'} /></label>
            <label className="text-sm font-semibold">Notes (optional)<input maxLength={300} value={note} onChange={e => setNote(e.target.value)} className={field + ' mt-1'} /></label>
            <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
              <button disabled={busy || !selected} className={primary}>Issue payment slip</button>
              {selected && <span className="text-sm text-slate-600">For {selected.technicianName} · {selected.jobCode}</span>}
            </div>
          </div></DocumentEditorFrame></form>}
        </div>}
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
        {issued && <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border p-3"><span className="text-sm font-semibold">{issued.slipCode} · {money(issued.amountPaise)}</span>{issued.status === 'ISSUED' && <button type="button" disabled={busy} onClick={() => download(issued)} className={secondary}>Download PDF</button>}</div>}
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="text-lg font-bold text-lcw-navy">Slip history</h3>
        <form onSubmit={e => { e.preventDefault(); list(); }} className="mt-3 flex flex-wrap items-center gap-3">
          <input aria-label="Search payment slips" value={search} onChange={e => setSearch(e.target.value)} placeholder="Project, technician or slip code" className={field + ' max-w-md'} />
          <button disabled={busy} className={secondary}>Load / Refresh</button>
        </form>
        {rows?.length === 0 && <p className="mt-4 text-sm text-slate-500">No slips found.</p>}
        {rows?.map(r => <article key={r._id} className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
          <div className="min-w-0"><p className="font-bold text-lcw-navy">{r.projectCode} · {r.technicianName}</p><p className="text-xs text-slate-600">{r.jobCode} · {r.paidOn} · {r.paymentType} · {r.status}</p><p className="break-all text-xs text-slate-500">{r.slipCode}</p>{r.voidReason && <p className="text-xs text-red-700">{r.voidReason}</p>}</div>
          <div className="flex flex-wrap items-center gap-2"><span className="font-extrabold text-lcw-navy">{money(r.amountPaise)}</span>{r.status === 'ISSUED' && <><button disabled={busy} type="button" onClick={() => download(r)} className={secondary}>PDF</button>{canWrite && <button disabled={busy} type="button" onClick={() => { setVoidId(r._id); setVoidReason(''); }} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-700">Void</button>}</>}</div>
          {voidId === r._id && <form onSubmit={voidSlip} className="w-full rounded-xl bg-red-50 p-3"><label className="text-sm font-semibold text-red-900">Reason for voiding (record remains in history)<input required minLength={3} maxLength={300} value={voidReason} onChange={e => setVoidReason(e.target.value)} className={field + ' my-2'} /></label><div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-red-700 px-3 py-2 text-sm font-bold text-white">Confirm void</button><button type="button" onClick={() => setVoidId('')} className={secondary}>Cancel</button></div></form>}
        </article>)}
        {rows && (previous || next) && <div className="mt-4 flex items-center justify-between"><button disabled={!previous || busy} onClick={() => list(page - 1, appliedSearch.current)} className={secondary}>Previous</button><span className="text-sm">Page {page}</span><button disabled={!next || busy} onClick={() => list(page + 1, appliedSearch.current)} className={secondary}>Next</button></div>}
      </section>
    </div>
  );
}
