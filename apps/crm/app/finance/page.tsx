'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AdvanceStatus,
  AdvanceTaxTreatment,
  ExpenseCategory,
  InvoiceStatus,
  InvoiceType,
  PaymentMethod,
  QuotationItemType,
  normalizePaginatedPayload,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import { KpiCard } from '../../components/KpiCard';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import { apiFetch, downloadApiFile, fetchPaginated } from '../../modules/api-client';

interface CustomerOption {
  _id: string;
  customerCode: string;
  name: string;
  companyName?: string;
}

interface ProjectOption {
  _id: string;
  projectCode: string;
  title: string;
}

interface QuotationOption {
  _id: string;
  quotationCode: string;
  title: string;
  customerId?: { _id: string; name: string };
  grandTotal: number;
  status: string;
}

interface InvoiceRecord {
  _id: string;
  invoiceCode: string;
  isDraft: boolean;
  invoiceType: InvoiceType;
  milestoneLabel?: string;
  customerId?: { _id: string; customerCode: string; name: string };
  projectId?: { _id: string; projectCode: string; title: string };
  quotationId?: { _id: string; quotationCode: string };
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  gstAmount: number;
  status: InvoiceStatus;
  issueDate: string;
  dueDate?: string;
}

interface AdvanceRecord {
  _id: string;
  advanceCode: string;
  isDraft: boolean;
  title: string;
  taxTreatment: AdvanceTaxTreatment;
  requestedAmount: number;
  gstAmount: number;
  totalPayableAmount: number;
  receivedAmount: number;
  balanceDue: number;
  status: AdvanceStatus;
  requestDate: string;
  customerId?: { _id: string; customerCode: string; name: string };
  projectId?: { _id: string; projectCode: string; title: string };
}

interface PaymentRecord {
  _id: string;
  paymentCode: string;
  receiptCode?: string;
  amount: number;
  method: PaymentMethod;
  customMethodLabel?: string;
  referenceNumber?: string;
  isRefund?: boolean;
  refundReason?: string;
  paidAt: string;
  invoiceId?: { _id: string; invoiceCode: string; invoiceType?: string };
  advanceId?: { _id: string; advanceCode: string; title?: string };
  customerId?: { customerCode: string; name: string };
}

interface ExpenseRecord {
  _id: string;
  expenseCode?: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  vendorName?: string;
  approvalStatus?: string;
  voucherCode?: string;
  incurredAt: string;
  projectId?: { projectCode: string; title: string };
}

interface TechnicianPaymentRow {
  _id: string;
  paymentCode: string;
  slipCode?: string;
  voucherCode?: string;
  technicianName?: string;
  technicianCode?: string;
  projectCode?: string;
  projectTitle?: string;
  assignedWork: string;
  agreedAmount: number;
  advancePaid: number;
  travelExpenses: number;
  adjustments: number;
  grossPayable: number;
  paidAmount: number;
  pendingBalance: number;
  approvalStatus: string;
  transactionRef?: string;
}

interface TechnicianOpt {
  _id: string;
  technicianCode?: string;
  fullName?: string;
  firstName?: string;
  lastName?: string;
}

interface FinanceSummary {
  totalInvoiced: number;
  totalCollected: number;
  outstandingBalance: number;
  totalGst: number;
  totalExpenses: number;
  netCashPosition: number;
}

interface GstMonthRow {
  month: string;
  invoiceCount: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
}

interface CustomerStatement {
  customer: CustomerOption;
  totalInvoiced: number;
  totalAdvanceRequested: number;
  totalPaidGross: number;
  totalRefunded: number;
  totalNetReceived: number;
  outstandingBalance: number;
  advances: AdvanceRecord[];
  invoices: InvoiceRecord[];
  payments: PaymentRecord[];
}

export default function FinancePage() {
  const { user, loading, hasPermission } = useAuth();
  const canFinanceRead = hasPermission('finance.read');
  const canCustomersRead = hasPermission('customers.read');
  const canProjectsRead = hasPermission('projects.read');
  const canQuotationsRead = hasPermission('quotations.read');
  const [tab, setTab] = useState<
    'invoices' | 'advances' | 'payments' | 'tech_payments' | 'statement' | 'expenses' | 'gst'
  >('invoices');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('tab');
    if (
      requested === 'invoices' ||
      requested === 'advances' ||
      requested === 'payments' ||
      requested === 'tech_payments' ||
      requested === 'statement' ||
      requested === 'expenses' ||
      requested === 'gst'
    ) {
      setTab(requested);
    }
    if (params.get('new') === '1' && hasPermission('finance.write')) {
      setInvModalOpen(true);
    }
  }, [hasPermission]);
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const canFinanceEnabled = !loading && Boolean(user) && canFinanceRead;
  const invoicesTable = useServerTable<InvoiceRecord, { status: string }>({
    endpoint: '/finance/invoices',
    enabled: canFinanceEnabled && tab === 'invoices',
    urlPrefix: 'inv',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const advancesTable = useServerTable<AdvanceRecord, { status: string }>({
    endpoint: '/finance/advances',
    enabled: canFinanceEnabled && tab === 'advances',
    urlPrefix: 'adv',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { status: '' },
  });
  const paymentsTable = useServerTable<PaymentRecord, { paymentMethod: string }>({
    endpoint: '/finance/payments',
    enabled: canFinanceEnabled && tab === 'payments',
    urlPrefix: 'pay',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { paymentMethod: '' },
  });
  const expensesTable = useServerTable<ExpenseRecord, { category: string }>({
    endpoint: '/finance/expenses',
    enabled: canFinanceEnabled && tab === 'expenses',
    urlPrefix: 'exp',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '' },
  });
  const techPaymentsTable = useServerTable<
    TechnicianPaymentRow,
    { approvalStatus: string }
  >({
    endpoint: '/finance/technician-payments',
    enabled: canFinanceEnabled && tab === 'tech_payments',
    urlPrefix: 'tpay',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { approvalStatus: '' },
  });
  const [technicians, setTechnicians] = useState<TechnicianOpt[]>([]);
  const [gstMonths, setGstMonths] = useState<GstMonthRow[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [approvedQuotes, setApprovedQuotes] = useState<QuotationOption[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const error =
    localError ||
    invoicesTable.error ||
    advancesTable.error ||
    paymentsTable.error ||
    techPaymentsTable.error ||
    expensesTable.error;
  const setError = setLocalError;

  // Manual / Quotation Invoice modal state
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [invCustMode, setInvCustMode] = useState<'existing' | 'new'>('existing');
  const [invCustomerId, setInvCustomerId] = useState('');
  const [invNewName, setInvNewName] = useState('');
  const [invNewMobile, setInvNewMobile] = useState('');
  const [invNewGst, setInvNewGst] = useState('');
  const [invProjectId, setInvProjectId] = useState('');
  const [invQuotationId, setInvQuotationId] = useState('');
  const [invType, setInvType] = useState<InvoiceType>(InvoiceType.MANUAL_TAX);
  const [invSaveAsDraft, setInvSaveAsDraft] = useState(false);
  const [invDesc, setInvDesc] = useState('Elevator engineering & supply charges');
  const [invQty, setInvQty] = useState('1');
  const [invPrice, setInvPrice] = useState('100000');
  const [invDiscount, setInvDiscount] = useState('0');
  const [invGst, setInvGst] = useState('18');
  const [invTerms, setInvTerms] = useState('Net 15 days');

  // Advance Request modal state
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advCustomerId, setAdvCustomerId] = useState('');
  const [advProjectId, setAdvProjectId] = useState('');
  const [advTitle, setAdvTitle] = useState('Mobilization Advance');
  const [advAmount, setAdvAmount] = useState('100000');
  const [advTreatment, setAdvTreatment] = useState<AdvanceTaxTreatment>(
    AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER,
  );
  const [advGst, setAdvGst] = useState('0');
  const [advIssueNow, setAdvIssueNow] = useState(true);

  // Payment modal state (for Invoice or Advance)
  const [payTargetInvoice, setPayTargetInvoice] = useState<InvoiceRecord | null>(
    null,
  );
  const [payTargetAdvance, setPayTargetAdvance] = useState<AdvanceRecord | null>(
    null,
  );
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>(
    PaymentMethod.BANK_TRANSFER,
  );
  const [payCustomLabel, setPayCustomLabel] = useState('');
  const [payRef, setPayRef] = useState('');

  // Refund modal state
  const [refundTarget, setRefundTarget] = useState<PaymentRecord | null>(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundMethod, setRefundMethod] = useState<PaymentMethod>(
    PaymentMethod.BANK_TRANSFER,
  );
  const [refundReason, setRefundReason] = useState('');

  // Customer statement state
  const [stmtCustomerId, setStmtCustomerId] = useState('');
  const [statement, setStatement] = useState<CustomerStatement | null>(null);
  const [pdfPreview, setPdfPreview] = useState<{
    title: string;
    path: string;
    fileName: string;
  } | null>(null);

  // Expense modal state
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>(
    ExpenseCategory.MATERIAL_PURCHASE,
  );
  const [expAmount, setExpAmount] = useState('');
  const [expVendor, setExpVendor] = useState('');

  // Technician Payment & Multi-Invoice Receipt state
  const [techModalOpen, setTechModalOpen] = useState(false);
  const [techForm, setTechForm] = useState({
    technicianId: '',
    projectId: '',
    assignedWork: '',
    agreedAmount: '0',
    advancePaid: '0',
    travelExpenses: '0',
  });
  const [markPaidTarget, setMarkPaidTarget] = useState<TechnicianPaymentRow | null>(null);
  const [markPaidAmount, setMarkPaidAmount] = useState('');
  const [markPaidRef, setMarkPaidRef] = useState('');
  const [markPaidMethod, setMarkPaidMethod] = useState<PaymentMethod>(
    PaymentMethod.BANK_TRANSFER,
  );
  const [multiPayModalOpen, setMultiPayModalOpen] = useState(false);
  const [multiCustomerId, setMultiCustomerId] = useState('');
  const [multiCustInvoices, setMultiCustInvoices] = useState<InvoiceRecord[]>([]);
  const [multiAllocs, setMultiAllocs] = useState<Record<string, string>>({});
  const [multiMethod, setMultiMethod] = useState<PaymentMethod>(PaymentMethod.UPI);
  const [multiRef, setMultiRef] = useState('');

  const loadFinance = useCallback(async () => {
    if (loading || !user || !canFinanceRead) return;
    setError(null);
    try {
      const [sum, gstRes, custRes, projRes, quoRes] = await Promise.all([
        apiFetch<FinanceSummary>('/finance/summary'),
        tab === 'gst'
          ? apiFetch<{ monthlySummary?: GstMonthRow[]; items?: GstMonthRow[] }>('/finance/gst-report')
          : Promise.resolve({ monthlySummary: [] as GstMonthRow[] }),
        canCustomersRead
          ? fetchPaginated<CustomerOption>('/customers', { page: 1, limit: 100 }).catch(() => ({ data: [] as CustomerOption[] }))
          : Promise.resolve({ data: [] as CustomerOption[] }),
        canProjectsRead &&
        (tab === 'invoices' ||
          tab === 'advances' ||
          tab === 'expenses' ||
          tab === 'tech_payments')
          ? fetchPaginated<ProjectOption>('/projects', { page: 1, limit: 100 }).catch(() => ({ data: [] as ProjectOption[] }))
          : Promise.resolve({ data: [] as ProjectOption[] }),
        canQuotationsRead && (tab === 'invoices' || tab === 'advances')
          ? fetchPaginated<QuotationOption>('/quotations', { page: 1, limit: 100 }).catch(() => ({ data: [] as QuotationOption[] }))
          : Promise.resolve({ data: [] as QuotationOption[] }),
      ]);
      setSummary(sum);
      if (tab === 'gst') {
        setGstMonths(
          Array.isArray(gstRes.monthlySummary)
            ? gstRes.monthlySummary
            : normalizePaginatedPayload<GstMonthRow>(gstRes).data,
        );
      }
      setCustomers(custRes.data);
      setProjects(projRes.data);
      setApprovedQuotes(
        quoRes.data.filter(
          (q) =>
            q.status === 'APPROVED' ||
            q.status === 'ACCEPTED' ||
            q.status === 'CONVERTED',
        ),
      );
      if (custRes.data.length > 0) {
        const firstId = custRes.data[0]._id;
        setInvCustomerId((prev) => prev || firstId);
        setAdvCustomerId((prev) => prev || firstId);
        setStmtCustomerId((prev) => prev || firstId);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load finance module',
      );
    }
  }, [
    tab,
    loading,
    user,
    canFinanceRead,
    canCustomersRead,
    canProjectsRead,
    canQuotationsRead,
  ]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  useEffect(() => {
    if (tab === 'statement' && stmtCustomerId) {
      apiFetch<CustomerStatement>(`/finance/customers/${stmtCustomerId}/statement`)
        .then(setStatement)
        .catch(() => {});
    }
  }, [tab, stmtCustomerId, invoicesTable.totalRecords, paymentsTable.totalRecords]);

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/finance/invoices', {
        method: 'POST',
        body: JSON.stringify({
          ...(invCustMode === 'new'
            ? {
                newCustomer: {
                  name: invNewName.trim(),
                  primaryMobile: invNewMobile.trim(),
                  gstNumber: invNewGst.trim() || undefined,
                },
              }
            : { customerId: invCustomerId }),
          projectId: invProjectId || undefined,
          quotationId: invQuotationId || undefined,
          invoiceType: invType,
          status: invSaveAsDraft ? InvoiceStatus.DRAFT : InvoiceStatus.ISSUED,
          paymentTerms: invTerms.trim() || undefined,
          ...(invQuotationId
            ? {}
            : {
                items: [
                  {
                    itemType: QuotationItemType.SERVICE,
                    description: invDesc,
                    quantity: Number(invQty) || 1,
                    unitPrice: Number(invPrice) || 0,
                  },
                ],
                discountPercent: Number(invDiscount) || 0,
                gstRatePercent: Number(invGst) || 0,
              }),
        }),
      });
      setInvModalOpen(false);
      setInvQuotationId('');
      setInvNewName('');
      setInvNewMobile('');
      setInvNewGst('');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice');
    }
  }

  async function handleCreateAdvance(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/finance/advances', {
        method: 'POST',
        body: JSON.stringify({
          customerId: advCustomerId,
          projectId: advProjectId || undefined,
          title: advTitle.trim(),
          requestedAmount: Number(advAmount),
          taxTreatment: advTreatment,
          gstRatePercent: Number(advGst) || 0,
          issueImmediately: advIssueNow,
        }),
      });
      setAdvModalOpen(false);
      await loadFinance();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to create advance document',
      );
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const url = payTargetInvoice
        ? `/finance/invoices/${payTargetInvoice._id}/payments`
        : payTargetAdvance
          ? `/finance/advances/${payTargetAdvance._id}/payments`
          : null;
      if (!url) return;

      await apiFetch(url, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          customMethodLabel:
            payMethod === PaymentMethod.OTHER
              ? payCustomLabel.trim() || undefined
              : undefined,
          referenceNumber: payRef.trim() || undefined,
        }),
      });
      setPayTargetInvoice(null);
      setPayTargetAdvance(null);
      setPayAmount('');
      setPayRef('');
      setPayCustomLabel('');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payment');
    }
  }

  async function handleRecordRefund(e: React.FormEvent) {
    e.preventDefault();
    if (!refundTarget) return;
    setError(null);
    try {
      await apiFetch(`/finance/payments/${refundTarget._id}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(refundAmount) || refundTarget.amount,
          method: refundMethod,
          refundReason: refundReason.trim(),
        }),
      });
      setRefundTarget(null);
      setRefundReason('');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund failed');
    }
  }

  async function handleIssueDraftInvoice(id: string) {
    setError(null);
    try {
      await apiFetch(`/finance/invoices/${id}/issue`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue invoice');
    }
  }

  async function handleCancelInvoice(id: string) {
    const reason = window.prompt('Enter cancellation reason (number will be preserved):');
    if (!reason || reason.trim().length < 3) return;
    setError(null);
    try {
      await apiFetch(`/finance/invoices/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel invoice');
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/finance/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: expTitle,
          category: expCategory,
          amount: Number(expAmount),
          vendorName: expVendor.trim() || undefined,
        }),
      });
      setExpModalOpen(false);
      setExpTitle('');
      setExpAmount('');
      setExpVendor('');
      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense');
    }
  }

  const invoiceColumns: ColumnDef<InvoiceRecord>[] = [
    {
      key: 'code',
      header: 'Invoice No.',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.invoiceCode}</p>
          <p className="text-[11px] font-semibold text-lcw-blue">
            {(r.invoiceType || InvoiceType.MANUAL_TAX).replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.customerId?.name}</p>
          <p className="text-xs text-slate-500">
            {r.quotationId?.quotationCode || r.projectId?.projectCode || r.milestoneLabel || 'Standalone'}
          </p>
        </div>
      ),
    },
    {
      key: 'grandTotal',
      header: 'Total',
      render: (r) => (
        <span className="font-bold">Rs. {r.grandTotal.toLocaleString('en-IN')}</span>
      ),
    },
    {
      key: 'balanceDue',
      header: 'Balance Due',
      render: (r) => (
        <span className="font-semibold text-lcw-blue">
          Rs. {r.balanceDue.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                title: `Invoice Preview — ${r.invoiceCode}`,
                path: `/finance/invoices/${r._id}/pdf`,
                fileName: `${r.invoiceCode}.pdf`,
              })
            }
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(`/finance/invoices/${r._id}/pdf`, `${r.invoiceCode}.pdf`)
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            PDF
          </button>
          {r.isDraft && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() => handleIssueDraftInvoice(r._id)}
              className="text-xs font-bold text-lcw-blue hover:underline"
            >
              Issue No.
            </button>
          )}
          {!r.isDraft && r.balanceDue > 0 && r.status !== InvoiceStatus.CANCELLED && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() => {
                setPayTargetAdvance(null);
                setPayTargetInvoice(r);
                setPayAmount(String(r.balanceDue));
              }}
              className="text-xs font-bold text-lcw-blue hover:underline"
            >
              Pay
            </button>
          )}
          {!r.isDraft && r.paidAmount === 0 && r.status !== InvoiceStatus.CANCELLED && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() => handleCancelInvoice(r._id)}
              className="text-xs font-bold text-slate-600 hover:underline"
            >
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  const advanceColumns: ColumnDef<AdvanceRecord>[] = [
    {
      key: 'code',
      header: 'Advance No.',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.advanceCode}</p>
          <p className="text-[11px] text-slate-500">
            {r.taxTreatment.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Customer / Purpose',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">
            {r.customerId?.name} {r.projectId ? `• ${r.projectId.projectCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Payable / Received',
      render: (r) => (
        <span className="text-xs font-bold text-lcw-navy">
          Rs. {r.totalPayableAmount.toLocaleString('en-IN')} / Rs.{' '}
          {r.receivedAmount.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'status',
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
            onClick={() =>
              setPdfPreview({
                title: `Advance Preview — ${r.advanceCode}`,
                path: `/finance/advances/${r._id}/pdf`,
                fileName: `${r.advanceCode}.pdf`,
              })
            }
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(`/finance/advances/${r._id}/pdf`, `${r.advanceCode}.pdf`)
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            PDF
          </button>
          {r.isDraft && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() =>
                apiFetch(`/finance/advances/${r._id}/issue`, {
                  method: 'POST',
                  body: JSON.stringify({}),
                }).then(loadFinance)
              }
              className="text-xs font-bold text-lcw-blue hover:underline"
            >
              Issue
            </button>
          )}
          {!r.isDraft && r.balanceDue > 0 && r.status !== AdvanceStatus.CANCELLED && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() => {
                setPayTargetInvoice(null);
                setPayTargetAdvance(r);
                setPayAmount(String(r.balanceDue));
              }}
              className="text-xs font-bold text-lcw-blue hover:underline"
            >
              Receive Advance
            </button>
          )}
        </div>
      ),
    },
  ];

  const paymentColumns: ColumnDef<PaymentRecord>[] = [
    {
      key: 'code',
      header: 'Receipt No.',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.receiptCode || r.paymentCode}</p>
          {r.isRefund && (
            <span className="text-[10px] font-bold uppercase text-lcw-navy">
              REFUND VOUCHER
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'alloc',
      header: 'Allocated To',
      render: (r) =>
        r.invoiceId?.invoiceCode ||
        r.advanceId?.advanceCode ||
        '-',
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => r.customerId?.name || '-',
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (r) => (
        <span className="font-bold text-lcw-blue">
          {r.isRefund ? '-' : ''}Rs. {r.amount.toLocaleString('en-IN')}
        </span>
      ),
    },
    {
      key: 'method',
      header: 'Method / Ref',
      render: (r) =>
        `${r.method.replace(/_/g, ' ')}${r.referenceNumber ? ` • ${r.referenceNumber}` : ''}`,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                title: `Receipt Preview — ${r.receiptCode || r.paymentCode}`,
                path: `/finance/payments/${r._id}/pdf`,
                fileName: `${r.receiptCode || r.paymentCode}.pdf`,
              })
            }
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(
                `/finance/payments/${r._id}/pdf`,
                `${r.receiptCode || r.paymentCode}.pdf`,
              )
            }
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            Receipt PDF
          </button>
          {!r.isRefund && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={() => {
                setRefundTarget(r);
                setRefundAmount(String(r.amount));
              }}
              className="text-xs font-bold text-slate-600 hover:underline"
            >
              Refund
            </button>
          )}
        </div>
      ),
    },
  ];

  const expenseColumns: ColumnDef<ExpenseRecord>[] = [
    { key: 'title', header: 'Expense', render: (r) => r.title },
    {
      key: 'category',
      header: 'Category',
      render: (r) => r.category.replace(/_/g, ' '),
    },
    {
      key: 'amount',
      header: 'Amount',
      render: (r) => (
        <span className="font-bold">Rs. {r.amount.toLocaleString('en-IN')}</span>
      ),
    },
    { key: 'vendor', header: 'Vendor', render: (r) => r.vendorName || '-' },
    {
      key: 'status',
      header: 'Approval',
      render: (r) => (
        <StatusBadge status={r.approvalStatus || 'RECORDED'} />
      ),
    },
    {
      key: 'date',
      header: 'Date',
      render: (r) => new Date(r.incurredAt).toLocaleDateString(),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {(r.approvalStatus === 'PENDING_SUPERVISOR' || !r.approvalStatus) &&
            hasPermission('projects.write') && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/finance/expenses/${r._id}/supervisor-review`, {
                    method: 'POST',
                    body: JSON.stringify({ decision: 'APPROVE' }),
                  });
                  expensesTable.reload();
                }}
                className="rounded bg-lcw-blue px-2 py-1 text-[11px] font-bold text-white"
              >
                Supervisor OK
              </button>
            )}
          {r.approvalStatus === 'PENDING_FINANCE' &&
            hasPermission('finance.write') && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/finance/expenses/${r._id}/finance-approve`, {
                    method: 'POST',
                    body: JSON.stringify({ decision: 'APPROVE' }),
                  });
                  expensesTable.reload();
                }}
                className="rounded bg-lcw-navy px-2 py-1 text-[11px] font-bold text-white"
              >
                Finance Approve
              </button>
            )}
        </div>
      ),
    },
  ];

  const techPaymentColumns: ColumnDef<TechnicianPaymentRow>[] = [
    {
      key: 'code',
      header: 'Payment / Slip',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.paymentCode}</p>
          <p className="text-[11px] text-slate-500">{r.slipCode || r.voucherCode || '—'}</p>
        </div>
      ),
    },
    {
      key: 'tech',
      header: 'Technician & Project',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">
            {r.technicianName || r.technicianCode || 'Technician'}
          </p>
          <p className="text-[11px] text-slate-500">
            {r.projectCode ? `${r.projectCode} — ${r.projectTitle}` : r.assignedWork}
          </p>
        </div>
      ),
    },
    {
      key: 'amounts',
      header: 'Payable / Paid / Pending',
      render: (r) => (
        <div className="text-xs">
          <p className="font-bold text-lcw-navy">
            Gross: Rs. {Number(r.grossPayable || 0).toLocaleString('en-IN')}
          </p>
          <p className="text-slate-600">
            Paid: Rs. {Number(r.paidAmount || 0).toLocaleString('en-IN')} • Due: Rs.{' '}
            {Number(r.pendingBalance || 0).toLocaleString('en-IN')}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.approvalStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.approvalStatus === 'PENDING_SUPERVISOR' && hasPermission('projects.write') && (
            <button
              type="button"
              onClick={async () => {
                await apiFetch(`/finance/technician-payments/${r._id}/supervisor-approve`, {
                  method: 'POST',
                });
                techPaymentsTable.reload();
              }}
              className="rounded bg-lcw-blue px-2 py-1 text-[11px] font-bold text-white"
            >
              Supervisor OK
            </button>
          )}
          {r.approvalStatus === 'PENDING_FINANCE' && hasPermission('finance.write') && (
            <button
              type="button"
              onClick={async () => {
                await apiFetch(`/finance/technician-payments/${r._id}/finance-approve`, {
                  method: 'POST',
                });
                techPaymentsTable.reload();
              }}
              className="rounded bg-lcw-navy px-2 py-1 text-[11px] font-bold text-white"
            >
              Finance Approve
            </button>
          )}
          {(r.approvalStatus === 'APPROVED' || r.pendingBalance > 0) &&
            r.approvalStatus !== 'PENDING_SUPERVISOR' &&
            r.approvalStatus !== 'PENDING_FINANCE' &&
            hasPermission('finance.write') && (
              <button
                type="button"
                onClick={() => {
                  setMarkPaidTarget(r);
                  setMarkPaidAmount(String(r.pendingBalance || r.grossPayable));
                }}
                className="rounded bg-lcw-blue px-2 py-1 text-[11px] font-bold text-white"
              >
                Mark Paid
              </button>
            )}
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                title: `Technician Slip — ${r.slipCode || r.paymentCode}`,
                path: `/finance/technician-payments/${r._id}/slip-pdf?inline=true`,
                fileName: `${r.slipCode || r.paymentCode}.pdf`,
              })
            }
            className="rounded border border-lcw-blue px-2 py-1 text-[11px] font-bold text-lcw-blue"
          >
            Slip PDF
          </button>
          <button
            type="button"
            onClick={() =>
              setPdfPreview({
                title: `Payment Voucher — ${r.voucherCode || r.paymentCode}`,
                path: `/finance/technician-payments/${r._id}/voucher-pdf?inline=true`,
                fileName: `${r.voucherCode || r.paymentCode}.pdf`,
              })
            }
            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-bold text-lcw-navy"
          >
            Voucher PDF
          </button>
        </div>
      ),
    },
  ];

  return (
    <CrmShell
      title="Finance, Billing & Collections"
      subtitle="Monthly-sequenced Tax Invoices, Advances, Progress/Final Settlements, Receipts, Refunds & Customer Statements"
      actions={
        hasPermission('finance.write') && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setInvModalOpen(true)}
              className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-lcw-white"
            >
              + Manual / Tax Invoice
            </button>
            <button
              type="button"
              onClick={() => setAdvModalOpen(true)}
              className="rounded-lg border border-lcw-blue px-4 py-2 text-xs font-bold text-lcw-blue"
            >
              + Advance Request
            </button>
            <button
              type="button"
              onClick={() => {
                setMultiPayModalOpen(true);
                const cid = customers[0]?._id || '';
                setMultiCustomerId(cid);
                if (cid) {
                  fetchPaginated<InvoiceRecord>('/finance/invoices', { page: 1, limit: 50 })
                    .then((r) => setMultiCustInvoices(r.data.filter((x) => x.customerId?._id === cid && x.balanceDue > 0)))
                    .catch(() => {});
                }
              }}
              className="rounded-lg border border-lcw-navy px-4 py-2 text-xs font-bold text-lcw-navy"
            >
              + Multi-Invoice Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                setTechModalOpen(true);
                if (technicians.length === 0) {
                  fetchPaginated<TechnicianOpt>('/technicians', { page: 1, limit: 100 })
                    .then((r) => {
                      setTechnicians(r.data);
                      if (r.data[0]) setTechForm((p) => ({ ...p, technicianId: p.technicianId || r.data[0]._id }));
                    })
                    .catch(() => {});
                }
              }}
              className="rounded-lg border border-lcw-blue px-4 py-2 text-xs font-bold text-lcw-blue"
            >
              + Technician Payout
            </button>
            <button
              type="button"
              onClick={() => setExpModalOpen(true)}
              className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-lcw-white"
            >
              + Expense
            </button>
          </div>
        )
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-lcw-navy/20 bg-lcw-white p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}

      {summary && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard
            label="Total Official Invoiced"
            value={`Rs. ${summary.totalInvoiced.toLocaleString('en-IN')}`}
          />
          <KpiCard
            label="Net Actual Collected"
            value={`Rs. ${summary.totalCollected.toLocaleString('en-IN')}`}
          />
          <KpiCard
            label="Outstanding Receivables"
            value={`Rs. ${summary.outstandingBalance.toLocaleString('en-IN')}`}
          />
          <KpiCard
            label="Net Cash Position"
            value={`Rs. ${summary.netCashPosition.toLocaleString('en-IN')}`}
          />
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['invoices', 'Invoices'],
            ['advances', 'Advances'],
            ['payments', 'Receipts & Refunds'],
            ['tech_payments', 'Technician Payments'],
            ['statement', 'Customer Statement'],
            ['expenses', 'Expenses & Claims'],
            ['gst', 'GST Report'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-lg px-4 py-2 text-xs font-bold ${
              tab === key
                ? 'bg-lcw-navy text-lcw-white'
                : 'border border-slate-300 bg-lcw-white text-lcw-navy'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'invoices' && (
        <DataTable
          columns={invoiceColumns}
          rowKey={(r) => r._id}
          {...invoicesTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={invoicesTable.search}
                onChange={invoicesTable.setSearch}
                placeholder="Search invoice code or title..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={invoicesTable.setFilter}
                onResetFilters={invoicesTable.resetAll}
                fields={[
                  {
                    key: 'status',
                    label: 'Status',
                    value: invoicesTable.filters.status,
                    options: Object.values(InvoiceStatus).map((st) => ({
                      value: st,
                      label: st.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab === 'advances' && (
        <DataTable
          columns={advanceColumns}
          rowKey={(r) => r._id}
          {...advancesTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={advancesTable.search}
                onChange={advancesTable.setSearch}
                placeholder="Search advance code or title..."
                className="sm:max-w-xs"
              />
            </div>
          }
        />
      )}
      {tab === 'payments' && (
        <DataTable
          columns={paymentColumns}
          rowKey={(r) => r._id}
          {...paymentsTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={paymentsTable.search}
                onChange={paymentsTable.setSearch}
                placeholder="Search receipt code or reference..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={paymentsTable.setFilter}
                onResetFilters={paymentsTable.resetAll}
                fields={[
                  {
                    key: 'paymentMethod',
                    label: 'Method',
                    value: paymentsTable.filters.paymentMethod,
                    options: Object.values(PaymentMethod).map((m) => ({
                      value: m,
                      label: m.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab === 'expenses' && (
        <DataTable
          columns={expenseColumns}
          rowKey={(r) => r._id}
          {...expensesTable.tableProps}
          toolbar={
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <TableSearch
                value={expensesTable.search}
                onChange={expensesTable.setSearch}
                placeholder="Search expense code, title, or vendor..."
                className="sm:max-w-xs"
              />
              <TableFilters
                onFilterChange={expensesTable.setFilter}
                onResetFilters={expensesTable.resetAll}
                fields={[
                  {
                    key: 'category',
                    label: 'Category',
                    value: expensesTable.filters.category,
                    options: Object.values(ExpenseCategory).map((c) => ({
                      value: c,
                      label: c.replace(/_/g, ' '),
                    })),
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab === 'statement' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-lcw-white p-4">
          <div className="flex items-center gap-3">
            <label className="text-xs font-bold text-lcw-navy">Customer:</label>
            <select
              value={stmtCustomerId}
              onChange={(e) => setStmtCustomerId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerCode} — {c.name}
                </option>
              ))}
            </select>
          </div>
          {statement && (
            <div className="grid gap-3 sm:grid-cols-5 text-xs">
              <div className="rounded-lg bg-lcw-bg p-3">
                <p className="text-slate-500">Official Invoiced</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {statement.totalInvoiced.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-3">
                <p className="text-slate-500">Advances Requested</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {statement.totalAdvanceRequested.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-3">
                <p className="text-slate-500">Gross Paid</p>
                <p className="text-sm font-bold text-lcw-blue">
                  Rs. {statement.totalPaidGross.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg bg-lcw-bg p-3">
                <p className="text-slate-500">Refunds Issued</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {statement.totalRefunded.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="rounded-lg border border-lcw-navy/30 p-3">
                <p className="text-slate-500">Outstanding Balance</p>
                <p className="text-sm font-bold text-lcw-navy">
                  Rs. {statement.outstandingBalance.toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
      {tab === 'tech_payments' && (
        <DataTable
          columns={techPaymentColumns}
          rowKey={(r) => r._id}
          emptyMessage="No technician payment records yet."
          {...techPaymentsTable.tableProps}
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TableSearch
                value={techPaymentsTable.search}
                onChange={techPaymentsTable.setSearch}
                placeholder="Search payment code, ref, work..."
              />
              <TableFilters
                onFilterChange={techPaymentsTable.setFilter}
                onResetFilters={techPaymentsTable.resetAll}
                fields={[
                  {
                    key: 'approvalStatus',
                    label: 'Status',
                    value: techPaymentsTable.filters.approvalStatus,
                    options: [
                      { value: 'PENDING_SUPERVISOR', label: 'Pending Supervisor' },
                      { value: 'PENDING_FINANCE', label: 'Pending Finance' },
                      { value: 'APPROVED', label: 'Approved' },
                      { value: 'PAID', label: 'Paid' },
                    ],
                  },
                ]}
              />
            </div>
          }
        />
      )}
      {tab === 'gst' && (
        <DataTable
          columns={[
            { key: 'month', header: 'Month', render: (r: GstMonthRow) => r.month },
            {
              key: 'count',
              header: 'Tax Invoices',
              render: (r: GstMonthRow) => r.invoiceCount,
            },
            {
              key: 'taxable',
              header: 'Taxable Base',
              render: (r: GstMonthRow) =>
                `Rs. ${r.taxableAmount.toLocaleString('en-IN')}`,
            },
            {
              key: 'gst',
              header: 'GST Collected',
              render: (r: GstMonthRow) =>
                `Rs. ${r.gstAmount.toLocaleString('en-IN')}`,
            },
            {
              key: 'grand',
              header: 'Grand Total',
              render: (r: GstMonthRow) => (
                <span className="font-bold">
                  Rs. {r.grandTotal.toLocaleString('en-IN')}
                </span>
              ),
            },
          ]}
          rows={gstMonths}
          rowKey={(r) => r.month}
        />
      )}

      {/* Manual / Quotation Invoice Modal */}
      <Modal
        open={invModalOpen}
        title="Create Manual / Tax / Proforma Invoice"
        onClose={() => setInvModalOpen(false)}
      >
        <form onSubmit={handleCreateInvoice} className="space-y-3">
          <div className="flex gap-4 rounded-lg bg-lcw-bg p-2.5 text-xs font-bold text-lcw-navy">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                checked={invCustMode === 'existing'}
                onChange={() => setInvCustMode('existing')}
              />
              Existing Customer
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                checked={invCustMode === 'new'}
                onChange={() => setInvCustMode('new')}
              />
              New Customer Inline
            </label>
          </div>

          {invCustMode === 'new' ? (
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                required
                value={invNewName}
                onChange={(e) => setInvNewName(e.target.value)}
                placeholder="Customer Name *"
                className="rounded border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                value={invNewMobile}
                onChange={(e) => setInvNewMobile(e.target.value)}
                placeholder="Mobile *"
                className="rounded border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                value={invNewGst}
                onChange={(e) => setInvNewGst(e.target.value)}
                placeholder="GSTIN (optional)"
                className="rounded border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          ) : (
            <select
              required
              value={invCustomerId}
              onChange={(e) => setInvCustomerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select Customer...</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerCode} — {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <select
              value={invType}
              onChange={(e) => setInvType(e.target.value as InvoiceType)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={InvoiceType.MANUAL_TAX}>Manual Tax Invoice</option>
              <option value={InvoiceType.PROFORMA}>Proforma Invoice</option>
              <option value={InvoiceType.PROGRESS_MILESTONE}>Progress Milestone</option>
              <option value={InvoiceType.ADVANCE_TAX}>Taxable Advance Invoice</option>
            </select>
            <select
              value={invProjectId}
              onChange={(e) => setInvProjectId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Standalone (No Project Required)</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.projectCode} — {p.title}
                </option>
              ))}
            </select>
          </div>

          <select
            value={invQuotationId}
            onChange={(e) => setInvQuotationId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Optional: Copy Items from Approved Quotation...</option>
            {approvedQuotes.map((q) => (
              <option key={q._id} value={q._id}>
                {q.quotationCode} — {q.title} (Rs. {q.grandTotal.toLocaleString('en-IN')})
              </option>
            ))}
          </select>

          {!invQuotationId && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <input
                required
                value={invDesc}
                onChange={(e) => setInvDesc(e.target.value)}
                placeholder="Line item description"
                className="w-full rounded border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-4 gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={invQty}
                  onChange={(e) => setInvQty(e.target.value)}
                  placeholder="Qty"
                  className="rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={invPrice}
                  onChange={(e) => setInvPrice(e.target.value)}
                  placeholder="Rate"
                  className="rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={invDiscount}
                  onChange={(e) => setInvDiscount(e.target.value)}
                  placeholder="Disc %"
                  className="rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="0.1"
                  required
                  value={invGst}
                  onChange={(e) => setInvGst(e.target.value)}
                  placeholder="GST %"
                  className="rounded border border-slate-300 px-2.5 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <input
            value={invTerms}
            onChange={(e) => setInvTerms(e.target.value)}
            placeholder="Payment terms (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
            <input
              type="checkbox"
              checked={invSaveAsDraft}
              onChange={(e) => setInvSaveAsDraft(e.target.checked)}
            />
            Save as Editable Draft (does not consume `LCW-INV-...` sequence number)
          </label>

          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
          >
            {invSaveAsDraft ? 'Save Invoice Draft' : 'Issue Official Invoice'}
          </button>
        </form>
      </Modal>

      {/* Advance Request Modal */}
      <Modal
        open={advModalOpen}
        title="Create Advance Payment Request"
        onClose={() => setAdvModalOpen(false)}
      >
        <form onSubmit={handleCreateAdvance} className="space-y-3">
          <select
            required
            value={advCustomerId}
            onChange={(e) => setAdvCustomerId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.customerCode} — {c.name}
              </option>
            ))}
          </select>
          <select
            value={advProjectId}
            onChange={(e) => setAdvProjectId(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Optional: Link Project...</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.projectCode} — {p.title}
              </option>
            ))}
          </select>
          <input
            required
            value={advTitle}
            onChange={(e) => setAdvTitle(e.target.value)}
            placeholder="Advance Title (e.g. 20% Mobilization Advance)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={advTreatment}
            onChange={(e) => setAdvTreatment(e.target.value as AdvanceTaxTreatment)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value={AdvanceTaxTreatment.ADVANCE_RECEIPT_VOUCHER}>
              GST Advance Receipt Voucher
            </option>
            <option value={AdvanceTaxTreatment.TAXABLE_ADVANCE}>
              Taxable Service Advance
            </option>
            <option value={AdvanceTaxTreatment.NON_TAXABLE_DEPOSIT}>
              Non-Taxable Security Deposit
            </option>
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={advAmount}
              onChange={(e) => setAdvAmount(e.target.value)}
              placeholder="Advance Amount (INR)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={advGst}
              onChange={(e) => setAdvGst(e.target.value)}
              placeholder="GST %"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-lcw-navy">
            <input
              type="checkbox"
              checked={advIssueNow}
              onChange={(e) => setAdvIssueNow(e.target.checked)}
            />
            Issue formal `LCW-ADV-...` document number immediately
          </label>
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
          >
            Save Advance Request
          </button>
        </form>
      </Modal>

      {/* Record Payment Modal (Invoice or Advance) */}
      <Modal
        open={Boolean(payTargetInvoice || payTargetAdvance)}
        title={
          payTargetInvoice
            ? `Record Payment — ${payTargetInvoice.invoiceCode}`
            : payTargetAdvance
              ? `Record Advance Payment — ${payTargetAdvance.advanceCode}`
              : ''
        }
        onClose={() => {
          setPayTargetInvoice(null);
          setPayTargetAdvance(null);
        }}
      >
        {(payTargetInvoice || payTargetAdvance) && (
          <form onSubmit={handleRecordPayment} className="space-y-4">
            <p className="text-xs font-semibold text-slate-600">
              Remaining Balance Due: Rs.{' '}
              {(
                payTargetInvoice?.balanceDue ??
                payTargetAdvance?.balanceDue ??
                0
              ).toLocaleString('en-IN')}
            </p>
            <input
              type="number"
              min="0.01"
              max={payTargetInvoice?.balanceDue ?? payTargetAdvance?.balanceDue}
              step="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="Amount"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(PaymentMethod).map((m) => (
                <option key={m} value={m}>
                  {m.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            {payMethod === PaymentMethod.OTHER && (
              <input
                value={payCustomLabel}
                onChange={(e) => setPayCustomLabel(e.target.value)}
                placeholder="Specify payment method label"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            )}
            <input
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="UTR / Cheque / UPI Transaction Reference"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-blue py-2.5 text-sm font-bold text-lcw-white"
            >
              Issue Official Receipt (`LCW-RCP-...`)
            </button>
          </form>
        )}
      </Modal>

      {/* Authorized Refund Modal */}
      <Modal
        open={Boolean(refundTarget)}
        title={
          refundTarget
            ? `Authorize Refund — ${refundTarget.receiptCode || refundTarget.paymentCode}`
            : ''
        }
        onClose={() => setRefundTarget(null)}
      >
        {refundTarget && (
          <form onSubmit={handleRecordRefund} className="space-y-3">
            <input
              type="number"
              min="0.01"
              max={refundTarget.amount}
              step="0.01"
              required
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Refund Amount"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(PaymentMethod).map((m) => (
                <option key={m} value={m}>
                  {m.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              required
              minLength={3}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="Authorized refund reason *"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white"
            >
              Authorize & Record Refund
            </button>
          </form>
        )}
      </Modal>

      {/* Expense Modal */}
      <Modal
        open={expModalOpen}
        title="Record Operational Expense"
        onClose={() => setExpModalOpen(false)}
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <input
            required
            value={expTitle}
            onChange={(e) => setExpTitle(e.target.value)}
            placeholder="Expense title (e.g., Wire rope & sheaves procurement)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={expCategory}
            onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {Object.values(ExpenseCategory).map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0.01"
            step="0.01"
            required
            value={expAmount}
            onChange={(e) => setExpAmount(e.target.value)}
            placeholder="Amount (INR)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            value={expVendor}
            onChange={(e) => setExpVendor(e.target.value)}
            placeholder="Vendor / Supplier name (optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2.5 text-sm font-bold text-lcw-white"
          >
            Record Expense
          </button>
        </form>
      </Modal>

      <PdfPreviewModal
        open={Boolean(pdfPreview)}
        title={pdfPreview?.title || ''}
        fileName={pdfPreview?.fileName}
        pdfPath={pdfPreview?.path}
        onClose={() => setPdfPreview(null)}
      />

      {/* Multi-Invoice Receipt Modal */}
      <Modal
        open={multiPayModalOpen}
        title="Record Multi-Invoice Customer Payment"
        onClose={() => setMultiPayModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              const allocations = Object.entries(multiAllocs)
                .map(([invoiceId, val]) => ({ invoiceId, amount: Number(val || 0) }))
                .filter((a) => a.amount > 0);
              const total = allocations.reduce((s, a) => s + a.amount, 0);
              await apiFetch('/finance/payments', {
                method: 'POST',
                body: JSON.stringify({
                  customerId: multiCustomerId,
                  amount: total,
                  method: multiMethod,
                  referenceNumber: multiRef.trim() || undefined,
                  allocations,
                }),
              });
              setMultiPayModalOpen(false);
              setMultiAllocs({});
              setMultiRef('');
              paymentsTable.reload();
              invoicesTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Payment allocation failed');
            }
          }}
          className="space-y-3 text-xs"
        >
          <select
            required
            value={multiCustomerId}
            onChange={(e) => {
              const cid = e.target.value;
              setMultiCustomerId(cid);
              setMultiAllocs({});
              fetchPaginated<InvoiceRecord>('/finance/invoices', { page: 1, limit: 50 })
                .then((r) => setMultiCustInvoices(r.data.filter((x) => x.customerId?._id === cid && x.balanceDue > 0)))
                .catch(() => {});
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">Select Customer</option>
            {customers.map((c) => (
              <option key={c._id} value={c._id}>
                {c.customerCode} — {c.name}
              </option>
            ))}
          </select>
          <div className="max-h-48 space-y-2 overflow-auto rounded border border-slate-200 p-2">
            {multiCustInvoices.length === 0 ? (
              <p className="text-slate-500">No open balance invoices for this customer.</p>
            ) : (
              multiCustInvoices.map((inv) => (
                <div key={inv._id} className="flex items-center justify-between gap-2">
                  <span>
                    <b>{inv.invoiceCode}</b> (Due: Rs. {inv.balanceDue.toLocaleString('en-IN')})
                  </span>
                  <input
                    type="number"
                    min="0"
                    max={inv.balanceDue}
                    step="0.01"
                    value={multiAllocs[inv._id] || ''}
                    onChange={(e) =>
                      setMultiAllocs((prev) => ({ ...prev, [inv._id]: e.target.value }))
                    }
                    placeholder="Allocate INR"
                    className="w-28 rounded border border-slate-300 px-2 py-1"
                  />
                </div>
              ))
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={multiMethod}
              onChange={(e) => setMultiMethod(e.target.value as PaymentMethod)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              {Object.values(PaymentMethod).map((m) => (
                <option key={m} value={m}>
                  {m.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              value={multiRef}
              onChange={(e) => setMultiRef(e.target.value)}
              placeholder="UTR / Cheque Ref"
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white"
          >
            Generate Receipt Across Selected Invoices
          </button>
        </form>
      </Modal>

      {/* Technician Payout Modal */}
      <Modal
        open={techModalOpen}
        title="Create Project-Wise Technician Payment"
        onClose={() => setTechModalOpen(false)}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError(null);
            try {
              await apiFetch('/finance/technician-payments', {
                method: 'POST',
                body: JSON.stringify({
                  ...techForm,
                  projectId: techForm.projectId || undefined,
                  agreedAmount: Number(techForm.agreedAmount || 0),
                  advancePaid: Number(techForm.advancePaid || 0),
                  travelExpenses: Number(techForm.travelExpenses || 0),
                }),
              });
              setTechModalOpen(false);
              techPaymentsTable.reload();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Failed to create payout');
            }
          }}
          className="space-y-3 text-xs"
        >
          <select
            required
            value={techForm.technicianId}
            onChange={(e) =>
              setTechForm((p) => ({ ...p, technicianId: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">Select Technician</option>
            {technicians.map((t) => (
              <option key={t._id} value={t._id}>
                {t.technicianCode} —{' '}
                {t.fullName || `${t.firstName || ''} ${t.lastName || ''}`.trim()}
              </option>
            ))}
          </select>
          <select
            value={techForm.projectId}
            onChange={(e) =>
              setTechForm((p) => ({ ...p, projectId: e.target.value }))
            }
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          >
            <option value="">Project (Optional)</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.projectCode} — {p.title}
              </option>
            ))}
          </select>
          <input
            required
            value={techForm.assignedWork}
            onChange={(e) =>
              setTechForm((p) => ({ ...p, assignedWork: e.target.value }))
            }
            placeholder="Assigned Work Description"
            className="w-full rounded-lg border border-slate-300 px-3 py-2"
          />
          <div className="grid grid-cols-3 gap-2">
            <input
              type="number"
              min="0"
              value={techForm.agreedAmount}
              onChange={(e) =>
                setTechForm((p) => ({ ...p, agreedAmount: e.target.value }))
              }
              placeholder="Agreed INR"
              className="rounded-lg border border-slate-300 px-2.5 py-2"
            />
            <input
              type="number"
              min="0"
              value={techForm.advancePaid}
              onChange={(e) =>
                setTechForm((p) => ({ ...p, advancePaid: e.target.value }))
              }
              placeholder="Advance Paid"
              className="rounded-lg border border-slate-300 px-2.5 py-2"
            />
            <input
              type="number"
              min="0"
              value={techForm.travelExpenses}
              onChange={(e) =>
                setTechForm((p) => ({ ...p, travelExpenses: e.target.value }))
              }
              placeholder="Travel Exp"
              className="rounded-lg border border-slate-300 px-2.5 py-2"
            />
          </div>
          <button
            type="submit"
            className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white"
          >
            Submit for Supervisor Approval
          </button>
        </form>
      </Modal>

      {/* Mark Technician Paid Modal */}
      <Modal
        open={Boolean(markPaidTarget)}
        title={markPaidTarget ? `Disburse Payout — ${markPaidTarget.paymentCode}` : ''}
        onClose={() => setMarkPaidTarget(null)}
      >
        {markPaidTarget && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError(null);
              try {
                await apiFetch(`/finance/technician-payments/${markPaidTarget._id}/mark-paid`, {
                  method: 'POST',
                  body: JSON.stringify({
                    paidAmount: Number(markPaidAmount),
                    paymentMethod: markPaidMethod,
                    transactionRef: markPaidRef.trim(),
                  }),
                });
                setMarkPaidTarget(null);
                setMarkPaidRef('');
                techPaymentsTable.reload();
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Disbursement failed');
              }
            }}
            className="space-y-3 text-xs"
          >
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={markPaidAmount}
              onChange={(e) => setMarkPaidAmount(e.target.value)}
              placeholder="Paid Amount (INR)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={markPaidMethod}
              onChange={(e) => setMarkPaidMethod(e.target.value as PaymentMethod)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              {Object.values(PaymentMethod).map((m) => (
                <option key={m} value={m}>
                  {m.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <input
              required
              minLength={2}
              value={markPaidRef}
              onChange={(e) => setMarkPaidRef(e.target.value)}
              placeholder="UTR / Bank Transfer Reference *"
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-lcw-navy py-2.5 font-bold text-white"
            >
              Confirm Payout & Generate Payment Slip
            </button>
          </form>
        )}
      </Modal>
    </CrmShell>
  );
}
