'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  amountInWordsInr,
  BusinessDivision,
  type CctvWorksContractData,
  computeDocumentPricing,
  createDefaultCctvWorksContractData,
  createDefaultElectricalWorksContractData,
  createDefaultWorksContractAgreementData,
  DOCUMENT_STUDIO_CATALOG,
  DocumentCategory,
  DocumentGroup,
  type DocumentStudioCatalogEntry,
  type DocumentTemplateEffectiveConfig,
  type ElectricalWorksContractData,
  GstSupplyType,
  mergeCctvWorksContractData,
  mergeElectricalWorksContractData,
  mergeWorksContractAgreementData,
  PdfTemplateType,
  QuotationItemType,
  resolveDefaultDocumentTemplate,
  UserRole,
  type WorksContractAgreementData,
} from '@lcw/shared';
import { CrmShell } from '../../components/CrmShell';
import { ColumnDef, DataTable } from '../../components/DataTable';
import {
  CctvWorksContractFields,
  ElectricalWorksContractFields,
} from '../../components/DepartmentWorksContractFields';
import { Modal } from '../../components/Modal';
import { PdfPreviewModal } from '../../components/PdfPreviewModal';
import { StatusBadge } from '../../components/StatusBadge';
import { WorksContractForm } from '../../components/WorksContractForm';
import { TableFilters } from '../../components/ui/TableFilters';
import { TableSearch } from '../../components/ui/TableSearch';
import { useAuth } from '../../hooks/useAuth';
import { useServerTable } from '../../hooks/usePaginatedQuery';
import {
  apiFetch,
  downloadApiFile,
  fetchPaginated,
  getApiBaseUrl,
} from '../../modules/api-client';

interface OptionItem {
  _id: string;
  customerCode?: string;
  projectCode?: string;
  name?: string;
  title?: string;
  primaryMobile?: string;
  email?: string;
  billingAddress?: string;
  gstNumber?: string;
  division?: BusinessDivision;
}

interface DocumentVersion {
  version: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
  note?: string;
}

interface DocumentRecordItem {
  _id: string;
  documentCode: string;
  category: DocumentCategory;
  title: string;
  referenceCode?: string;
  currentVersion: number;
  customerId?: { _id: string; customerCode: string; name: string };
  projectId?: { _id: string; projectCode: string; title: string };
  versions: DocumentVersion[];
  createdAt: string;
}

interface StudioDocumentRow {
  _id: string;
  documentNumber: string;
  templateType: PdfTemplateType;
  group: DocumentGroup;
  division: BusinessDivision;
  title: string;
  referenceCode?: string;
  status: string;
  revisionNumber: number;
  partySnapshot?: Record<string, string>;
  projectSnapshot?: Record<string, string>;
  fieldValues?: Record<string, string>;
  contractData?: Record<string, unknown>;
  items?: LineRow[];
  discountPercent?: number;
  gstRatePercent?: number;
  supplyType?: GstSupplyType;
  placeOfSupply?: string;
  otherCharges?: number;
  applyRoundOff?: boolean;
  pricing?: { grandTotal?: number };
  paymentTerms?: string;
  terms?: string[];
  cancellationReason?: string;
  history?: Array<{
    action: string;
    actorName?: string;
    reason?: string;
    at: string;
  }>;
  shareHistory?: Array<{
    channel: string;
    recipient?: string;
    sharedBy?: string;
    sharedAt: string;
  }>;
  createdAt: string;
}

interface LineRow {
  itemType: QuotationItemType;
  description: string;
  hsnSac: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  discountPercent: number;
}

const GROUP_LABELS: Record<DocumentGroup, string> = {
  [DocumentGroup.CUSTOMER]: 'Customer Documents (12)',
  [DocumentGroup.TECHNICIAN]: 'Technician Documents (8)',
  [DocumentGroup.PROJECT]: 'Project Documents (12)',
  [DocumentGroup.SERVICE_AMC]: 'Service & AMC (7)',
  [DocumentGroup.PURCHASE]: 'Purchase & Stock (7)',
};

export default function DocumentsStudioPage() {
  const { user, loading, hasPermission } = useAuth();
  const canReadProjects = hasPermission('projects.read');
  const canReadCustomers = hasPermission('customers.read');
  const canManageTemplates =
    user?.role === UserRole.SUPER_ADMIN ||
    hasPermission('templates.manage') ||
    hasPermission('settings.payment.manage');

  const [tab, setTab] = useState<'create' | 'documents' | 'templates' | 'repository'>(
    'documents',
  );
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Catalog visible to current user
  const visibleCatalog = useMemo<readonly DocumentStudioCatalogEntry[]>(
    () =>
      DOCUMENT_STUDIO_CATALOG.filter(
        (entry) =>
          user?.role === UserRole.SUPER_ADMIN ||
          hasPermission(entry.requiredReadPermission),
      ),
    [user, hasPermission],
  );

  // 1. Studio Documents List (loaded only on 'documents' tab)
  const studioTable = useServerTable<
    StudioDocumentRow,
    { group: string; templateType: string; status: string; division: string }
  >({
    endpoint: '/document-studio/documents',
    enabled: !loading && Boolean(user) && tab === 'documents',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { group: '', templateType: '', status: '', division: '' },
  });

  // 2. Central File Repository List (loaded only on 'repository' tab)
  const repoTable = useServerTable<
    DocumentRecordItem,
    { category: string; customerId: string }
  >({
    endpoint: '/documents',
    enabled: !loading && Boolean(user) && canReadProjects && tab === 'repository',
    initialSortBy: 'createdAt',
    initialSortOrder: 'desc',
    initialFilters: { category: '', customerId: '' },
  });

  const error = localError || studioTable.error || repoTable.error;

  // Shared Dropdown Options (fetched once when needed on create/repository tab)
  const [customers, setCustomers] = useState<OptionItem[]>([]);
  const [projects, setProjects] = useState<OptionItem[]>([]);
  const [optionsLoaded, setOptionsLoaded] = useState(false);

  // Creator / Editor State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<DocumentGroup>(
    DocumentGroup.CUSTOMER,
  );
  const [templateType, setTemplateType] = useState<PdfTemplateType>(
    PdfTemplateType.QUOTATION,
  );
  const [division, setDivision] = useState<BusinessDivision>(
    BusinessDivision.LIFTS_ELEVATORS,
  );
  const [activeTemplate, setActiveTemplate] =
    useState<DocumentTemplateEffectiveConfig>(() =>
      resolveDefaultDocumentTemplate(
        PdfTemplateType.QUOTATION,
        BusinessDivision.LIFTS_ELEVATORS,
      ),
    );
  const [title, setTitle] = useState('Elevator Commercial Proposal');
  const [referenceCode, setReferenceCode] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyEmail, setPartyEmail] = useState('');
  const [partyAddress, setPartyAddress] = useState('');
  const [partyGstin, setPartyGstin] = useState('');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [supplyType, setSupplyType] = useState<GstSupplyType>(
    GstSupplyType.INTRA_STATE,
  );
  const [placeOfSupply, setPlaceOfSupply] = useState('Telangana (36)');
  const [gstRatePercent, setGstRatePercent] = useState('18');
  const [discountPercent, setDiscountPercent] = useState('0');
  const [otherCharges, setOtherCharges] = useState('0');
  const [applyRoundOff, setApplyRoundOff] = useState(true);
  const [dueDate, setDueDate] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [termsText, setTermsText] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [contractData, setContractData] = useState<WorksContractAgreementData>(() =>
    createDefaultWorksContractAgreementData(),
  );
  const [cctvContractData, setCctvContractData] = useState<CctvWorksContractData>(() =>
    createDefaultCctvWorksContractData(),
  );
  const [electricalContractData, setElectricalContractData] =
    useState<ElectricalWorksContractData>(() =>
      createDefaultElectricalWorksContractData(),
    );
  const [lines, setLines] = useState<LineRow[]>([
    {
      itemType: QuotationItemType.SERVICE,
      description: 'Supply, Installation & Commissioning Package',
      hsnSac: '8428',
      quantity: 1,
      unit: 'Set',
      unitPrice: 450000,
      discountPercent: 0,
    },
  ]);

  // Preview Modal State
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewTitle, setPreviewTitle] = useState('A4 Document Preview');
  const [previewPdfPath, setPreviewPdfPath] = useState<string | undefined>(undefined);
  const [previewPayload, setPreviewPayload] = useState<
    Record<string, unknown> | undefined
  >(undefined);

  // History / Cancel / Template Manager States
  const [historyDoc, setHistoryDoc] = useState<StudioDocumentRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<StudioDocumentRow | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Template Manager Form State
  const [tplTypeEdit, setTplTypeEdit] = useState<PdfTemplateType>(
    PdfTemplateType.QUOTATION,
  );
  const [tplDivEdit, setTplDivEdit] = useState<BusinessDivision>(
    BusinessDivision.LIFTS_ELEVATORS,
  );
  const [tplForm, setTplForm] = useState<DocumentTemplateEffectiveConfig>(() =>
    resolveDefaultDocumentTemplate(
      PdfTemplateType.QUOTATION,
      BusinessDivision.LIFTS_ELEVATORS,
    ),
  );
  const [tplTermsInput, setTplTermsInput] = useState('');

  // Repository Upload Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [repoSelected, setRepoSelected] = useState<DocumentRecordItem | null>(null);
  const [repoCategory, setRepoCategory] = useState<DocumentCategory>(
    DocumentCategory.WORK_COMPLETION_CERTIFICATE,
  );
  const [repoTitle, setRepoTitle] = useState('');
  const [repoRef, setRepoRef] = useState('');
  const [repoFile, setRepoFile] = useState<File | null>(null);
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionNote, setVersionNote] = useState('');

  const activeCatalogEntry = useMemo(
    () =>
      visibleCatalog.find((e) => e.templateType === templateType) ||
      visibleCatalog[0] ||
      DOCUMENT_STUDIO_CATALOG[0],
    [visibleCatalog, templateType],
  );

  const loadCustomerProjectOptions = useCallback(async () => {
    if (optionsLoaded || loading || !user) return;
    setOptionsLoaded(true);
    try {
      const [cRes, pRes] = await Promise.all([
        canReadCustomers
          ? fetchPaginated<OptionItem>('/customers', { page: 1, limit: 100 }).catch(
              () => ({ data: [] as OptionItem[] }),
            )
          : Promise.resolve({ data: [] as OptionItem[] }),
        canReadProjects
          ? fetchPaginated<OptionItem>('/projects', { page: 1, limit: 100 }).catch(
              () => ({ data: [] as OptionItem[] }),
            )
          : Promise.resolve({ data: [] as OptionItem[] }),
      ]);
      setCustomers(cRes.data);
      setProjects(pRes.data);
    } catch {
      // Optional dropdown enrichment
    }
  }, [optionsLoaded, loading, user, canReadCustomers, canReadProjects]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const divParam = sp.get('division') as BusinessDivision | null;
    const validDiv =
      divParam && Object.values(BusinessDivision).includes(divParam)
        ? divParam
        : null;
    const tplParam = sp.get('templateType') || sp.get('template');
    const validTpl =
      tplParam && Object.values(PdfTemplateType).includes(tplParam as PdfTemplateType)
        ? (tplParam as PdfTemplateType)
        : null;

    if (validDiv) {
      studioTable.setFilter('division', validDiv);
      setDivision(validDiv);
    }
    if (validTpl) {
      studioTable.setFilter('templateType', validTpl);
      setTemplateType(validTpl);
      if (validTpl === PdfTemplateType.AGREEMENT) {
        setSelectedGroup(DocumentGroup.CUSTOMER);
        setTitle(
          validDiv === BusinessDivision.CCTV_SECURITY
            ? 'CCTV & Security Systems Works Contract Agreement'
            : validDiv === BusinessDivision.ELECTRICAL
              ? 'Electrical Services Works Contract Agreement'
              : 'Elevator Works Contract Agreement',
        );
      }
    }
    if (sp.get('new') === '1') {
      setEditingId(null);
      setTab('create');
    }
  }, []);

  useEffect(() => {
    if (tab === 'create' || tab === 'repository') {
      loadCustomerProjectOptions();
    }
  }, [tab, loadCustomerProjectOptions]);

  const loadEffectiveTemplate = useCallback(
    async (tpl: PdfTemplateType, div: BusinessDivision) => {
      if (loading || !user) return;
      try {
        const res = await apiFetch<DocumentTemplateEffectiveConfig>(
          `/document-studio/templates?templateType=${encodeURIComponent(tpl)}&division=${encodeURIComponent(div)}`,
        );
        setActiveTemplate(res);
        setTermsText((prev) => (editingId ? prev : res.defaultTerms.join('\n')));
      } catch {
        const fallback = resolveDefaultDocumentTemplate(tpl, div);
        setActiveTemplate(fallback);
        setTermsText((prev) =>
          editingId ? prev : fallback.defaultTerms.join('\n'),
        );
      }
    },
    [loading, user, editingId],
  );

  useEffect(() => {
    if (tab === 'create') {
      loadEffectiveTemplate(templateType, division);
    }
  }, [tab, templateType, division, loadEffectiveTemplate]);

  const loadTemplateForEditor = useCallback(
    async (tpl: PdfTemplateType, div: BusinessDivision) => {
      if (!canManageTemplates || loading || !user) return;
      try {
        const res = await apiFetch<DocumentTemplateEffectiveConfig>(
          `/document-studio/templates?templateType=${encodeURIComponent(tpl)}&division=${encodeURIComponent(div)}`,
        );
        setTplForm(res);
        setTplTermsInput(res.defaultTerms.join('\n'));
      } catch {
        const fallback = resolveDefaultDocumentTemplate(tpl, div);
        setTplForm(fallback);
        setTplTermsInput(fallback.defaultTerms.join('\n'));
      }
    },
    [canManageTemplates, loading, user],
  );

  useEffect(() => {
    if (tab === 'templates' && canManageTemplates) {
      loadTemplateForEditor(tplTypeEdit, tplDivEdit);
    }
  }, [tab, tplTypeEdit, tplDivEdit, canManageTemplates, loadTemplateForEditor]);

  const pricingPreview = useMemo(
    () =>
      computeDocumentPricing({
        items: lines.map((l) => ({
          itemType: l.itemType,
          description: l.description || 'Item',
          hsnSac: l.hsnSac,
          quantity: Number(l.quantity) || 1,
          unit: l.unit || 'unit',
          unitPrice: Number(l.unitPrice) || 0,
          discountPercent: Number(l.discountPercent) || 0,
        })),
        discountPercent: Number(discountPercent) || 0,
        gstRatePercent: activeCatalogEntry.supportsTax
          ? Number(gstRatePercent) || 0
          : 0,
        supplyType,
        otherCharges: Number(otherCharges) || 0,
        applyRoundOff,
      }),
    [
      lines,
      discountPercent,
      gstRatePercent,
      supplyType,
      otherCharges,
      applyRoundOff,
      activeCatalogEntry.supportsTax,
    ],
  );

  function handleCustomerSelect(cid: string) {
    setCustomerId(cid);
    const cust = customers.find((c) => c._id === cid);
    if (cust) {
      setPartyName(cust.name || '');
      setPartyPhone(cust.primaryMobile || '');
      setPartyEmail(cust.email || '');
      setPartyAddress(cust.billingAddress || '');
      setPartyGstin(cust.gstNumber || '');
    }
  }

  function syncContractFromHeader() {
    const cust = customers.find((c) => c._id === customerId);
    const proj = projects.find((p) => p._id === projectId);
    if (division === BusinessDivision.CCTV_SECURITY) {
      setCctvContractData((prev) => ({
        ...prev,
        customerDetails: {
          ...prev.customerDetails,
          customerName: partyName.trim() || prev.customerDetails.customerName,
          companyOrganization:
            cust?.name || prev.customerDetails.companyOrganization,
          projectAddress:
            partyAddress.trim() || prev.customerDetails.projectAddress,
          mobile: partyPhone.trim() || prev.customerDetails.mobile,
          email: partyEmail.trim() || prev.customerDetails.email,
          gstin: partyGstin.trim() || prev.customerDetails.gstin,
        },
        projectDetails: {
          ...prev.projectDetails,
          projectName: proj?.title || prev.projectDetails.projectName,
        },
        contractValue:
          pricingPreview.grandTotal > 0
            ? {
                ...prev.contractValue,
                basicAmount: pricingPreview.subtotal,
                discount: pricingPreview.discountAmount,
                gst: pricingPreview.gstAmount,
                additionalCharges: pricingPreview.otherCharges,
                totalContractValue: pricingPreview.grandTotal,
                amountInWords: amountInWordsInr(pricingPreview.grandTotal),
              }
            : prev.contractValue,
      }));
      return;
    }

    if (division === BusinessDivision.ELECTRICAL) {
      setElectricalContractData((prev) => ({
        ...prev,
        customerDetails: {
          ...prev.customerDetails,
          customerName: partyName.trim() || prev.customerDetails.customerName,
          companyOrganization:
            cust?.name || prev.customerDetails.companyOrganization,
          projectAddress:
            partyAddress.trim() || prev.customerDetails.projectAddress,
          mobile: partyPhone.trim() || prev.customerDetails.mobile,
          email: partyEmail.trim() || prev.customerDetails.email,
          gstin: partyGstin.trim() || prev.customerDetails.gstin,
        },
        projectDetails: {
          ...prev.projectDetails,
          projectName: proj?.title || prev.projectDetails.projectName,
        },
        contractValue:
          pricingPreview.grandTotal > 0
            ? {
                ...prev.contractValue,
                basicAmount: pricingPreview.subtotal,
                discount: pricingPreview.discountAmount,
                gst: pricingPreview.gstAmount,
                additionalApprovedCharges: pricingPreview.otherCharges,
                totalContractValue: pricingPreview.grandTotal,
                amountInWords: amountInWordsInr(pricingPreview.grandTotal),
              }
            : prev.contractValue,
      }));
      return;
    }

    setContractData((prev) => ({
      ...prev,
      documentControl: {
        ...prev.documentControl,
        customerId: cust?.customerCode || prev.documentControl.customerId,
        projectName: proj?.title || prev.documentControl.projectName,
        quotationNumber:
          fieldValues.quotationRef || prev.documentControl.quotationNumber,
        workOrderNumber:
          fieldValues.workOrderRef || prev.documentControl.workOrderNumber,
        salesRepresentative:
          fieldValues.salesRepresentative || prev.documentControl.salesRepresentative,
      },
      parties: {
        ...prev.parties,
        customerName: partyName.trim() || prev.parties.customerName,
        customerAddress: partyAddress.trim() || prev.parties.customerAddress,
        customerMobile: partyPhone.trim() || prev.parties.customerMobile,
        customerEmail: partyEmail.trim() || prev.parties.customerEmail,
        customerGstin: partyGstin.trim() || prev.parties.customerGstin,
      },
      pricingSummary:
        pricingPreview.grandTotal > 0
          ? {
              ...prev.pricingSummary,
              basicContractValue: pricingPreview.subtotal,
              discount: pricingPreview.discountAmount,
              taxableAmount: pricingPreview.taxableAmount,
              gst: pricingPreview.gstAmount,
              additionalApprovedCharges: pricingPreview.otherCharges,
              totalContractValue: pricingPreview.grandTotal,
              amountInWords: amountInWordsInr(pricingPreview.grandTotal),
            }
          : prev.pricingSummary,
    }));
  }

  function buildStudioPayload(issueImmediately: boolean) {
    const proj = projects.find((p) => p._id === projectId);
    const activeContractData =
      division === BusinessDivision.CCTV_SECURITY
        ? cctvContractData
        : division === BusinessDivision.ELECTRICAL
          ? electricalContractData
          : contractData;
    return {
      templateType,
      division,
      title: title.trim() || activeCatalogEntry.label,
      referenceCode: referenceCode.trim() || undefined,
      customerId: customerId || undefined,
      projectId: projectId || undefined,
      partySnapshot: {
        name: partyName.trim() || 'Customer',
        phone: partyPhone.trim() || undefined,
        email: partyEmail.trim() || undefined,
        billingAddress: partyAddress.trim() || undefined,
        gstin: partyGstin.trim() || undefined,
      },
      projectName: proj?.title,
      projectCode: proj?.projectCode,
      fieldValues,
      ...(templateType === PdfTemplateType.AGREEMENT
        ? { contractData: activeContractData }
        : {}),
      items: activeCatalogEntry.supportsLineItems
        ? lines.map((l) => ({
            ...l,
            quantity: Number(l.quantity) || 1,
            unitPrice: Number(l.unitPrice) || 0,
            discountPercent: Number(l.discountPercent) || 0,
          }))
        : [],
      discountPercent: Number(discountPercent) || 0,
      gstRatePercent: activeCatalogEntry.supportsTax
        ? Number(gstRatePercent) || 0
        : 0,
      supplyType,
      placeOfSupply: placeOfSupply.trim() || undefined,
      otherCharges: Number(otherCharges) || 0,
      applyRoundOff,
      dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
      validUntil: validUntil ? new Date(validUntil).toISOString() : undefined,
      paymentTerms: paymentTerms.trim() || undefined,
      terms: termsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean),
      internalNotes: internalNotes.trim() || undefined,
      issueImmediately,
    };
  }

  function openDraftPreview() {
    setLocalError(null);
    const payload = buildStudioPayload(false);
    setPreviewTitle(`${activeTemplate.heading} — Draft Preview`);
    setPreviewPdfPath(undefined);
    setPreviewPayload({
      ...payload,
      customerName: payload.partySnapshot.name,
      customerPhone: payload.partySnapshot.phone,
      customerEmail: payload.partySnapshot.email,
      customerAddress: payload.partySnapshot.billingAddress,
      customerGstin: payload.partySnapshot.gstin,
      documentTitle: activeTemplate.heading,
      documentBadge: activeTemplate.subheading,
      status: 'DRAFT',
    });
    setPreviewOpen(true);
  }

  async function handleSaveDocument(issueNow: boolean) {
    setLocalError(null);
    setNotice(null);
    setBusy(true);
    try {
      const payload = buildStudioPayload(issueNow);
      if (editingId) {
        const updated = await apiFetch<StudioDocumentRow>(
          `/document-studio/documents/${editingId}`,
          {
            method: 'PATCH',
            body: JSON.stringify(payload),
          },
        );
        setNotice(`Updated draft ${updated.documentNumber}.`);
        setEditingId(null);
      } else {
        const created = await apiFetch<StudioDocumentRow>(
          '/document-studio/documents',
          {
            method: 'POST',
            body: JSON.stringify(payload),
          },
        );
        setNotice(
          `Created ${created.documentNumber} (${created.status}).`,
        );
      }
      setTab('documents');
      studioTable.reload();
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Unable to save document',
      );
    } finally {
      setBusy(false);
    }
  }

  function startEditDraft(row: StudioDocumentRow) {
    const entry =
      DOCUMENT_STUDIO_CATALOG.find((e) => e.templateType === row.templateType) ||
      DOCUMENT_STUDIO_CATALOG[0];
    setEditingId(row._id);
    setSelectedGroup(entry.group);
    setTemplateType(row.templateType);
    setDivision(row.division || BusinessDivision.LIFTS_ELEVATORS);
    setTitle(row.title);
    setReferenceCode(row.referenceCode || '');
    setPartyName(row.partySnapshot?.name || '');
    setPartyPhone(row.partySnapshot?.phone || '');
    setPartyEmail(row.partySnapshot?.email || '');
    setPartyAddress(row.partySnapshot?.billingAddress || '');
    setPartyGstin(row.partySnapshot?.gstin || '');
    setFieldValues(row.fieldValues || {});
    if (row.division === BusinessDivision.CCTV_SECURITY) {
      setCctvContractData(
        mergeCctvWorksContractData(
          createDefaultCctvWorksContractData(),
          row.contractData || {},
        ),
      );
    } else if (row.division === BusinessDivision.ELECTRICAL) {
      setElectricalContractData(
        mergeElectricalWorksContractData(
          createDefaultElectricalWorksContractData(),
          row.contractData || {},
        ),
      );
    } else {
      setContractData(
        mergeWorksContractAgreementData(
          createDefaultWorksContractAgreementData(),
          row.contractData || {},
        ),
      );
    }
    if (Array.isArray(row.items) && row.items.length > 0) setLines(row.items);
    setDiscountPercent(String(row.discountPercent ?? 0));
    setGstRatePercent(String(row.gstRatePercent ?? 18));
    setSupplyType(row.supplyType || GstSupplyType.INTRA_STATE);
    setPlaceOfSupply(row.placeOfSupply || 'Telangana (36)');
    setOtherCharges(String(row.otherCharges ?? 0));
    setApplyRoundOff(row.applyRoundOff !== false);
    setPaymentTerms(row.paymentTerms || '');
    setTermsText((row.terms || []).join('\n'));
    setTab('create');
  }

  async function runDocAction(
    id: string,
    action: 'duplicate' | 'revise' | 'approve',
  ) {
    setLocalError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch<StudioDocumentRow>(
        `/document-studio/documents/${id}/${action}`,
        { method: 'POST' },
      );
      setNotice(`Document ${res.documentNumber} (${res.status}) updated.`);
      studioTable.reload();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusy(false);
    }
  }

  async function submitCancel() {
    if (!cancelTarget) return;
    setLocalError(null);
    setBusy(true);
    try {
      await apiFetch(`/document-studio/documents/${cancelTarget._id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      setNotice(`Cancelled ${cancelTarget.documentNumber}.`);
      setCancelTarget(null);
      setCancelReason('');
      studioTable.reload();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Cancel failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleShare(
    row: StudioDocumentRow,
    channel: 'WHATSAPP' | 'EMAIL',
  ) {
    setLocalError(null);
    try {
      const res = await apiFetch<{
        whatsappShareUrl: string;
        mailtoUrl: string;
      }>(`/document-studio/documents/${row._id}/share-log`, {
        method: 'POST',
        body: JSON.stringify({
          channel,
          recipient:
            channel === 'EMAIL'
              ? row.partySnapshot?.email
              : row.partySnapshot?.phone,
        }),
      });
      const url = channel === 'WHATSAPP' ? res.whatsappShareUrl : res.mailtoUrl;
      window.open(url, '_blank', 'noopener,noreferrer');
      setNotice(`Logged ${channel} share for ${row.documentNumber}.`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Share failed');
    }
  }

  async function handleSaveTemplate(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    setBusy(true);
    try {
      const saved = await apiFetch<DocumentTemplateEffectiveConfig>(
        `/document-studio/templates/${encodeURIComponent(tplForm.templateKey)}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            templateType: tplTypeEdit,
            division: tplDivEdit,
            heading: tplForm.heading,
            subheading: tplForm.subheading,
            defaultTerms: tplTermsInput
              .split(/\r?\n/)
              .map((s) => s.trim())
              .filter(Boolean),
            optionalFields: tplForm.optionalFields,
            showBankDetails: tplForm.showBankDetails,
            showUpiQr: tplForm.showUpiQr,
            showSignature: tplForm.showSignature,
            showCustomerSignature: tplForm.showCustomerSignature,
            companyNameOverride: tplForm.companyNameOverride,
            companyAddressOverride: tplForm.companyAddressOverride,
            footerText: tplForm.footerText,
          }),
        },
      );
      setTplForm(saved);
      setNotice(`Saved template configuration (${saved.templateKey} v${saved.version}).`);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Template update failed');
    } finally {
      setBusy(false);
    }
  }

  async function openSignedVersion(docId: string, version?: number) {
    setLocalError(null);
    try {
      const q = version ? `?version=${version}` : '';
      const res = await apiFetch<{ signedPath: string }>(
        `/documents/${docId}/signed-url${q}`,
      );
      const origin = getApiBaseUrl().replace(/\/api\/v1$/, '');
      window.open(`${origin}${res.signedPath}`, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to open file');
    }
  }

  async function handleUploadRepo(e: React.FormEvent) {
    e.preventDefault();
    if (!repoFile) return;
    setBusy(true);
    setLocalError(null);
    try {
      const form = new FormData();
      form.append('file', repoFile);
      form.append('category', repoCategory);
      form.append('title', repoTitle.trim());
      if (repoRef.trim()) form.append('referenceCode', repoRef.trim());
      if (customerId) form.append('customerId', customerId);
      if (projectId) form.append('projectId', projectId);
      await apiFetch('/documents', { method: 'POST', body: form });
      setUploadOpen(false);
      setRepoTitle('');
      setRepoRef('');
      setRepoFile(null);
      repoTable.reload();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddRepoVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!repoSelected || !versionFile) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('file', versionFile);
      if (versionNote.trim()) form.append('note', versionNote.trim());
      const updated = await apiFetch<DocumentRecordItem>(
        `/documents/${repoSelected._id}/versions`,
        { method: 'POST', body: form },
      );
      setRepoSelected(updated);
      setVersionFile(null);
      setVersionNote('');
      repoTable.reload();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Version upload failed');
    } finally {
      setBusy(false);
    }
  }

  const studioColumns: ColumnDef<StudioDocumentRow>[] = [
    {
      key: 'docNo',
      header: 'Document No.',
      render: (r) => (
        <div>
          <p className="font-bold text-lcw-navy">{r.documentNumber}</p>
          <p className="text-[11px] text-slate-500">Rev {r.revisionNumber || 1}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Document Type',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-[11px] text-slate-500">
            {r.templateType.replace(/_/g, ' ')} • {r.division?.replace(/_/g, ' ')}
          </p>
        </div>
      ),
    },
    {
      key: 'party',
      header: 'Party / Total',
      render: (r) => (
        <div className="text-xs">
          <p className="font-semibold text-slate-800">{r.partySnapshot?.name || '—'}</p>
          <p className="text-slate-500">
            {r.pricing?.grandTotal
              ? `Rs. ${Number(r.pricing.grandTotal).toLocaleString('en-IN')}`
              : 'Non-financial'}
          </p>
        </div>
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
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setPreviewTitle(`${r.documentNumber} — ${r.title}`);
              setPreviewPayload(undefined);
              setPreviewPdfPath(`/document-studio/documents/${r._id}/pdf?inline=true`);
              setPreviewOpen(true);
            }}
            className="rounded bg-lcw-blue px-2 py-1 text-[11px] font-bold text-white"
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() =>
              downloadApiFile(
                `/document-studio/documents/${r._id}/pdf`,
                `${r.documentNumber}.pdf`,
              )
            }
            className="rounded border border-slate-300 px-2 py-1 text-[11px] font-bold text-lcw-navy"
          >
            PDF
          </button>
          {r.status === 'DRAFT' && (
            <>
              <button
                type="button"
                onClick={() => startEditDraft(r)}
                className="rounded border border-slate-300 px-2 py-1 text-[11px] font-semibold text-lcw-navy"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => runDocAction(r._id, 'approve')}
                className="rounded bg-lcw-navy px-2 py-1 text-[11px] font-bold text-white"
              >
                Approve
              </button>
            </>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => runDocAction(r._id, 'duplicate')}
            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700"
          >
            Duplicate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runDocAction(r._id, 'revise')}
            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700"
          >
            Revise
          </button>
          <button
            type="button"
            onClick={() => handleShare(r, 'WHATSAPP')}
            className="rounded border border-lcw-blue/40 px-2 py-1 text-[11px] font-semibold text-lcw-blue"
          >
            WhatsApp
          </button>
          <button
            type="button"
            onClick={() => handleShare(r, 'EMAIL')}
            className="rounded border border-lcw-blue/40 px-2 py-1 text-[11px] font-semibold text-lcw-blue"
          >
            Email
          </button>
          <button
            type="button"
            onClick={() => setHistoryDoc(r)}
            className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600"
          >
            History
          </button>
          {r.status !== 'CANCELLED' && (
            <button
              type="button"
              onClick={() => setCancelTarget(r)}
              className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700"
            >
              Cancel
            </button>
          )}
        </div>
      ),
    },
  ];

  const repoColumns: ColumnDef<DocumentRecordItem>[] = [
    {
      key: 'code',
      header: 'Document ID',
      render: (r) => (
        <button
          type="button"
          onClick={() => setRepoSelected(r)}
          className="font-bold text-lcw-blue hover:underline"
        >
          {r.documentCode} (v{r.currentVersion})
        </button>
      ),
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <StatusBadge status={r.category} />,
    },
    {
      key: 'title',
      header: 'Title',
      render: (r) => (
        <div>
          <p className="font-semibold text-lcw-navy">{r.title}</p>
          <p className="text-xs text-slate-500">{r.referenceCode || '—'}</p>
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r) => (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => openSignedVersion(r._id)}
            className="text-xs font-bold text-lcw-blue hover:underline"
          >
            Open Signed URL
          </button>
          <button
            type="button"
            onClick={() => setRepoSelected(r)}
            className="text-xs font-bold text-lcw-navy hover:underline"
          >
            Versions ({r.versions?.length || 1})
          </button>
        </div>
      ),
    },
  ];

  const groupTemplates = useMemo(
    () => visibleCatalog.filter((e) => e.group === selectedGroup),
    [visibleCatalog, selectedGroup],
  );

  return (
    <CrmShell
      title="LCW Document Studio"
      subtitle="46 corporate A4 PDF document types across Customer, Technician, Project, Service/AMC, and Purchase departments with configurable templates, revisions, and audit history"
      actions={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setSelectedGroup(DocumentGroup.CUSTOMER);
              setTemplateType(PdfTemplateType.AGREEMENT);
              setDivision(BusinessDivision.LIFTS_ELEVATORS);
              setTitle('Elevator Works Contract Agreement');
              setContractData(createDefaultWorksContractAgreementData());
              setTab('create');
            }}
            className="rounded-lg bg-lcw-navy px-3.5 py-2 text-xs font-bold text-white hover:bg-lcw-blue"
          >
            + Works Contract Agreement
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setTab('create');
            }}
            className="rounded-lg bg-lcw-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-lcw-navy"
          >
            + Create Document
          </button>
          {hasPermission('projects.write') && (
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
            >
              Upload Supporting File
            </button>
          )}
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-lg border border-slate-300 bg-slate-100 p-3 text-xs font-semibold text-lcw-navy">
          {error}
        </div>
      )}
      {notice && (
        <div className="mb-4 rounded-lg border border-lcw-blue/40 bg-lcw-blue/10 p-3 text-xs font-semibold text-lcw-navy">
          {notice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ['documents', 'Generated Documents & History'],
            ['create', editingId ? 'Edit Draft Document' : 'Document Creator (46 Types)'],
            ...(canManageTemplates ? [['templates', 'Template Settings (Super Admin)']] : []),
            ['repository', 'Supporting File Archive'],
          ] as Array<[typeof tab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              tab === key
                ? 'bg-lcw-navy text-white'
                : 'border border-slate-200 bg-white text-lcw-navy hover:border-lcw-blue'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: GENERATED DOCUMENTS */}
      {tab === 'documents' && (
        <DataTable
          columns={studioColumns}
          rowKey={(r) => r._id}
          emptyMessage="No studio documents created yet. Click '+ Create Document' to generate one."
          {...studioTable.tableProps}
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TableSearch
                value={studioTable.search}
                onChange={studioTable.setSearch}
                placeholder="Search document number, title, reference..."
              />
              <TableFilters
                onFilterChange={studioTable.setFilter}
                onResetFilters={studioTable.resetAll}
                fields={[
                  {
                    key: 'group',
                    label: 'Group',
                    value: studioTable.filters.group,
                    options: Object.entries(GROUP_LABELS).map(([k, v]) => ({
                      value: k,
                      label: v,
                    })),
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    value: studioTable.filters.status,
                    options: [
                      { value: 'DRAFT', label: 'Draft' },
                      { value: 'ISSUED', label: 'Issued' },
                      { value: 'APPROVED', label: 'Approved' },
                      { value: 'CANCELLED', label: 'Cancelled' },
                    ],
                  },
                ]}
              />
              <button
                type="button"
                onClick={studioTable.reload}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
              >
                Refresh
              </button>
            </div>
          }
        />
      )}

      {/* TAB 2: DOCUMENT CREATOR */}
      {tab === 'create' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap gap-2 border-b border-slate-100 pb-3">
            {Object.values(DocumentGroup).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => {
                  setSelectedGroup(grp);
                  const first = visibleCatalog.find((e) => e.group === grp);
                  if (first) {
                    setTemplateType(first.templateType);
                    setTitle(first.label);
                  }
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                  selectedGroup === grp
                    ? 'bg-lcw-blue text-white'
                    : 'bg-slate-100 text-lcw-navy hover:bg-slate-200'
                }`}
              >
                {GROUP_LABELS[grp]}
              </button>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-lcw-navy">
                Document Type ({groupTemplates.length})
              </label>
              <select
                value={templateType}
                onChange={(e) => {
                  const next = e.target.value as PdfTemplateType;
                  setTemplateType(next);
                  const meta = visibleCatalog.find((x) => x.templateType === next);
                  if (meta && !editingId) setTitle(meta.label);
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                {groupTemplates.map((entry) => (
                  <option key={entry.templateType} value={entry.templateType}>
                    {entry.label} ({entry.idPrefix})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-lcw-navy">
                Department Division
              </label>
              <select
                value={division}
                onChange={(e) => setDivision(e.target.value as BusinessDivision)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                {Object.values(BusinessDivision).map((div) => (
                  <option key={div} value={div}>
                    {div.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-lcw-navy">
                Document Heading / Title
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <select
              value={customerId}
              onChange={(e) => handleCustomerSelect(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Link Customer (Auto-fill)</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.customerCode} — {c.name}
                </option>
              ))}
            </select>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Link Project (Optional)</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.projectCode} — {p.title}
                </option>
              ))}
            </select>
            <input
              value={partyName}
              onChange={(e) => setPartyName(e.target.value)}
              placeholder="Party / Recipient Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
              placeholder="Reference Code (Optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <input
              value={partyPhone}
              onChange={(e) => setPartyPhone(e.target.value)}
              placeholder="Phone / Mobile"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={partyEmail}
              onChange={(e) => setPartyEmail(e.target.value)}
              placeholder="Email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={partyAddress}
              onChange={(e) => setPartyAddress(e.target.value)}
              placeholder="Address"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={partyGstin}
              onChange={(e) => setPartyGstin(e.target.value)}
              placeholder="GSTIN"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          {/* Configurable Optional Fields from Template */}
          {activeTemplate.optionalFields.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="mb-2 text-xs font-bold text-lcw-navy">
                Template Fields ({activeTemplate.heading})
              </p>
              <div className="grid gap-3 md:grid-cols-3">
                {activeTemplate.optionalFields.map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      {field.label}
                    </label>
                    {field.type === 'select' && field.options?.length ? (
                      <select
                        value={fieldValues[field.key] || ''}
                        onChange={(e) =>
                          setFieldValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      >
                        <option value="">Select {field.label}</option>
                        {field.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={
                          field.type === 'number'
                            ? 'number'
                            : field.type === 'date'
                              ? 'date'
                              : 'text'
                        }
                        value={fieldValues[field.key] || ''}
                        onChange={(e) =>
                          setFieldValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={field.placeholder || field.label}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {templateType === PdfTemplateType.AGREEMENT &&
            division === BusinessDivision.LIFTS_ELEVATORS && (
              <WorksContractForm
                value={contractData}
                onChange={setContractData}
                onSyncFromHeader={syncContractFromHeader}
              />
            )}
          {templateType === PdfTemplateType.AGREEMENT &&
            division === BusinessDivision.CCTV_SECURITY && (
              <CctvWorksContractFields
                value={cctvContractData}
                onChange={setCctvContractData}
                onSyncFromHeader={syncContractFromHeader}
              />
            )}
          {templateType === PdfTemplateType.AGREEMENT &&
            division === BusinessDivision.ELECTRICAL && (
              <ElectricalWorksContractFields
                value={electricalContractData}
                onChange={setElectricalContractData}
                onSyncFromHeader={syncContractFromHeader}
              />
            )}

          {/* Line Items & Commercials */}
          {activeCatalogEntry.supportsLineItems && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-lcw-navy">
                  Itemized Schedule
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      {
                        itemType: QuotationItemType.SERVICE,
                        description: '',
                        hsnSac: '',
                        quantity: 1,
                        unit: 'unit',
                        unitPrice: 0,
                        discountPercent: 0,
                      },
                    ])
                  }
                  className="rounded bg-lcw-blue px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  + Add Row
                </button>
              </div>
              {lines.map((row, idx) => (
                <div key={idx} className="grid gap-2 md:grid-cols-6">
                  <input
                    value={row.description}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, description: e.target.value } : x,
                        ),
                      )
                    }
                    placeholder="Description"
                    className="md:col-span-2 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={row.hsnSac}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, hsnSac: e.target.value } : x,
                        ),
                      )
                    }
                    placeholder="HSN/SAC"
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={row.quantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx ? { ...x, quantity: Number(e.target.value) } : x,
                        ),
                      )
                    }
                    placeholder="Qty"
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={row.unitPrice}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((x, i) =>
                          i === idx
                            ? { ...x, unitPrice: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                    placeholder="Rate INR"
                    className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={lines.length <= 1}
                    onClick={() =>
                      setLines((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 disabled:opacity-40"
                  >
                    Remove
                  </button>
                </div>
              ))}

              {activeCatalogEntry.supportsTax && (
                <div className="mt-2 grid gap-2 md:grid-cols-5">
                  <select
                    value={supplyType}
                    onChange={(e) =>
                      setSupplyType(e.target.value as GstSupplyType)
                    }
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  >
                    <option value={GstSupplyType.INTRA_STATE}>
                      Intra-State (CGST + SGST)
                    </option>
                    <option value={GstSupplyType.INTER_STATE}>
                      Inter-State (IGST)
                    </option>
                  </select>
                  <input
                    type="number"
                    value={gstRatePercent}
                    onChange={(e) => setGstRatePercent(e.target.value)}
                    placeholder="GST %"
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={discountPercent}
                    onChange={(e) => setDiscountPercent(e.target.value)}
                    placeholder="Discount %"
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={otherCharges}
                    onChange={(e) => setOtherCharges(e.target.value)}
                    placeholder="Other Charges"
                    className="rounded border border-slate-300 px-2 py-1.5 text-xs"
                  />
                  <div className="flex items-center justify-end text-xs font-bold text-lcw-navy">
                    Total: Rs.{' '}
                    {pricingPreview.grandTotal.toLocaleString('en-IN')}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid gap-3 md:grid-cols-2">
            <textarea
              rows={3}
              value={termsText}
              onChange={(e) => setTermsText(e.target.value)}
              placeholder="Terms & Conditions (one per line)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <div className="space-y-2">
              <input
                value={paymentTerms}
                onChange={(e) => setPaymentTerms(e.target.value)}
                placeholder="Payment Terms (e.g. 30% Advance / 40% Dispatch / 30% Handover)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Internal CRM Notes (strictly excluded from customer PDFs)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={openDraftPreview}
              className="rounded-lg border border-lcw-blue px-4 py-2 text-xs font-bold text-lcw-blue hover:bg-lcw-blue/10"
            >
              Preview A4 PDF
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveDocument(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
            >
              {editingId ? 'Save Draft Changes' : 'Save as Draft'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveDocument(true)}
              className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-white hover:bg-lcw-blue"
            >
              Save & Issue Document
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: SUPER ADMIN TEMPLATE SETTINGS */}
      {tab === 'templates' && canManageTemplates && (
        <form
          onSubmit={handleSaveTemplate}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-lcw-navy">
                Document Type
              </label>
              <select
                value={tplTypeEdit}
                onChange={(e) =>
                  setTplTypeEdit(e.target.value as PdfTemplateType)
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {DOCUMENT_STUDIO_CATALOG.map((entry) => (
                  <option key={entry.templateType} value={entry.templateType}>
                    {entry.group} — {entry.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-lcw-navy">
                Department Override
              </label>
              <select
                value={tplDivEdit}
                onChange={(e) =>
                  setTplDivEdit(e.target.value as BusinessDivision)
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                {Object.values(BusinessDivision).map((div) => (
                  <option key={div} value={div}>
                    {div.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <input
              required
              value={tplForm.heading}
              onChange={(e) =>
                setTplForm((p) => ({ ...p, heading: e.target.value }))
              }
              placeholder="Document Heading"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={tplForm.subheading}
              onChange={(e) =>
                setTplForm((p) => ({ ...p, subheading: e.target.value }))
              }
              placeholder="Subheading"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={tplForm.companyNameOverride || ''}
              onChange={(e) =>
                setTplForm((p) => ({ ...p, companyNameOverride: e.target.value }))
              }
              placeholder="Company Name Override (Optional)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              value={tplForm.footerText}
              onChange={(e) =>
                setTplForm((p) => ({ ...p, footerText: e.target.value }))
              }
              placeholder="Footer Tagline"
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex flex-wrap gap-4 text-xs font-semibold text-lcw-navy">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={tplForm.showBankDetails}
                onChange={(e) =>
                  setTplForm((p) => ({ ...p, showBankDetails: e.target.checked }))
                }
              />
              Show Bank Details
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={tplForm.showUpiQr}
                onChange={(e) =>
                  setTplForm((p) => ({ ...p, showUpiQr: e.target.checked }))
                }
              />
              Show UPI Info
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={tplForm.showSignature}
                onChange={(e) =>
                  setTplForm((p) => ({ ...p, showSignature: e.target.checked }))
                }
              />
              Authorized Signature Block
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={tplForm.showCustomerSignature}
                onChange={(e) =>
                  setTplForm((p) => ({
                    ...p,
                    showCustomerSignature: e.target.checked,
                  }))
                }
              />
              Customer Sign-off Block
            </label>
          </div>

          <textarea
            rows={4}
            value={tplTermsInput}
            onChange={(e) => setTplTermsInput(e.target.value)}
            placeholder="Default Terms & Conditions (one per line)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-lcw-navy px-5 py-2 text-xs font-bold text-white hover:bg-lcw-blue"
          >
            {busy ? 'Saving...' : `Save Template Configuration (v${tplForm.version})`}
          </button>
        </form>
      )}

      {/* TAB 4: FILE REPOSITORY */}
      {tab === 'repository' && (
        <DataTable
          columns={repoColumns}
          rowKey={(r) => r._id}
          emptyMessage="No uploaded documents found."
          {...repoTable.tableProps}
          toolbar={
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TableSearch
                value={repoTable.search}
                onChange={repoTable.setSearch}
                placeholder="Search uploaded PDFs..."
              />
              <button
                type="button"
                onClick={repoTable.reload}
                className="min-h-[38px] rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-bold text-lcw-navy hover:border-lcw-blue"
              >
                Refresh
              </button>
            </div>
          }
        />
      )}

      <PdfPreviewModal
        open={previewOpen}
        title={previewTitle}
        fileName={`${templateType.toLowerCase()}.pdf`}
        pdfPath={previewPdfPath}
        previewEndpoint="/document-studio/preview-pdf"
        previewPayload={previewPayload}
        onClose={() => setPreviewOpen(false)}
      />

      {/* History & Share Log Modal */}
      <Modal
        open={Boolean(historyDoc)}
        title={historyDoc ? `${historyDoc.documentNumber} — Audit & Share History` : ''}
        onClose={() => setHistoryDoc(null)}
      >
        {historyDoc && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="font-bold text-lcw-navy">Document Lifecycle History</p>
              <div className="mt-2 space-y-1.5">
                {(historyDoc.history || []).map((h, i) => (
                  <div
                    key={i}
                    className="rounded border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <p className="font-semibold text-lcw-navy">
                      {h.action} — {h.actorName || 'System'}
                    </p>
                    <p className="text-slate-500">
                      {new Date(h.at).toLocaleString()} {h.reason ? `• ${h.reason}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            </div>
            {(historyDoc.shareHistory || []).length > 0 && (
              <div>
                <p className="font-bold text-lcw-navy">Share Log</p>
                <div className="mt-2 space-y-1.5">
                  {historyDoc.shareHistory?.map((s, i) => (
                    <div
                      key={i}
                      className="rounded border border-slate-200 px-3 py-2"
                    >
                      <span className="font-semibold text-lcw-blue">{s.channel}</span>{' '}
                      by {s.sharedBy} on {new Date(s.sharedAt).toLocaleString()}
                      {s.recipient ? ` (${s.recipient})` : ''}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Cancel Document Modal */}
      <Modal
        open={Boolean(cancelTarget)}
        title={cancelTarget ? `Cancel ${cancelTarget.documentNumber}` : ''}
        onClose={() => setCancelTarget(null)}
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Financial and operational documents are never hard-deleted. Cancelling marks this
            document as CANCELLED and preserves its full audit trail.
          </p>
          <textarea
            rows={3}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Cancellation reason (min 3 characters)..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="button"
            disabled={cancelReason.trim().length < 3 || busy}
            onClick={submitCancel}
            className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
          >
            Confirm Cancellation
          </button>
        </div>
      </Modal>

      {/* Upload File Modal */}
      <Modal open={uploadOpen} title="Upload Supporting PDF" onClose={() => setUploadOpen(false)}>
        <form onSubmit={handleUploadRepo} className="space-y-3">
          <select
            value={repoCategory}
            onChange={(e) => setRepoCategory(e.target.value as DocumentCategory)}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          >
            {Object.values(DocumentCategory).map((c) => (
              <option key={c} value={c}>
                {c.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
          <input
            required
            value={repoTitle}
            onChange={(e) => setRepoTitle(e.target.value)}
            placeholder="Document Title"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            value={repoRef}
            onChange={(e) => setRepoRef(e.target.value)}
            placeholder="Reference Code (Optional)"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="file"
            required
            accept="application/pdf,image/*"
            onChange={(e) => setRepoFile(e.target.files?.[0] || null)}
            className="w-full text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-lcw-navy py-2 text-xs font-bold text-white"
          >
            {busy ? 'Uploading...' : 'Upload to Archive'}
          </button>
        </form>
      </Modal>

      {/* Archive Version History Modal */}
      <Modal
        open={Boolean(repoSelected)}
        title={repoSelected ? `${repoSelected.documentCode} — File Versions` : ''}
        onClose={() => setRepoSelected(null)}
      >
        {repoSelected && (
          <div className="space-y-3">
            {repoSelected.versions.map((v) => (
              <div
                key={v.version}
                className="flex items-center justify-between rounded border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-bold text-lcw-navy">
                    v{v.version} — {v.fileName}
                  </p>
                  <p className="text-slate-500">
                    {new Date(v.uploadedAt).toLocaleString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openSignedVersion(repoSelected._id, v.version)}
                  className="rounded bg-lcw-blue px-2.5 py-1 font-bold text-white"
                >
                  Open
                </button>
              </div>
            ))}
            {hasPermission('projects.write') && (
              <form onSubmit={handleAddRepoVersion} className="space-y-2 border-t pt-2">
                <input
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setVersionFile(e.target.files?.[0] || null)}
                  className="w-full text-xs"
                />
                <input
                  value={versionNote}
                  onChange={(e) => setVersionNote(e.target.value)}
                  placeholder="Revision note"
                  className="w-full rounded border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={!versionFile || busy}
                  className="rounded bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
                >
                  Add Version
                </button>
              </form>
            )}
          </div>
        )}
      </Modal>
    </CrmShell>
  );
}
