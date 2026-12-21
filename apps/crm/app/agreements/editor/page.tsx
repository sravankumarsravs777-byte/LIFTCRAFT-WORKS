'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AgreementStatus,
  AgreementType,
  GstSupplyType,
  UserRole,
} from '@lcw/shared';
import { CrmShell } from '../../../components/CrmShell';
import { DocumentEditorFrame } from '../../../components/DocumentPaper';
import { PdfPreviewModal } from '../../../components/PdfPreviewModal';
import { StatusBadge } from '../../../components/StatusBadge';
import {
  AgreementItemRow,
  AgreementRecord,
  AgreementTemplateRecord,
  CameraScheduleRow,
  computeAgreementFinancialsClient,
  CustomerOption,
  formatInrClient,
  LiftUnitSpec,
  PaymentMilestoneRow,
  ProjectOption,
  QuotationOption,
  round2,
  TemplateSectionItem,
} from '../../../components/agreements/agreement-types';
import { useToast } from '../../../components/ui/ToastProvider';
import { useAuth } from '../../../hooks/useAuth';
import { apiFetch, authorizedFetch } from '../../../modules/api-client';

const STEPS = [
  { id: 1, label: 'Agreement Type' },
  { id: 2, label: 'Customer Info' },
  { id: 3, label: 'Project & Dates' },
  { id: 4, label: 'Technical Specs' },
  { id: 5, label: 'Line Items / BOM' },
  { id: 6, label: 'Pricing & GST' },
  { id: 7, label: 'Payment Schedule' },
  { id: 8, label: 'Terms & Clauses' },
  { id: 9, label: 'Signatures' },
  { id: 10, label: 'Review & PDF' },
];

const EMPTY_CAMERA: CameraScheduleRow = {
  cameraNumber: 'CAM-1',
  cameraType: 'Dome IP Camera',
  resolution: '4MP ColorVu',
  quantity: 1,
  location: 'Main Lobby',
  unitPrice: 4500,
  totalPrice: 4500,
};

const EMPTY_LIFT: LiftUnitSpec = {
  liftLabel: 'Passenger Lift Unit 1',
  liftCategory: 'Passenger Elevator',
  liftType: 'MRL Gearless Traction',
  capacity: '8 Passengers (544 kg)',
  floors: 'G + 4 Floors',
  stops: '5 Stops / 5 Openings',
  speed: '1.0 m/s',
  doorType: 'Automatic Centre Opening SS Hairline',
  machineAndController: 'PMSM Gearless Machine + Microprocessor VVVF + ARD',
  technicalSpecs: 'MS/SS 304 Cabin, LED Ceiling, Emergency Alarm & Intercom',
  materialsAndAccessories: 'T-Section Guide Rails, Overspeed Governor, Buffers, COP/LOP',
};

const EMPTY_ITEM: AgreementItemRow = {
  description: '',
  specification: '',
  hsnSac: '8428',
  quantity: 1,
  unit: 'Unit',
  unitPrice: 0,
  discountPercent: 0,
  gstPercent: 18,
};

function AgreementEditorInner() {
  const router = useRouter();
  const params = useSearchParams();
  const editId = params.get('id');
  const initialMode = params.get('mode');
  const initialTemplateKey = params.get('template');

  const { user, hasPermission } = useAuth();
  const { showToast } = useToast();

  const canApprove =
    user?.role === UserRole.SUPER_ADMIN ||
    user?.role === UserRole.ADMIN ||
    user?.role === UserRole.MANAGER ||
    hasPermission('agreements.approve');

  const [step, setStep] = useState(1);
  const [loadingInit, setLoadingInit] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [templates, setTemplates] = useState<AgreementTemplateRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [quotations, setQuotations] = useState<QuotationOption[]>([]);

  const [recordId, setRecordId] = useState<string | null>(editId);
  const [agreementCode, setAgreementCode] = useState('NEW-DRAFT');
  const [status, setStatus] = useState<AgreementStatus>(AgreementStatus.DRAFT);

  // Step 1
  const [agreementType, setAgreementType] = useState<AgreementType>(
    initialMode === 'manual'
      ? AgreementType.MANUAL
      : AgreementType.ELEVATOR_INSTALLATION,
  );
  const [templateKey, setTemplateKey] = useState('LIFT_ELEVATOR_INSTALLATION');

  // Step 2 Customer mode
  const [customerMode, setCustomerMode] = useState<'existing' | 'create' | 'manual'>(
    initialMode === 'manual' ? 'manual' : 'existing',
  );
  const [customerId, setCustomerId] = useState('');
  const [createCustomer, setCreateCustomer] = useState({
    name: '',
    companyName: '',
    primaryMobile: '',
    email: '',
    billingAddress: '',
    gstNumber: '',
  });
  const [manualCustomer, setManualCustomer] = useState({
    name: '',
    companyName: '',
    mobile: '',
    email: '',
    gstNumber: '',
    billingAddress: '',
    installationAddress: '',
  });

  // Step 3 Metadata
  const [title, setTitle] = useState('');
  const [agreementDate, setAgreementDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [startDate, setStartDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [endDate, setEndDate] = useState('');
  const [installationAddress, setInstallationAddress] = useState('');
  const [projectId, setProjectId] = useState('');
  const [quotationId, setQuotationId] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [scopeOfWork, setScopeOfWork] = useState('');
  const [warrantyPeriod, setWarrantyPeriod] = useState('12 Months');
  const [specialNotes, setSpecialNotes] = useState('');

  // Step 4 Service Specs
  const [cctvSpecs, setCctvSpecs] = useState<{
    hardwareSummary: string;
    dvrNvrModel: string;
    channels: string;
    storageCapacity: string;
    recordingRetentionDays: string;
    cablingAndAccessories: string;
    remoteViewingSetup: string;
    cameras: CameraScheduleRow[];
  }>({
    hardwareSummary: 'IP Surveillance & PoE Switch System',
    dvrNvrModel: '8-Channel 4K NVR',
    channels: '8 Channels',
    storageCapacity: '2 TB Surveillance HDD',
    recordingRetentionDays: '30 Days',
    cablingAndAccessories: 'Cat6 UTP Copper + PVC Conduits + BNC/RJ45',
    remoteViewingSetup: 'Mobile App + Cloud P2P configured for authorized users',
    cameras: [{ ...EMPTY_CAMERA }],
  });

  const [liftSpecs, setLiftSpecs] = useState<{
    scopeOfSupply: string;
    civilWorkResponsibilities: string;
    electricalRequirements: string;
    deliverySchedule: string;
    installationTimeline: string;
    testingAndCommissioning: string;
    safetyComplianceDocs: string;
    lifts: LiftUnitSpec[];
  }>({
    scopeOfSupply: 'Complete Elevator Traction Machinery, Cabin, Doors & Harness',
    civilWorkResponsibilities: 'Plumb RCC shaft, pit waterproofing & sill grouting by Client',
    electricalRequirements: '3-Phase Power Supply + 2 Independent Earthing Pits by Client',
    deliverySchedule: '6-8 Weeks from GAD approval and dispatch advance',
    installationTimeline: '4 Weeks post shaft readiness confirmation',
    testingAndCommissioning: 'Full load safety gear, ARD & levelling tests before handover',
    safetyComplianceDocs: 'Applicable statutory lift inspection documents per local norms',
    lifts: [{ ...EMPTY_LIFT }],
  });

  const [electricalSpecs, setElectricalSpecs] = useState({
    scopeOfElectricalWork: 'Complete Internal Wiring, Sub-main Cabling & LT Distribution',
    wiringSpecifications: 'FRLS Copper Multi-strand in ISI PVC/GI Conduits',
    cableSpecifications: 'Armoured XLPE Power Cables with Copper Lugs & Glands',
    switchesAndAccessories: 'Modular Switches, Sockets & Weatherproof Enclosures',
    distributionBoards: 'Double-Door SPN/TPN DBs with RCCB + MCB Protection',
    electricalPanels: 'Main LT / AMF / APFC Panel with Busbar & Metering',
    lightingAndFixtures: 'Indoor LED Fixtures, Highbay & Emergency Lights',
    earthingAndProtection: 'Dual Copper/GI Chemical Earthing Pits & Lightning Protection',
    labourSummary: 'Certified Electricians & Site Supervisor Deployment',
    materialSummary: 'All FRLS Wires, Switchgear & Terminations per BOQ',
    testingAndInspection: 'Megger Insulation Resistance, Earth Impedance & Polarity Log',
    safetyResponsibilities: 'Strict LOTO Isolation, Insulated Tools & PPE Compliance',
  });

  // Step 5 & 6 Pricing
  const [items, setItems] = useState<AgreementItemRow[]>([
    {
      description: 'Supply & Installation Package',
      specification: 'Standard engineering supply and commissioning',
      hsnSac: '8428',
      quantity: 1,
      unit: 'Job',
      unitPrice: 100000,
      discountPercent: 0,
      gstPercent: 18,
    },
  ]);
  const [supplyType, setSupplyType] = useState<GstSupplyType>(
    GstSupplyType.INTRA_STATE,
  );
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [manualContractValue, setManualContractValue] = useState(0);
  const [advanceAmount, setAdvanceAmount] = useState(30000);

  // Step 7 Payment Schedule
  const [paymentSchedule, setPaymentSchedule] = useState<PaymentMilestoneRow[]>([
    { label: 'Advance upon Signing', percentage: 40, amount: 0, status: 'PENDING', notes: 'Mobilization' },
    { label: 'Material Delivery at Site', percentage: 40, amount: 0, status: 'PENDING', notes: 'Pre-dispatch' },
    { label: 'Commissioning & Handover', percentage: 20, amount: 0, status: 'PENDING', notes: 'Completion' },
  ]);

  // Step 8 Terms & Template Snapshot
  const [paymentTerms, setPaymentTerms] = useState('');
  const [advanceTerms, setAdvanceTerms] = useState('');
  const [milestoneTerms, setMilestoneTerms] = useState('');
  const [warrantyConditions, setWarrantyConditions] = useState('');
  const [amcConditions, setAmcConditions] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [sections, setSections] = useState<TemplateSectionItem[]>([]);
  const [templateSnapshotMeta, setTemplateSnapshotMeta] = useState<{
    footerText?: string;
    companyLogoStorageKey?: string;
    companyDetailsOverride?: Record<string, string>;
  }>({});

  // Step 9 Signatures
  const [customerSignatureName, setCustomerSignatureName] = useState('');
  const [customerDesignation, setCustomerDesignation] = useState('');
  const [customerSignatureMode, setCustomerSignatureMode] = useState<
    'MANUAL_PRINT' | 'IMAGE_UPLOAD'
  >('MANUAL_PRINT');
  const [companySignatoryName, setCompanySignatoryName] = useState('Sravan Kumar');
  const [companyDesignation, setCompanyDesignation] = useState('Managing Director');
  const [pendingSigFile, setPendingSigFile] = useState<File | null>(null);
  const [hasUploadedSigImage, setHasUploadedSigImage] = useState(false);

  // Preview Modal
  const [previewPayload, setPreviewPayload] = useState<Record<string, unknown> | null>(null);

  const financials = useMemo(
    () =>
      computeAgreementFinancialsClient({
        items,
        supplyType,
        taxInclusive,
        contractValue: manualContractValue,
        advanceAmount,
      }),
    [items, supplyType, taxInclusive, manualContractValue, advanceAmount],
  );

  // Unsaved changes guard
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const applyTemplateDefaults = useCallback(
    (tpl: AgreementTemplateRecord, preserveTitle = false) => {
      setTemplateKey(tpl.templateKey);
      if (!preserveTitle) setTitle(tpl.title);
      setPaymentTerms(tpl.defaultPaymentTerms || '');
      setWarrantyConditions(tpl.defaultWarrantyConditions || '');
      setAmcConditions(tpl.defaultAmcConditions || '');
      setSections(
        (tpl.sections || []).map((s) => ({ ...s, clauses: [...(s.clauses || [])] })),
      );
      setTemplateSnapshotMeta({
        footerText: tpl.footerText,
        companyLogoStorageKey: tpl.companyLogoStorageKey,
        companyDetailsOverride: tpl.companyDetailsOverride as Record<string, string> | undefined,
      });
    },
    [],
  );

  // Load initial reference data and agreement (if editing)
  useEffect(() => {
    let active = true;
    async function init() {
      setLoadingInit(true);
      try {
        const [tplList, custRes, projRes, quotRes] = await Promise.all([
          apiFetch<AgreementTemplateRecord[]>('/agreements/templates'),
          apiFetch<CustomerOption[] | { items: CustomerOption[] }>('/customers?limit=200').catch(() => []),
          apiFetch<ProjectOption[] | { items: ProjectOption[] }>('/projects?limit=200').catch(() => []),
          apiFetch<QuotationOption[] | { items: QuotationOption[] }>('/quotations?limit=200').catch(() => []),
        ]);

        if (!active) return;
        const safeTemplates = Array.isArray(tplList) ? tplList : [];
        setTemplates(safeTemplates);
        setCustomers(
          Array.isArray(custRes) ? custRes : Array.isArray(custRes?.items) ? custRes.items : [],
        );
        setProjects(
          Array.isArray(projRes) ? projRes : Array.isArray(projRes?.items) ? projRes.items : [],
        );
        setQuotations(
          Array.isArray(quotRes) ? quotRes : Array.isArray(quotRes?.items) ? quotRes.items : [],
        );

        if (editId) {
          const doc = await apiFetch<AgreementRecord>(`/agreements/${editId}`);
          if (!active) return;
          setRecordId(doc._id);
          setAgreementCode(doc.agreementCode);
          setStatus(doc.status);
          setAgreementType(doc.agreementType);
          setTemplateKey(doc.templateKey || 'LIFT_ELEVATOR_INSTALLATION');
          if (doc.customerId && typeof doc.customerId === 'object') {
            setCustomerMode('existing');
            setCustomerId(doc.customerId._id);
          } else {
            setCustomerMode('manual');
            if (doc.manualCustomer) {
              setManualCustomer({
                name: doc.manualCustomer.name || '',
                companyName: doc.manualCustomer.companyName || '',
                mobile: doc.manualCustomer.mobile || '',
                email: doc.manualCustomer.email || '',
                gstNumber: doc.manualCustomer.gstNumber || '',
                billingAddress: doc.manualCustomer.billingAddress || '',
                installationAddress: doc.manualCustomer.installationAddress || '',
              });
            }
          }
          setTitle(doc.title || '');
          setAgreementDate(
            doc.agreementDate ? new Date(doc.agreementDate).toISOString().slice(0, 10) : '',
          );
          setStartDate(
            doc.startDate ? new Date(doc.startDate).toISOString().slice(0, 10) : '',
          );
          setEndDate(doc.endDate ? new Date(doc.endDate).toISOString().slice(0, 10) : '');
          setInstallationAddress(doc.installationAddress || '');
          setProjectId(doc.projectId?._id || '');
          setQuotationId(doc.quotationId?._id || '');
          setProjectDescription(doc.projectDescription || '');
          setScopeOfWork(doc.scopeOfWork || '');
          setWarrantyPeriod(doc.warrantyPeriod || '12 Months');
          setSpecialNotes(doc.specialNotes || '');

          if (doc.cctvSpecs) {
            setCctvSpecs({
              hardwareSummary: doc.cctvSpecs.hardwareSummary || '',
              dvrNvrModel: doc.cctvSpecs.dvrNvrModel || '',
              channels: doc.cctvSpecs.channels || '',
              storageCapacity: doc.cctvSpecs.storageCapacity || '',
              recordingRetentionDays: doc.cctvSpecs.recordingRetentionDays || '',
              cablingAndAccessories: doc.cctvSpecs.cablingAndAccessories || '',
              remoteViewingSetup: doc.cctvSpecs.remoteViewingSetup || '',
              cameras: doc.cctvSpecs.cameras?.length
                ? doc.cctvSpecs.cameras
                : [{ ...EMPTY_CAMERA }],
            });
          }
          if (doc.liftSpecs) {
            setLiftSpecs({
              scopeOfSupply: doc.liftSpecs.scopeOfSupply || '',
              civilWorkResponsibilities: doc.liftSpecs.civilWorkResponsibilities || '',
              electricalRequirements: doc.liftSpecs.electricalRequirements || '',
              deliverySchedule: doc.liftSpecs.deliverySchedule || '',
              installationTimeline: doc.liftSpecs.installationTimeline || '',
              testingAndCommissioning: doc.liftSpecs.testingAndCommissioning || '',
              safetyComplianceDocs: doc.liftSpecs.safetyComplianceDocs || '',
              lifts: doc.liftSpecs.lifts?.length
                ? doc.liftSpecs.lifts
                : [{ ...EMPTY_LIFT }],
            });
          }
          if (doc.electricalSpecs) {
            setElectricalSpecs((prev) => ({ ...prev, ...doc.electricalSpecs }));
          }

          setItems(doc.items?.length ? doc.items : []);
          setSupplyType(doc.supplyType || GstSupplyType.INTRA_STATE);
          setTaxInclusive(Boolean(doc.taxInclusive));
          setManualContractValue(doc.contractValue || 0);
          setAdvanceAmount(doc.advanceAmount || 0);
          setPaymentSchedule(
            doc.paymentSchedule?.length
              ? doc.paymentSchedule.map((m) => ({
                  ...m,
                  dueDate: m.dueDate ? new Date(m.dueDate).toISOString().slice(0, 10) : '',
                }))
              : [],
          );
          setPaymentTerms(doc.paymentTerms || '');
          setAdvanceTerms(doc.advanceTerms || '');
          setMilestoneTerms(doc.milestoneTerms || '');
          setWarrantyConditions(doc.warrantyConditions || '');
          setAmcConditions(doc.amcConditions || '');
          setTermsAndConditions(doc.termsAndConditions || '');
          if (doc.templateSnapshot?.sections) {
            setSections(doc.templateSnapshot.sections);
          }
          setTemplateSnapshotMeta({
            footerText: doc.templateSnapshot?.footerText,
            companyLogoStorageKey: doc.templateSnapshot?.companyLogoStorageKey,
            companyDetailsOverride: doc.templateSnapshot?.companyDetailsOverride,
          });
          setCustomerSignatureName(doc.customerSignatureName || '');
          setCustomerDesignation(doc.customerDesignation || '');
          setCustomerSignatureMode(
            doc.customerSignatureMode === 'IMAGE_UPLOAD'
              ? 'IMAGE_UPLOAD'
              : 'MANUAL_PRINT',
          );
          setHasUploadedSigImage(Boolean(doc.customerSignatureStorageKey));
          setCompanySignatoryName(doc.companySignatoryName || 'Sravan Kumar');
          setCompanyDesignation(doc.companyDesignation || 'Managing Director');
        } else if (safeTemplates.length > 0) {
          const picked =
            (initialTemplateKey &&
              safeTemplates.find((t) => t.templateKey === initialTemplateKey)) ||
            safeTemplates.find(
              (t) =>
                t.agreementType ===
                (initialMode === 'manual'
                  ? AgreementType.ELEVATOR_INSTALLATION
                  : AgreementType.ELEVATOR_INSTALLATION),
            ) ||
            safeTemplates[0];
          if (picked) {
            applyTemplateDefaults(picked);
            if (initialMode !== 'manual') {
              setAgreementType(picked.agreementType);
            }
          }
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'Unable to load editor data',
          'error',
        );
      } finally {
        if (active) setLoadingInit(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, [editId, initialMode, initialTemplateKey, applyTemplateDefaults, showToast]);

  function handleSelectType(nextType: AgreementType) {
    setDirty(true);
    setAgreementType(nextType);
    const keyMap: Record<string, string> = {
      [AgreementType.CCTV_INSTALLATION]: 'CCTV_SECURITY_INSTALLATION',
      [AgreementType.ELEVATOR_INSTALLATION]: 'LIFT_ELEVATOR_INSTALLATION',
      [AgreementType.ELECTRICAL_WORK]: 'ELECTRICAL_SERVICES_INSTALLATION',
    };
    const matchKey = keyMap[nextType] || templateKey;
    const found = templates.find((t) => t.templateKey === matchKey);
    if (found) {
      applyTemplateDefaults(found, Boolean(recordId));
    }
    if (nextType === AgreementType.MANUAL) {
      setCustomerMode('manual');
    }
  }

  function buildSavePayload() {
    const payload: Record<string, unknown> = {
      agreementType,
      templateKey,
      isManual: customerMode === 'manual',
      title: title.trim() || 'Service Agreement',
      agreementDate: agreementDate || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      installationAddress: installationAddress.trim() || undefined,
      projectId: projectId || undefined,
      quotationId: quotationId || undefined,
      projectDescription: projectDescription.trim() || undefined,
      scopeOfWork: scopeOfWork.trim() || undefined,
      warrantyPeriod: warrantyPeriod.trim() || undefined,
      specialNotes: specialNotes.trim() || undefined,
      items: financials.items.map((item) => ({
        description: item.description,
        specification: item.specification,
        hsnSac: item.hsnSac,
        quantity: Number(item.quantity) || 0,
        unit: item.unit || 'Unit',
        unitPrice: Number(item.unitPrice) || 0,
        discountPercent: Number(item.discountPercent) || 0,
        gstPercent: Number(item.gstPercent) || 0,
      })),
      supplyType,
      taxInclusive,
      contractValue: financials.contractValue,
      advanceAmount: financials.advanceAmount,
      paymentSchedule: paymentSchedule.map((m) => ({
        label: m.label,
        percentage: Number(m.percentage) || 0,
        amount:
          Number(m.amount) > 0
            ? Number(m.amount)
            : round2((financials.contractValue * (Number(m.percentage) || 0)) / 100),
        dueDate: m.dueDate || undefined,
        status: m.status,
        notes: m.notes,
      })),
      paymentTerms,
      advanceTerms,
      milestoneTerms,
      warrantyConditions,
      amcConditions,
      termsAndConditions,
      templateSnapshot: {
        templateKey,
        ...templateSnapshotMeta,
        title: title.trim() || templateKey,
        sections,
      },
      customerSignatureName: customerSignatureName.trim() || undefined,
      customerDesignation: customerDesignation.trim() || undefined,
      customerSignatureMode,
      companySignatoryName: companySignatoryName.trim() || undefined,
      companyDesignation: companyDesignation.trim() || undefined,
    };

    if (customerMode === 'existing') {
      payload.customerId = customerId;
    } else if (customerMode === 'create') {
      payload.createCustomer = createCustomer;
    } else {
      payload.manualCustomer = manualCustomer;
      if (recordId) payload.clearLinkedCustomer = true;
    }

    if (
      agreementType === AgreementType.CCTV_INSTALLATION ||
      templateKey === 'CCTV_SECURITY_INSTALLATION'
    ) {
      payload.cctvSpecs = cctvSpecs;
    }
    if (
      agreementType === AgreementType.ELEVATOR_INSTALLATION ||
      templateKey === 'LIFT_ELEVATOR_INSTALLATION'
    ) {
      payload.liftSpecs = liftSpecs;
    }
    if (
      agreementType === AgreementType.ELECTRICAL_WORK ||
      templateKey === 'ELECTRICAL_SERVICES_INSTALLATION'
    ) {
      payload.electricalSpecs = electricalSpecs;
    }

    return payload;
  }

  async function saveAgreement(issueImmediately = false): Promise<AgreementRecord | null> {
    if (customerMode === 'existing' && !customerId) {
      showToast('Select an existing customer or switch to Manual Customer Entry', 'error');
      setStep(2);
      return null;
    }
    if (
      customerMode === 'create' &&
      (!createCustomer.name.trim() || !createCustomer.primaryMobile.trim())
    ) {
      showToast('Customer Name and Mobile are required to create customer inline', 'error');
      setStep(2);
      return null;
    }
    if (customerMode === 'manual' && !manualCustomer.name.trim()) {
      showToast('Manual Customer Name is required', 'error');
      setStep(2);
      return null;
    }

    setSaving(true);
    try {
      const payload = buildSavePayload();
      let saved: AgreementRecord;
      if (recordId) {
        saved = await apiFetch<AgreementRecord>(`/agreements/${recordId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        if (issueImmediately && saved.isDraft) {
          saved = await apiFetch<AgreementRecord>(`/agreements/${recordId}/issue`, {
            method: 'POST',
            body: JSON.stringify({}),
          });
        }
      } else {
        saved = await apiFetch<AgreementRecord>('/agreements', {
          method: 'POST',
          body: JSON.stringify({ ...payload, issueImmediately }),
        });
        setRecordId(saved._id);
        router.replace(`/agreements/editor?id=${saved._id}`);
      }

      if (pendingSigFile) {
        const form = new FormData();
        form.append('file', pendingSigFile);
        if (customerSignatureName.trim()) {
          form.append('customerSignatureName', customerSignatureName.trim());
        }
        if (customerDesignation.trim()) {
          form.append('customerDesignation', customerDesignation.trim());
        }
        const sigRes = await authorizedFetch(
          `/agreements/${saved._id}/customer-signature`,
          { method: 'POST', body: form },
        );
        if (sigRes.ok) {
          const sigJson = (await sigRes.json()) as
            | { data?: AgreementRecord }
            | AgreementRecord;
          saved =
            ('data' in sigJson && sigJson.data
              ? sigJson.data
              : sigJson) as AgreementRecord;
          setHasUploadedSigImage(true);
          setPendingSigFile(null);
        }
      }

      setAgreementCode(saved.agreementCode);
      setStatus(saved.status);
      setDirty(false);
      showToast(
        issueImmediately
          ? `Agreement issued as ${saved.agreementCode}`
          : `Saved ${saved.agreementCode}`,
        'success',
      );
      return saved;
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to save agreement',
        'error',
      );
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleWorkflowStepAction(action: string) {
    const saved = await saveAgreement(false);
    if (!saved) return;
    setSaving(true);
    try {
      const updated = await apiFetch<AgreementRecord>(
        `/agreements/${saved._id}/workflow`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        },
      );
      setAgreementCode(updated.agreementCode);
      setStatus(updated.status);
      showToast(`Workflow moved to ${updated.status}`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Workflow transition failed',
        'error',
      );
    } finally {
      setSaving(false);
    }
  }

  function syncCamerasToLineItems() {
    setDirty(true);
    const camItems: AgreementItemRow[] = cctvSpecs.cameras.map((cam) => ({
      description: `${cam.cameraNumber} - ${cam.cameraType || 'CCTV Camera'}`,
      specification: `Resolution: ${cam.resolution} | Location: ${cam.location}`,
      hsnSac: '8525',
      quantity: cam.quantity || 1,
      unit: 'Nos',
      unitPrice: cam.unitPrice || 0,
      discountPercent: 0,
      gstPercent: 18,
    }));
    setItems(camItems.length > 0 ? camItems : [{ ...EMPTY_ITEM }]);
    showToast('Camera schedule synced into Line Items / BOM table', 'success');
  }

  return (
    <CrmShell
      title={recordId ? `Edit Agreement • ${agreementCode}` : 'Create Agreement'}
      subtitle="10-Step Structured Engineering Agreement Builder & A4 Print-Ready PDF Studio"
    >
      {/* Sticky Top Action Bar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Link prefetch={false}
            href="/agreements"
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            Back to Agreements
          </Link>
          <span className="font-mono text-xs font-bold text-lcw-navy">
            {agreementCode}
          </span>
          <StatusBadge status={status} />
          {dirty && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              Unsaved changes
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => setPreviewPayload({...buildSavePayload(),pdfCustomer:customers.find(c=>c._id===customerId)})}
            className="rounded-lg border border-lcw-navy px-3.5 py-2 text-xs font-bold text-lcw-navy hover:bg-slate-50"
          >
            Generate PDF
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveAgreement(false)}
            className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white shadow-sm hover:opacity-95 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Agreement'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => saveAgreement(true)}
            className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-white hover:bg-lcw-navy/90 disabled:opacity-50"
          >
            Issue Official Agreement
          </button>
        </div>
      </div>

      {loadingInit ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm font-semibold text-slate-500">
          Loading agreement workspace...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Stepper */}
          <aside className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Agreement Steps
            </p>
            <div className="space-y-1.5">
              {STEPS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-semibold transition ${
                    step === s.id
                      ? 'bg-lcw-navy text-white shadow-sm'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      step === s.id
                        ? 'bg-lcw-blue text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {s.id}
                  </span>
                  <span>{s.label}</span>
                </button>
              ))}
            </div>

            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
              <p className="font-bold text-lcw-navy">Live Financial Summary</p>
              <div className="mt-2 space-y-1 text-slate-600">
                <div className="flex justify-between">
                  <span>Taxable:</span>
                  <span className="font-semibold text-lcw-navy">
                    {formatInrClient(financials.taxableAmount)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>GST ({supplyType.replace(/_/g, ' ')}):</span>
                  <span className="font-semibold text-lcw-navy">
                    {formatInrClient(financials.totalTax)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1 font-bold text-lcw-navy">
                  <span>Total:</span>
                  <span>{formatInrClient(financials.contractValue)}</span>
                </div>
                <div className="flex justify-between text-[11px]">
                  <span>Advance / Balance:</span>
                  <span>
                    {formatInrClient(financials.advanceAmount)} /{' '}
                    {formatInrClient(financials.balanceAmount)}
                  </span>
                </div>
              </div>
            </div>
          </aside>

          {/* Right Step Content */}
          <div className="min-w-0 lg:col-span-9"><DocumentEditorFrame title="Agreement" division={String(agreementType)} subtitle={agreementCode}>
            {/* STEP 1 */}
            {step === 1 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  1. Select Agreement Service Type & Template
                </h3>
                <p className="text-xs text-slate-600">
                  Choose a dedicated engineering template (auto-loads structured sections and default terms) or build a fully manual custom agreement.
                </p>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {[
                    {
                      type: AgreementType.CCTV_INSTALLATION,
                      badge: 'Template A • 24 Clauses',
                      heading: 'CCTV & Security Systems Installation',
                      desc: 'Includes multi-row Camera Schedule, DVR/NVR model specs, storage retention, cabling & accessories.',
                    },
                    {
                      type: AgreementType.ELEVATOR_INSTALLATION,
                      badge: 'Template B • 33 Clauses',
                      heading: 'Lift & Elevator Installation',
                      desc: 'Includes multi-lift unit specs, shaft/civil responsibilities, electrical power, testing & compliance docs.',
                    },
                    {
                      type: AgreementType.ELECTRICAL_WORK,
                      badge: 'Template C • 26 Clauses',
                      heading: 'Electrical Services Installation',
                      desc: 'Includes wiring, cables, switchgear, DBs, panels, lighting, earthing, labour & testing specifications.',
                    },
                    {
                      type: AgreementType.MANUAL,
                      badge: 'Flexible Custom Entry',
                      heading: 'Manual Agreement Builder',
                      desc: 'Create standalone agreement with manual customer entry, custom items, GST & clauses without CRM dependencies.',
                    },
                  ].map((card) => (
                    <button
                      key={card.type}
                      type="button"
                      onClick={() => handleSelectType(card.type)}
                      className={`rounded-xl border p-4 text-left transition ${
                        agreementType === card.type
                          ? 'border-lcw-blue bg-lcw-light/50 ring-2 ring-lcw-blue/20'
                          : 'border-slate-200 hover:border-lcw-navy/40'
                      }`}
                    >
                      <span className="inline-block rounded bg-lcw-navy px-2 py-0.5 text-[10px] font-bold text-white">
                        {card.badge}
                      </span>
                      <p className="mt-2 text-sm font-bold text-lcw-navy">
                        {card.heading}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">{card.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 2 */}
            {step === 2 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  2. Customer Information
                </h3>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'existing' as const, label: 'Existing CRM Customer' },
                    { id: 'manual' as const, label: 'Manual Customer Entry (Standalone)' },
                    { id: 'create' as const, label: '+ Create & Save New CRM Customer' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setDirty(true);
                        setCustomerMode(tab.id);
                      }}
                      className={`rounded-lg px-3.5 py-2 text-xs font-bold transition ${
                        customerMode === tab.id
                          ? 'bg-lcw-navy text-white'
                          : 'border border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {customerMode === 'existing' && (
                  <div className="space-y-3">
                    <label className="block text-xs font-bold text-lcw-navy">
                      Select Registered Customer
                    </label>
                    <select
                      value={customerId}
                      onChange={(e) => {
                        setDirty(true);
                        setCustomerId(e.target.value);
                        const c = customers.find((x) => x._id === e.target.value);
                        if (c?.billingAddress && !installationAddress) {
                          setInstallationAddress(c.billingAddress);
                        }
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="">-- Choose a CRM customer --</option>
                      {customers.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.customerCode} — {c.name}
                          {c.companyName ? ` (${c.companyName})` : ''} ({c.primaryMobile})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {customerMode === 'manual' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Customer / Contact Name *
                      </label>
                      <input
                        type="text"
                        value={manualCustomer.name}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({ ...manualCustomer, name: e.target.value });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        placeholder="e.g., Ramesh Infrastructure Pvt Ltd"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Company Name
                      </label>
                      <input
                        type="text"
                        value={manualCustomer.companyName}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({
                            ...manualCustomer,
                            companyName: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Mobile / Phone
                      </label>
                      <input
                        type="text"
                        value={manualCustomer.mobile}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({ ...manualCustomer, mobile: e.target.value });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Email
                      </label>
                      <input
                        type="email"
                        value={manualCustomer.email}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({ ...manualCustomer, email: e.target.value });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        GSTIN (Optional)
                      </label>
                      <input
                        type="text"
                        value={manualCustomer.gstNumber}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({
                            ...manualCustomer,
                            gstNumber: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Billing Address
                      </label>
                      <input
                        type="text"
                        value={manualCustomer.billingAddress}
                        onChange={(e) => {
                          setDirty(true);
                          setManualCustomer({
                            ...manualCustomer,
                            billingAddress: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}

                {customerMode === 'create' && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        value={createCustomer.name}
                        onChange={(e) => {
                          setDirty(true);
                          setCreateCustomer({ ...createCustomer, name: e.target.value });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Primary Mobile (10-digit) *
                      </label>
                      <input
                        type="text"
                        value={createCustomer.primaryMobile}
                        onChange={(e) => {
                          setDirty(true);
                          setCreateCustomer({
                            ...createCustomer,
                            primaryMobile: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Company Name
                      </label>
                      <input
                        type="text"
                        value={createCustomer.companyName}
                        onChange={(e) => {
                          setDirty(true);
                          setCreateCustomer({
                            ...createCustomer,
                            companyName: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Email / GSTIN
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          placeholder="Email"
                          value={createCustomer.email}
                          onChange={(e) => {
                            setDirty(true);
                            setCreateCustomer({ ...createCustomer, email: e.target.value });
                          }}
                          className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="GSTIN"
                          value={createCustomer.gstNumber}
                          onChange={(e) => {
                            setDirty(true);
                            setCreateCustomer({
                              ...createCustomer,
                              gstNumber: e.target.value,
                            });
                          }}
                          className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Billing Address
                      </label>
                      <input
                        type="text"
                        value={createCustomer.billingAddress}
                        onChange={(e) => {
                          setDirty(true);
                          setCreateCustomer({
                            ...createCustomer,
                            billingAddress: e.target.value,
                          });
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 3 */}
            {step === 3 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  3. Project, Dates & Site Details
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Agreement Title *
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => {
                        setDirty(true);
                        setTitle(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Agreement Date
                    </label>
                    <input
                      type="date"
                      value={agreementDate}
                      onChange={(e) => {
                        setDirty(true);
                        setAgreementDate(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Warranty Period
                    </label>
                    <input
                      type="text"
                      value={warrantyPeriod}
                      onChange={(e) => {
                        setDirty(true);
                        setWarrantyPeriod(e.target.value);
                      }}
                      placeholder="e.g., 12 Months from Commissioning"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Effective / Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setDirty(true);
                        setStartDate(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Completion / Expiry Date
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => {
                        setDirty(true);
                        setEndDate(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Link CRM Project (Optional)
                    </label>
                    <select
                      value={projectId}
                      onChange={(e) => {
                        setDirty(true);
                        setProjectId(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="">-- Optional / Manual --</option>
                      {projects.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.projectCode} — {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Link CRM Quotation (Optional)
                    </label>
                    <select
                      value={quotationId}
                      onChange={(e) => {
                        setDirty(true);
                        setQuotationId(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value="">-- Optional / Manual --</option>
                      {quotations.map((q) => (
                        <option key={q._id} value={q._id}>
                          {q.quotationCode} — {q.title} ({formatInrClient(q.grandTotal)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Installation Site Address
                    </label>
                    <input
                      type="text"
                      value={installationAddress}
                      onChange={(e) => {
                        setDirty(true);
                        setInstallationAddress(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Project Description
                    </label>
                    <textarea
                      rows={2}
                      value={projectDescription}
                      onChange={(e) => {
                        setDirty(true);
                        setProjectDescription(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Summary Scope of Work
                    </label>
                    <textarea
                      rows={2}
                      value={scopeOfWork}
                      onChange={(e) => {
                        setDirty(true);
                        setScopeOfWork(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* STEP 4 DYNAMIC SPECS */}
            {step === 4 && (
              <div className="space-y-5">
                <h3 className="text-base font-bold text-lcw-navy">
                  4. Service Technical Specifications (
                  {String(agreementType).replace(/_/g, ' ')})
                </h3>

                {(agreementType === AgreementType.CCTV_INSTALLATION ||
                  templateKey === 'CCTV_SECURITY_INSTALLATION') && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          Hardware Summary
                        </label>
                        <input
                          type="text"
                          value={cctvSpecs.hardwareSummary}
                          onChange={(e) => {
                            setDirty(true);
                            setCctvSpecs({ ...cctvSpecs, hardwareSummary: e.target.value });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          DVR / NVR Model
                        </label>
                        <input
                          type="text"
                          value={cctvSpecs.dvrNvrModel}
                          onChange={(e) => {
                            setDirty(true);
                            setCctvSpecs({ ...cctvSpecs, dvrNvrModel: e.target.value });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          Channels
                        </label>
                        <input
                          type="text"
                          value={cctvSpecs.channels}
                          onChange={(e) => {
                            setDirty(true);
                            setCctvSpecs({ ...cctvSpecs, channels: e.target.value });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          Storage Capacity & Retention
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Storage e.g. 4TB"
                            value={cctvSpecs.storageCapacity}
                            onChange={(e) => {
                              setDirty(true);
                              setCctvSpecs({ ...cctvSpecs, storageCapacity: e.target.value });
                            }}
                            className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Retention e.g. 30 Days"
                            value={cctvSpecs.recordingRetentionDays}
                            onChange={(e) => {
                              setDirty(true);
                              setCctvSpecs({
                                ...cctvSpecs,
                                recordingRetentionDays: e.target.value,
                              });
                            }}
                            className="w-1/2 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          Cabling & Accessories
                        </label>
                        <input
                          type="text"
                          value={cctvSpecs.cablingAndAccessories}
                          onChange={(e) => {
                            setDirty(true);
                            setCctvSpecs({
                              ...cctvSpecs,
                              cablingAndAccessories: e.target.value,
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          Remote Viewing Setup
                        </label>
                        <input
                          type="text"
                          value={cctvSpecs.remoteViewingSetup}
                          onChange={(e) => {
                            setDirty(true);
                            setCctvSpecs({
                              ...cctvSpecs,
                              remoteViewingSetup: e.target.value,
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200 p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                        <h4 className="text-xs font-bold uppercase text-lcw-navy">
                          Multi-Row Camera Schedule ({cctvSpecs.cameras.length} rows)
                        </h4>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={syncCamerasToLineItems}
                            className="rounded-lg border border-lcw-blue px-3 py-1.5 text-xs font-bold text-lcw-blue hover:bg-lcw-light"
                          >
                            Sync Schedule to BOM Items
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDirty(true);
                              setCctvSpecs({
                                ...cctvSpecs,
                                cameras: [
                                  ...cctvSpecs.cameras,
                                  {
                                    ...EMPTY_CAMERA,
                                    cameraNumber: `CAM-${cctvSpecs.cameras.length + 1}`,
                                  },
                                ],
                              });
                            }}
                            className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
                          >
                            + Add Camera Row
                          </button>
                        </div>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-slate-100 text-lcw-navy">
                            <tr>
                              <th className="p-2 text-left">Cam No</th>
                              <th className="p-2 text-left">Type</th>
                              <th className="p-2 text-left">Resolution</th>
                              <th className="p-2 text-left">Location</th>
                              <th className="p-2 text-right">Qty</th>
                              <th className="p-2 text-right">Unit Price</th>
                              <th className="p-2 text-right">Total</th>
                              <th className="p-2"></th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {cctvSpecs.cameras.map((cam, idx) => (
                              <tr key={idx}>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={cam.cameraNumber}
                                    onChange={(e) => {
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = { ...cam, cameraNumber: e.target.value };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-20 rounded border border-slate-300 px-2 py-1"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={cam.cameraType}
                                    onChange={(e) => {
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = { ...cam, cameraType: e.target.value };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-32 rounded border border-slate-300 px-2 py-1"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={cam.resolution}
                                    onChange={(e) => {
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = { ...cam, resolution: e.target.value };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-28 rounded border border-slate-300 px-2 py-1"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="text"
                                    value={cam.location}
                                    onChange={(e) => {
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = { ...cam, location: e.target.value };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-32 rounded border border-slate-300 px-2 py-1"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min={1}
                                    value={cam.quantity}
                                    onChange={(e) => {
                                      const qty = Math.max(1, Number(e.target.value) || 1);
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = {
                                        ...cam,
                                        quantity: qty,
                                        totalPrice: round2(qty * cam.unitPrice),
                                      };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-16 rounded border border-slate-300 px-2 py-1 text-right"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    value={cam.unitPrice}
                                    onChange={(e) => {
                                      const price = Math.max(0, Number(e.target.value) || 0);
                                      const next = [...cctvSpecs.cameras];
                                      next[idx] = {
                                        ...cam,
                                        unitPrice: price,
                                        totalPrice: round2(cam.quantity * price),
                                      };
                                      setCctvSpecs({ ...cctvSpecs, cameras: next });
                                      setDirty(true);
                                    }}
                                    className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                                  />
                                </td>
                                <td className="p-1.5 text-right font-bold text-lcw-navy">
                                  {formatInrClient(cam.quantity * cam.unitPrice)}
                                </td>
                                <td className="p-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setDirty(true);
                                      setCctvSpecs({
                                        ...cctvSpecs,
                                        cameras: cctvSpecs.cameras.filter((_, i) => i !== idx),
                                      });
                                    }}
                                    className="text-rose-600 hover:underline"
                                  >
                                    Remove
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {(agreementType === AgreementType.ELEVATOR_INSTALLATION ||
                  templateKey === 'LIFT_ELEVATOR_INSTALLATION') && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="text-xs text-slate-600">
                        Configure one or multiple elevators covered under this agreement.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setDirty(true);
                          setLiftSpecs({
                            ...liftSpecs,
                            lifts: [
                              ...liftSpecs.lifts,
                              {
                                ...EMPTY_LIFT,
                                liftLabel: `Lift Unit ${liftSpecs.lifts.length + 1}`,
                              },
                            ],
                          });
                        }}
                        className="rounded-lg bg-lcw-navy px-3 py-1.5 text-xs font-bold text-white"
                      >
                        + Add Another Lift Unit
                      </button>
                    </div>

                    {liftSpecs.lifts.map((lift, idx) => (
                      <div
                        key={idx}
                        className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-lcw-navy">
                            Lift Unit #{idx + 1}
                          </span>
                          {liftSpecs.lifts.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setDirty(true);
                                setLiftSpecs({
                                  ...liftSpecs,
                                  lifts: liftSpecs.lifts.filter((_, i) => i !== idx),
                                });
                              }}
                              className="text-xs font-bold text-rose-600 hover:underline"
                            >
                              Remove Unit
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          {(
                            [
                              ['liftLabel', 'Unit Name / Label'],
                              ['liftCategory', 'Category (Passenger/Goods)'],
                              ['liftType', 'Lift Type (MRL/Traction)'],
                              ['capacity', 'Rated Capacity'],
                              ['floors', 'Number of Floors'],
                              ['stops', 'Stops / Openings'],
                              ['speed', 'Speed'],
                              ['doorType', 'Door Type'],
                              ['machineAndController', 'Machine & Controller'],
                            ] as Array<[keyof LiftUnitSpec, string]>
                          ).map(([field, lbl]) => (
                            <div key={field}>
                              <label className="mb-1 block text-[11px] font-bold text-slate-700">
                                {lbl}
                              </label>
                              <input
                                type="text"
                                value={lift[field]}
                                onChange={(e) => {
                                  const next = [...liftSpecs.lifts];
                                  next[idx] = { ...lift, [field]: e.target.value };
                                  setLiftSpecs({ ...liftSpecs, lifts: next });
                                  setDirty(true);
                                }}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          ))}
                          <div className="sm:col-span-3">
                            <label className="mb-1 block text-[11px] font-bold text-slate-700">
                              Cabin Technical Specs & Materials / Accessories
                            </label>
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input
                                type="text"
                                value={lift.technicalSpecs}
                                onChange={(e) => {
                                  const next = [...liftSpecs.lifts];
                                  next[idx] = { ...lift, technicalSpecs: e.target.value };
                                  setLiftSpecs({ ...liftSpecs, lifts: next });
                                  setDirty(true);
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                value={lift.materialsAndAccessories}
                                onChange={(e) => {
                                  const next = [...liftSpecs.lifts];
                                  next[idx] = {
                                    ...lift,
                                    materialsAndAccessories: e.target.value,
                                  };
                                  setLiftSpecs({ ...liftSpecs, lifts: next });
                                  setDirty(true);
                                }}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {(
                        [
                          ['scopeOfSupply', 'Scope of Supply'],
                          ['civilWorkResponsibilities', 'Civil Work Responsibilities'],
                          ['electricalRequirements', 'Electrical Requirements'],
                          ['deliverySchedule', 'Delivery Schedule'],
                          ['installationTimeline', 'Installation Timeline'],
                          ['testingAndCommissioning', 'Testing & Commissioning'],
                          ['safetyComplianceDocs', 'Safety & Compliance Documentation'],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key} className={key === 'safetyComplianceDocs' ? 'sm:col-span-2' : ''}>
                          <label className="mb-1 block text-xs font-bold text-lcw-navy">
                            {label}
                          </label>
                          <input
                            type="text"
                            value={liftSpecs[key]}
                            onChange={(e) => {
                              setDirty(true);
                              setLiftSpecs({ ...liftSpecs, [key]: e.target.value });
                            }}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {(agreementType === AgreementType.ELECTRICAL_WORK ||
                  templateKey === 'ELECTRICAL_SERVICES_INSTALLATION') && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {(
                      [
                        ['scopeOfElectricalWork', 'Scope of Electrical Work'],
                        ['wiringSpecifications', 'Wiring Specifications'],
                        ['cableSpecifications', 'Cable Specifications'],
                        ['switchesAndAccessories', 'Switches & Accessories'],
                        ['distributionBoards', 'Distribution Boards'],
                        ['electricalPanels', 'Electrical Panels'],
                        ['lightingAndFixtures', 'Lighting & Fixtures'],
                        ['earthingAndProtection', 'Earthing & Protection'],
                        ['labourSummary', 'Labour Charges Scope'],
                        ['materialSummary', 'Material Supply Summary'],
                        ['testingAndInspection', 'Testing & Inspection'],
                        ['safetyResponsibilities', 'Safety Responsibilities'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key}>
                        <label className="mb-1 block text-xs font-bold text-lcw-navy">
                          {label}
                        </label>
                        <input
                          type="text"
                          value={electricalSpecs[key]}
                          onChange={(e) => {
                            setDirty(true);
                            setElectricalSpecs({
                              ...electricalSpecs,
                              [key]: e.target.value,
                            });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {agreementType === AgreementType.MANUAL && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                    Manual Custom Agreement mode relies directly on your Scope of Work, unlimited Line Items table, and custom clauses without locking you into a rigid hardware form.
                  </div>
                )}
              </div>
            )}

            {/* STEP 5 LINE ITEMS / BOM */}
            {step === 5 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-lcw-navy">
                      5. Unlimited Line Items, Equipment & Labour Schedule
                    </h3>
                    <p className="text-xs text-slate-500">
                      Add materials, hardware, installation charges, or services. Totals and GST compute live without double-counting.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDirty(true);
                      setItems([...items, { ...EMPTY_ITEM }]);
                    }}
                    className="rounded-lg bg-lcw-blue px-3.5 py-2 text-xs font-bold text-white"
                  >
                    + Add Line Item
                  </button>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-lcw-navy text-white">
                      <tr>
                        <th className="p-2 text-left">Description & Spec</th>
                        <th className="p-2 text-left">HSN</th>
                        <th className="p-2 text-right">Qty</th>
                        <th className="p-2 text-left">Unit</th>
                        <th className="p-2 text-right">Rate</th>
                        <th className="p-2 text-right">Disc %</th>
                        <th className="p-2 text-right">GST %</th>
                        <th className="p-2 text-right">Line Total</th>
                        <th className="p-2"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {items.map((item, idx) => {
                        const calc = financials.items[idx];
                        return (
                          <tr key={idx}>
                            <td className="p-2">
                              <input
                                type="text"
                                placeholder="Item description"
                                value={item.description}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = { ...item, description: e.target.value };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="mb-1 w-48 rounded border border-slate-300 px-2 py-1 font-medium"
                              />
                              <input
                                type="text"
                                placeholder="Optional specification"
                                value={item.specification}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = { ...item, specification: e.target.value };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-48 rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-600"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={item.hsnSac}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = { ...item, hsnSac: e.target.value };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-16 rounded border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={0}
                                value={item.quantity}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = {
                                    ...item,
                                    quantity: Number(e.target.value) || 0,
                                  };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-right"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                value={item.unit}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = { ...item, unit: e.target.value };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-16 rounded border border-slate-300 px-2 py-1"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={0}
                                value={item.unitPrice}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = {
                                    ...item,
                                    unitPrice: Number(e.target.value) || 0,
                                  };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-24 rounded border border-slate-300 px-2 py-1 text-right"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={item.discountPercent}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = {
                                    ...item,
                                    discountPercent: Number(e.target.value) || 0,
                                  };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-14 rounded border border-slate-300 px-2 py-1 text-right"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={0}
                                max={50}
                                value={item.gstPercent}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[idx] = {
                                    ...item,
                                    gstPercent: Number(e.target.value) || 0,
                                  };
                                  setItems(next);
                                  setDirty(true);
                                }}
                                className="w-14 rounded border border-slate-300 px-2 py-1 text-right"
                              />
                            </td>
                            <td className="p-2 text-right font-bold text-lcw-navy">
                              {formatInrClient(calc?.lineTotal ?? 0)}
                            </td>
                            <td className="p-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setDirty(true);
                                  setItems(items.filter((_, i) => i !== idx));
                                }}
                                className="text-rose-600 hover:underline"
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* STEP 6 PRICING & GST */}
            {step === 6 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  6. Pricing & GST Configuration
                </h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      GST Supply Classification
                    </label>
                    <select
                      value={supplyType}
                      onChange={(e) => {
                        setDirty(true);
                        setSupplyType(e.target.value as GstSupplyType);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      <option value={GstSupplyType.INTRA_STATE}>
                        Intra-State (CGST + SGST Split)
                      </option>
                      <option value={GstSupplyType.INTER_STATE}>
                        Inter-State (IGST)
                      </option>
                      <option value={GstSupplyType.EXEMPT}>
                        GST Exempt (0% Tax)
                      </option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2 pt-5">
                    <input
                      id="taxInclusiveCheck"
                      type="checkbox"
                      checked={taxInclusive}
                      onChange={(e) => {
                        setDirty(true);
                        setTaxInclusive(e.target.checked);
                      }}
                    />
                    <label
                      htmlFor="taxInclusiveCheck"
                      className="text-xs font-semibold text-lcw-navy"
                    >
                      Item rates are GST Inclusive (back-calculate taxable value)
                    </label>
                  </div>
                  {items.length === 0 && (
                    <div>
                      <label className="mb-1 block text-xs font-bold text-lcw-navy">
                        Manual Lumpsum Contract Value (Rs.)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={manualContractValue}
                        onChange={(e) => {
                          setDirty(true);
                          setManualContractValue(Number(e.target.value) || 0);
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Advance Payable (Rs.)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={advanceAmount}
                      onChange={(e) => {
                        setDirty(true);
                        setAdvanceAmount(Number(e.target.value) || 0);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div>
                      <span className="text-slate-500">Subtotal</span>
                      <p className="font-bold text-lcw-navy">
                        {formatInrClient(financials.subtotal)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Discount</span>
                      <p className="font-bold text-slate-700">
                        -{formatInrClient(financials.totalDiscount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">Taxable Value</span>
                      <p className="font-bold text-lcw-navy">
                        {formatInrClient(financials.taxableAmount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-500">
                        {supplyType === GstSupplyType.INTER_STATE
                          ? 'IGST Total'
                          : 'CGST + SGST'}
                      </span>
                      <p className="font-bold text-lcw-navy">
                        {supplyType === GstSupplyType.INTER_STATE
                          ? formatInrClient(financials.igstAmount)
                          : `${formatInrClient(financials.cgstAmount)} + ${formatInrClient(financials.sgstAmount)}`}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap justify-between border-t border-slate-200 pt-3 text-sm font-bold text-lcw-navy">
                    <span>Grand Total: {formatInrClient(financials.contractValue)}</span>
                    <span>
                      Advance: {formatInrClient(financials.advanceAmount)} | Balance:{' '}
                      {formatInrClient(financials.balanceAmount)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 7 PAYMENT SCHEDULE */}
            {step === 7 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-lcw-navy">
                    7. Payment Milestones Schedule
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setDirty(true);
                      setPaymentSchedule([
                        ...paymentSchedule,
                        {
                          label: 'Milestone Stage',
                          percentage: 0,
                          amount: 0,
                          status: 'PENDING',
                          notes: '',
                        },
                      ]);
                    }}
                    className="rounded-lg bg-lcw-blue px-3.5 py-2 text-xs font-bold text-white"
                  >
                    + Add Milestone
                  </button>
                </div>

                <div className="space-y-2.5">
                  {paymentSchedule.map((m, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 text-xs sm:grid-cols-6"
                    >
                      <input
                        type="text"
                        placeholder="Stage description"
                        value={m.label}
                        onChange={(e) => {
                          const next = [...paymentSchedule];
                          next[idx] = { ...m, label: e.target.value };
                          setPaymentSchedule(next);
                          setDirty(true);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1.5 sm:col-span-2"
                      />
                      <input
                        type="number"
                        placeholder="%"
                        value={m.percentage}
                        onChange={(e) => {
                          const pct = Number(e.target.value) || 0;
                          const next = [...paymentSchedule];
                          next[idx] = {
                            ...m,
                            percentage: pct,
                            amount: round2((financials.contractValue * pct) / 100),
                          };
                          setPaymentSchedule(next);
                          setDirty(true);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1.5"
                      />
                      <input
                        type="number"
                        placeholder="Amount"
                        value={
                          m.amount ||
                          round2((financials.contractValue * (m.percentage || 0)) / 100)
                        }
                        onChange={(e) => {
                          const next = [...paymentSchedule];
                          next[idx] = { ...m, amount: Number(e.target.value) || 0 };
                          setPaymentSchedule(next);
                          setDirty(true);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1.5"
                      />
                      <select
                        value={m.status}
                        onChange={(e) => {
                          const next = [...paymentSchedule];
                          next[idx] = {
                            ...m,
                            status: e.target.value as 'PENDING' | 'PAID',
                          };
                          setPaymentSchedule(next);
                          setDirty(true);
                        }}
                        className="rounded border border-slate-300 px-2.5 py-1.5"
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="PAID">PAID</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setDirty(true);
                          setPaymentSchedule(paymentSchedule.filter((_, i) => i !== idx));
                        }}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* STEP 8 TERMS & CLAUSES */}
            {step === 8 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  8. Commercial Terms, Warranty & Agreement Clauses
                </h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Payment Terms
                    </label>
                    <textarea
                      rows={2}
                      value={paymentTerms}
                      onChange={(e) => {
                        setDirty(true);
                        setPaymentTerms(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Warranty Conditions
                    </label>
                    <textarea
                      rows={2}
                      value={warrantyConditions}
                      onChange={(e) => {
                        setDirty(true);
                        setWarrantyConditions(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      AMC Conditions
                    </label>
                    <textarea
                      rows={2}
                      value={amcConditions}
                      onChange={(e) => {
                        setDirty(true);
                        setAmcConditions(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-lcw-navy">
                      Additional Special Terms / Notes
                    </label>
                    <textarea
                      rows={2}
                      value={termsAndConditions}
                      onChange={(e) => {
                        setDirty(true);
                        setTermsAndConditions(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase text-lcw-navy">
                    Agreement Clause Sections ({sections.filter((s) => s.enabled).length}{' '}
                    Enabled for PDF)
                  </h4>
                  <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                    {sections.map((sec, idx) => (
                      <div
                        key={sec.key}
                        className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 font-bold text-lcw-navy">
                            <input
                              type="checkbox"
                              checked={sec.enabled}
                              onChange={(e) => {
                                const next = [...sections];
                                next[idx] = { ...sec, enabled: e.target.checked };
                                setSections(next);
                                setDirty(true);
                              }}
                            />
                            <span>
                              {idx + 1}. {sec.title}
                            </span>
                          </label>
                        </div>
                        <textarea
                          rows={2}
                          value={(sec.clauses || []).join('\n')}
                          onChange={(e) => {
                            const next = [...sections];
                            next[idx] = {
                              ...sec,
                              clauses: e.target.value.split('\n'),
                            };
                            setSections(next);
                            setDirty(true);
                          }}
                          className="mt-2 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 9 SIGNATURES */}
            {step === 9 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  9. Signatures & Execution Mode
                </h3>
                <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                  <strong>Signature Verification Integrity:</strong> Uploaded customer signature images are printed explicitly as{' '}
                  <em>&quot;Uploaded Signature Image (Non-Cryptographic)&quot;</em> and manual blanks as{' '}
                  <em>&quot;Manual Print Signature&quot;</em>. Never mark an agreement digitally signed unless authenticated.
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold uppercase text-lcw-navy">
                      Customer Signatory
                    </h4>
                    <input
                      type="text"
                      placeholder="Customer Signatory Name"
                      value={customerSignatureName}
                      onChange={(e) => {
                        setDirty(true);
                        setCustomerSignatureName(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Customer Designation"
                      value={customerDesignation}
                      onChange={(e) => {
                        setDirty(true);
                        setCustomerDesignation(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Execution Mode
                      </label>
                      <select
                        value={customerSignatureMode}
                        onChange={(e) => {
                          setDirty(true);
                          setCustomerSignatureMode(
                            e.target.value as 'MANUAL_PRINT' | 'IMAGE_UPLOAD',
                          );
                        }}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      >
                        <option value="MANUAL_PRINT">Manual Print Signature</option>
                        <option value="IMAGE_UPLOAD">Uploaded Signature Image (PNG/JPG)</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-bold text-slate-700">
                        Upload Customer Signature Image (PNG/JPEG)
                      </label>
                      <input
                        type="file"
                        accept="image/png,image/jpeg"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setPendingSigFile(f);
                          if (f) setCustomerSignatureMode('IMAGE_UPLOAD');
                          setDirty(true);
                        }}
                        className="text-xs"
                      />
                      {hasUploadedSigImage && !pendingSigFile && (
                        <p className="mt-1 text-[11px] font-semibold text-emerald-700">
                          Customer signature image saved on agreement.
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h4 className="text-xs font-bold uppercase text-lcw-navy">
                      LIFTCRAFT WORKS Authorized Signatory
                    </h4>
                    <input
                      type="text"
                      placeholder="Company Signatory Name"
                      value={companySignatoryName}
                      onChange={(e) => {
                        setDirty(true);
                        setCompanySignatoryName(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="Designation"
                      value={companyDesignation}
                      onChange={(e) => {
                        setDirty(true);
                        setCompanyDesignation(e.target.value);
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                    <p className="text-[11px] text-slate-500">
                      Company authorized signature and official stamp configured in Payment & PDF Settings are embedded automatically in the generated A4 PDF.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 10 REVIEW & PDF */}
            {step === 10 && (
              <div className="space-y-4">
                <h3 className="text-base font-bold text-lcw-navy">
                  10. Final Review, Approval & A4 PDF Export
                </h3>
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-3">
                  <div>
                    <span className="text-slate-500">Agreement Title</span>
                    <p className="font-bold text-lcw-navy">{title}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Service Type</span>
                    <p className="font-bold text-lcw-navy">
                      {String(agreementType).replace(/_/g, ' ')}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Contract Grand Total</span>
                    <p className="font-bold text-lcw-navy">
                      {formatInrClient(financials.contractValue)}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Line Items / Milestones</span>
                    <p className="font-semibold text-slate-700">
                      {items.length} items • {paymentSchedule.length} milestones
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Enabled Clauses</span>
                    <p className="font-semibold text-slate-700">
                      {sections.filter((s) => s.enabled).length} of {sections.length} sections
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Execution Mode</span>
                    <p className="font-semibold text-slate-700">{customerSignatureMode}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => saveAgreement(false)}
                    className="rounded-lg bg-lcw-blue px-4 py-2 text-xs font-bold text-white"
                  >
                    Save Draft
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleWorkflowStepAction('SUBMIT_FOR_REVIEW')}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-800"
                  >
                    Submit for Review
                  </button>
                  {canApprove && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleWorkflowStepAction('APPROVE')}
                      className="rounded-lg border border-emerald-300 bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
                    >
                      Approve Agreement
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleWorkflowStepAction('MARK_SIGNED')}
                    className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-white"
                  >
                    Mark Signed & Active
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPayload({...buildSavePayload(),pdfCustomer:customers.find(c=>c._id===customerId)})}
                    className="rounded-lg border border-lcw-navy px-4 py-2 text-xs font-bold text-lcw-navy"
                  >
                    Generate & Print PDF
                  </button>
                </div>
              </div>
            )}

            {/* Step Footer Navigation */}
            <div className="mt-6 flex items-center justify-between border-t border-slate-200 pt-4">
              <button
                type="button"
                disabled={step === 1}
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-40"
              >
                Previous Step
              </button>
              <span className="text-xs font-semibold text-slate-500">
                Step {step} of {STEPS.length}
              </span>
              <button
                type="button"
                disabled={step === STEPS.length}
                onClick={() => setStep((s) => Math.min(STEPS.length, s + 1))}
                className="rounded-lg bg-lcw-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-40"
              >
                Next Step
              </button>
            </div>
          </DocumentEditorFrame></div>
        </div>
      )}

      <PdfPreviewModal
        open={Boolean(previewPayload)}
        title={`${agreementCode} — Live A4 Agreement PDF Preview`}
        fileName={`${agreementCode}.pdf`}
        previewPayload={previewPayload || undefined}
        previewEndpoint="/agreements/preview-pdf"
        onClose={() => setPreviewPayload(null)}
      />
    </CrmShell>
  );
}

export default function AgreementEditorPage() {
  return (
    <Suspense
      fallback={
        <CrmShell title="Agreement Editor" subtitle="Loading agreement builder...">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-500">
            Initializing 10-step agreement builder...
          </div>
        </CrmShell>
      }
    >
      <AgreementEditorInner />
    </Suspense>
  );
}
