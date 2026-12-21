'use client';

import React, { useEffect, useState } from 'react';
import {
  amountInWordsInr,
  LCW_SUPPORTED_ELEVATOR_CATEGORIES,
  type WorksContractAgreementData,
} from '@lcw/shared';
import { fetchPaginated } from '../modules/api-client';

interface QuotationOption {
  _id: string;
  quotationCode?: string;
  title?: string;
  customerId?:
    | string
    | {
        _id: string;
        customerCode?: string;
        name?: string;
        companyName?: string;
        primaryMobile?: string;
        email?: string;
        billingAddress?: string;
        gstNumber?: string;
      };
  projectLocation?: string;
  grandTotal?: number;
  subtotal?: number;
  discountAmount?: number;
  taxableAmount?: number;
  gstAmount?: number;
  elevatorSpecs?: {
    elevatorType?: string;
    numberOfFloors?: string | number;
    numberOfStops?: number;
    numberOfOpenings?: number;
    capacity?: string;
    speed?: string;
    driveSystem?: string;
    machineRoomType?: string;
    doorType?: string;
    cabinFinish?: string;
    powerSupply?: string;
    controller?: string;
  };
  paymentMilestones?: Array<{ label: string; percentage?: number }>;
}

interface WorksContractFormProps {
  value: WorksContractAgreementData;
  onChange: (next: WorksContractAgreementData) => void;
  onSyncFromHeader?: () => void;
}

type WcaTab = 'control' | 'commercial' | 'annex_ae' | 'annex_fj';

export function WorksContractForm({
  value,
  onChange,
  onSyncFromHeader,
}: WorksContractFormProps) {
  const [subTab, setSubTab] = useState<WcaTab>('control');
  const [quotations, setQuotations] = useState<QuotationOption[]>([]);
  const [selectedQuotationId, setSelectedQuotationId] = useState('');

  useEffect(() => {
    let active = true;
    fetchPaginated<QuotationOption>('/quotations', { page: 1, limit: 100 })
      .then((res) => {
        if (active) setQuotations(res.data || []);
      })
      .catch(() => {
        // Optional quotation enrichment
      });
    return () => {
      active = false;
    };
  }, []);

  function applyQuotation(qid: string) {
    setSelectedQuotationId(qid);
    const q = quotations.find((item) => item._id === qid);
    if (!q) return;

    const cust = typeof q.customerId === 'object' ? q.customerId : undefined;
    const total = Number(q.grandTotal || 0);
    const subtotal = Number(q.subtotal || total);
    const discount = Number(q.discountAmount || 0);
    const taxable = Number(q.taxableAmount || Math.max(0, subtotal - discount));
    const gst = Number(q.gstAmount || 0);

    const next: WorksContractAgreementData = {
      ...value,
      documentControl: {
        ...value.documentControl,
        quotationNumber: q.quotationCode || value.documentControl.quotationNumber,
        customerId: cust?.customerCode || value.documentControl.customerId,
        projectName: q.title || value.documentControl.projectName,
        projectAddress: q.projectLocation || value.documentControl.projectAddress,
      },
      parties: {
        ...value.parties,
        customerName: cust?.name || value.parties.customerName,
        customerCompanyName: cust?.companyName || value.parties.customerCompanyName,
        customerAddress: cust?.billingAddress || value.parties.customerAddress,
        customerMobile: cust?.primaryMobile || value.parties.customerMobile,
        customerEmail: cust?.email || value.parties.customerEmail,
        customerGstin: cust?.gstNumber || value.parties.customerGstin,
      },
      projectDetails: {
        ...value.projectDetails,
        elevatorCategory:
          q.elevatorSpecs?.elevatorType || value.projectDetails.elevatorCategory,
        numberOfFloors:
          q.elevatorSpecs?.numberOfFloors !== undefined
            ? String(q.elevatorSpecs.numberOfFloors)
            : value.projectDetails.numberOfFloors,
        numberOfStops:
          q.elevatorSpecs?.numberOfStops !== undefined
            ? String(q.elevatorSpecs.numberOfStops)
            : value.projectDetails.numberOfStops,
        numberOfEntrances:
          q.elevatorSpecs?.numberOfOpenings !== undefined
            ? String(q.elevatorSpecs.numberOfOpenings)
            : value.projectDetails.numberOfEntrances,
      },
      pricingSummary:
        total > 0
          ? {
              ...value.pricingSummary,
              basicContractValue: subtotal,
              discount,
              taxableAmount: taxable,
              gst,
              totalContractValue: total,
              amountInWords: amountInWordsInr(total),
            }
          : value.pricingSummary,
      paymentMilestones:
        q.paymentMilestones && q.paymentMilestones.length > 0
          ? q.paymentMilestones.map((m) => ({
              stage: m.label,
              percentage: `${m.percentage ?? 0}%`,
            }))
          : value.paymentMilestones,
      annexureA: {
        ...value.annexureA,
        liftCategory: q.elevatorSpecs?.elevatorType || value.annexureA.liftCategory,
        capacity: q.elevatorSpecs?.capacity || value.annexureA.capacity,
        ratedSpeed: q.elevatorSpecs?.speed || value.annexureA.ratedSpeed,
        floors:
          q.elevatorSpecs?.numberOfFloors !== undefined
            ? String(q.elevatorSpecs.numberOfFloors)
            : value.annexureA.floors,
        stops:
          q.elevatorSpecs?.numberOfStops !== undefined
            ? String(q.elevatorSpecs.numberOfStops)
            : value.annexureA.stops,
        entrances:
          q.elevatorSpecs?.numberOfOpenings !== undefined
            ? String(q.elevatorSpecs.numberOfOpenings)
            : value.annexureA.entrances,
        machineRoom: q.elevatorSpecs?.machineRoomType || value.annexureA.machineRoom,
        driveSystem: q.elevatorSpecs?.driveSystem || value.annexureA.driveSystem,
        powerSupply: q.elevatorSpecs?.powerSupply || value.annexureA.powerSupply,
        doorOperation: q.elevatorSpecs?.doorType || value.annexureA.doorOperation,
        cabinFinish: q.elevatorSpecs?.cabinFinish || value.annexureA.cabinFinish,
      },
    };
    onChange(next);
  }

  function updateSection<K extends keyof WorksContractAgreementData>(
    key: K,
    patch: Partial<WorksContractAgreementData[K]>,
  ) {
    const current = value[key];
    onChange({
      ...value,
      [key]:
        typeof current === 'object' && current !== null && !Array.isArray(current)
          ? { ...current, ...patch }
          : patch,
    });
  }

  const inputCls =
    'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs';
  const labelCls = 'mb-1 block text-[11px] font-semibold text-slate-600';

  return (
    <div className="space-y-4 rounded-xl border border-lcw-blue/30 bg-slate-50/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p className="text-xs font-extrabold text-lcw-navy">
            ELEVATOR WORKS CONTRACT AGREEMENT (LCW/WCA/&#123;YEAR&#125;/&#123;SERIAL&#125;)
          </p>
          <p className="text-[11px] text-slate-500">
            Full 22-Clause Contract + Annexures A through J matching the official LCW PDF layout
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedQuotationId}
            onChange={(e) => applyQuotation(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-lcw-navy"
          >
            <option value="">Auto-fill from Quotation...</option>
            {quotations.map((q) => (
              <option key={q._id} value={q._id}>
                {q.quotationCode || q._id} — {q.title || 'Quotation'}
              </option>
            ))}
          </select>
          {onSyncFromHeader && (
            <button
              type="button"
              onClick={onSyncFromHeader}
              className="rounded-lg border border-lcw-blue bg-white px-3 py-1.5 text-xs font-bold text-lcw-blue hover:bg-lcw-blue/10"
            >
              Sync Customer &amp; Pricing
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['control', 'Document Control & Parties'],
            ['commercial', 'Clauses: Project, Price, Warranty & Signatories'],
            ['annex_ae', 'Annexures A–E (Specs, Drawings, Brands, Site)'],
            ['annex_fj', 'Annexures F–J (Variation, Warranty, Testing, Handover, AMC)'],
          ] as Array<[WcaTab, string]>
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setSubTab(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              subTab === k
                ? 'bg-lcw-navy text-white'
                : 'border border-slate-200 bg-white text-lcw-navy hover:border-lcw-blue'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {/* TAB 1: DOCUMENT CONTROL & PARTIES */}
      {subTab === 'control' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">Document Control</p>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className={labelCls}>Agreement Number</label>
                <input
                  value={value.documentControl.agreementNumber}
                  onChange={(e) =>
                    updateSection('documentControl', { agreementNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Quotation Number</label>
                <input
                  value={value.documentControl.quotationNumber}
                  onChange={(e) =>
                    updateSection('documentControl', { quotationNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Work Order Number</label>
                <input
                  value={value.documentControl.workOrderNumber}
                  onChange={(e) =>
                    updateSection('documentControl', { workOrderNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer ID</label>
                <input
                  value={value.documentControl.customerId}
                  onChange={(e) =>
                    updateSection('documentControl', { customerId: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Agreement Date</label>
                <input
                  value={value.documentControl.agreementDate}
                  onChange={(e) =>
                    updateSection('documentControl', { agreementDate: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Agreement Status</label>
                <input
                  value={value.documentControl.agreementStatus}
                  onChange={(e) =>
                    updateSection('documentControl', { agreementStatus: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Project Name</label>
                <input
                  value={value.documentControl.projectName}
                  onChange={(e) =>
                    updateSection('documentControl', { projectName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Project Address</label>
                <input
                  value={value.documentControl.projectAddress}
                  onChange={(e) =>
                    updateSection('documentControl', { projectAddress: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Sales Representative</label>
                <input
                  value={value.documentControl.salesRepresentative}
                  onChange={(e) =>
                    updateSection('documentControl', { salesRepresentative: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Clause 1: Parties to the Agreement
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className={labelCls}>Contractor Name</label>
                <input
                  value={value.parties.contractorName}
                  onChange={(e) =>
                    updateSection('parties', { contractorName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Contractor Registered Office</label>
                <input
                  value={value.parties.contractorOffice}
                  onChange={(e) =>
                    updateSection('parties', { contractorOffice: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Name</label>
                <input
                  value={value.parties.customerName}
                  onChange={(e) =>
                    updateSection('parties', { customerName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Company Name</label>
                <input
                  value={value.parties.customerCompanyName}
                  onChange={(e) =>
                    updateSection('parties', { customerCompanyName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer GSTIN</label>
                <input
                  value={value.parties.customerGstin}
                  onChange={(e) =>
                    updateSection('parties', { customerGstin: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Mobile</label>
                <input
                  value={value.parties.customerMobile}
                  onChange={(e) =>
                    updateSection('parties', { customerMobile: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Email</label>
                <input
                  value={value.parties.customerEmail}
                  onChange={(e) =>
                    updateSection('parties', { customerEmail: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Address</label>
                <input
                  value={value.parties.customerAddress}
                  onChange={(e) =>
                    updateSection('parties', { customerAddress: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROJECT, PRICE, SCHEDULE, WARRANTY & SIGNATORIES */}
      {subTab === 'commercial' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Clause 2: Project &amp; Elevator Category
            </p>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className={labelCls}>Elevator Category</label>
                <select
                  value={value.projectDetails.elevatorCategory}
                  onChange={(e) =>
                    updateSection('projectDetails', { elevatorCategory: e.target.value })
                  }
                  className={inputCls}
                >
                  <option value="[Selected Category]">[Selected Category]</option>
                  {LCW_SUPPORTED_ELEVATOR_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls}>Number of Elevators</label>
                <input
                  value={value.projectDetails.numberOfElevators}
                  onChange={(e) =>
                    updateSection('projectDetails', { numberOfElevators: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Building Type</label>
                <input
                  value={value.projectDetails.buildingType}
                  onChange={(e) =>
                    updateSection('projectDetails', { buildingType: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Project Type</label>
                <input
                  value={value.projectDetails.projectType}
                  onChange={(e) =>
                    updateSection('projectDetails', { projectType: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Number of Floors</label>
                <input
                  value={value.projectDetails.numberOfFloors}
                  onChange={(e) =>
                    updateSection('projectDetails', { numberOfFloors: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Number of Stops</label>
                <input
                  value={value.projectDetails.numberOfStops}
                  onChange={(e) =>
                    updateSection('projectDetails', { numberOfStops: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Number of Entrances</label>
                <input
                  value={value.projectDetails.numberOfEntrances}
                  onChange={(e) =>
                    updateSection('projectDetails', { numberOfEntrances: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Jurisdiction (Clause 20)</label>
                <input
                  value={value.jurisdictionLocation}
                  onChange={(e) =>
                    onChange({ ...value, jurisdictionLocation: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Clause 5 &amp; 7: Contract Price, Taxes &amp; Delivery Schedule
            </p>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className={labelCls}>Basic Contract Value (INR)</label>
                <input
                  type="number"
                  value={value.pricingSummary.basicContractValue}
                  onChange={(e) => {
                    const basic = Number(e.target.value) || 0;
                    const taxable = Math.max(0, basic - value.pricingSummary.discount);
                    const total = taxable + value.pricingSummary.gst + value.pricingSummary.additionalApprovedCharges;
                    updateSection('pricingSummary', {
                      basicContractValue: basic,
                      taxableAmount: taxable,
                      totalContractValue: total,
                      amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                    });
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Discount (INR)</label>
                <input
                  type="number"
                  value={value.pricingSummary.discount}
                  onChange={(e) => {
                    const disc = Number(e.target.value) || 0;
                    const taxable = Math.max(0, value.pricingSummary.basicContractValue - disc);
                    const total = taxable + value.pricingSummary.gst + value.pricingSummary.additionalApprovedCharges;
                    updateSection('pricingSummary', {
                      discount: disc,
                      taxableAmount: taxable,
                      totalContractValue: total,
                      amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                    });
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>GST (INR)</label>
                <input
                  type="number"
                  value={value.pricingSummary.gst}
                  onChange={(e) => {
                    const gst = Number(e.target.value) || 0;
                    const total = value.pricingSummary.taxableAmount + gst + value.pricingSummary.additionalApprovedCharges;
                    updateSection('pricingSummary', {
                      gst,
                      totalContractValue: total,
                      amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                    });
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Total Contract Value (INR)</label>
                <input
                  type="number"
                  value={value.pricingSummary.totalContractValue}
                  onChange={(e) => {
                    const total = Number(e.target.value) || 0;
                    updateSection('pricingSummary', {
                      totalContractValue: total,
                      amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                    });
                  }}
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelCls}>Amount in Words</label>
                <input
                  value={value.pricingSummary.amountInWords}
                  onChange={(e) =>
                    updateSection('pricingSummary', { amountInWords: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Material Delivery (Weeks)</label>
                <input
                  value={value.deliverySchedule.expectedMaterialDeliveryWeeks}
                  onChange={(e) =>
                    updateSection('deliverySchedule', {
                      expectedMaterialDeliveryWeeks: e.target.value,
                    })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Installation Duration (Days)</label>
                <input
                  value={value.deliverySchedule.expectedInstallationDurationDays}
                  onChange={(e) =>
                    updateSection('deliverySchedule', {
                      expectedInstallationDurationDays: e.target.value,
                    })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Clause 13 &amp; 22: Warranty Schedule &amp; Signatories / Witnesses
            </p>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className={labelCls}>Warranty Duration</label>
                <input
                  value={value.warrantySchedule.warrantyDuration}
                  onChange={(e) =>
                    updateSection('warrantySchedule', { warrantyDuration: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Machine Warranty</label>
                <input
                  value={value.warrantySchedule.machineWarranty}
                  onChange={(e) =>
                    updateSection('warrantySchedule', { machineWarranty: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Controller Warranty</label>
                <input
                  value={value.warrantySchedule.controllerWarranty}
                  onChange={(e) =>
                    updateSection('warrantySchedule', { controllerWarranty: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Warranty Contact</label>
                <input
                  value={value.warrantySchedule.warrantyServiceContact}
                  onChange={(e) =>
                    updateSection('warrantySchedule', { warrantyServiceContact: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Customer Representative</label>
                <input
                  value={value.customerAcceptance.representativeName}
                  onChange={(e) =>
                    updateSection('customerAcceptance', { representativeName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>LCW Representative</label>
                <input
                  value={value.lcwAcceptance.representativeName}
                  onChange={(e) =>
                    updateSection('lcwAcceptance', { representativeName: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Witness 1 Name</label>
                <input
                  value={value.witness1.name}
                  onChange={(e) => updateSection('witness1', { name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Witness 2 Name</label>
                <input
                  value={value.witness2.name}
                  onChange={(e) => updateSection('witness2', { name: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ANNEXURES A - E */}
      {subTab === 'annex_ae' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Annexure A — Technical Specification Sheet
            </p>
            <div className="grid gap-3 md:grid-cols-4">
              {(
                [
                  ['liftCategory', 'Lift Category'],
                  ['capacity', 'Capacity (Persons / KG)'],
                  ['ratedSpeed', 'Rated Speed (m/s)'],
                  ['floors', 'Floors'],
                  ['stops', 'Stops'],
                  ['entrances', 'Entrances'],
                  ['travelHeightMm', 'Travel Height (mm)'],
                  ['shaftWidthMm', 'Shaft Width (mm)'],
                  ['shaftDepthMm', 'Shaft Depth (mm)'],
                  ['pitDepthMm', 'Pit Depth (mm)'],
                  ['headroomMm', 'Headroom (mm)'],
                  ['cabinWidthMm', 'Cabin Width (mm)'],
                  ['cabinDepthMm', 'Cabin Depth (mm)'],
                  ['cabinHeightMm', 'Cabin Height (mm)'],
                  ['machineRoom', 'Machine Room (Yes/No)'],
                  ['driveSystem', 'Drive System'],
                  ['powerSupply', 'Power Supply'],
                  ['doorOperation', 'Door Operation'],
                  ['doorDimensions', 'Door Dimensions'],
                  ['cabinFinish', 'Cabin Finish'],
                ] as Array<[keyof WorksContractAgreementData['annexureA'], string]>
              ).map(([fieldKey, lbl]) => (
                <div key={fieldKey}>
                  <label className={labelCls}>{lbl}</label>
                  <input
                    value={value.annexureA[fieldKey]}
                    onChange={(e) =>
                      updateSection('annexureA', { [fieldKey]: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Annexure B — Approved Layout Drawings &amp; Annexure C — Material &amp; Brand Declaration
            </p>
            <div className="mb-3 grid gap-3 md:grid-cols-3">
              <div>
                <label className={labelCls}>Drawing Number</label>
                <input
                  value={value.annexureB.drawingNumber}
                  onChange={(e) =>
                    updateSection('annexureB', { drawingNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Drawing Revision</label>
                <input
                  value={value.annexureB.drawingRevision}
                  onChange={(e) =>
                    updateSection('annexureB', { drawingRevision: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Drawing Date</label>
                <input
                  value={value.annexureB.drawingDate}
                  onChange={(e) =>
                    updateSection('annexureB', { drawingDate: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              {value.annexureC.map((row, idx) => (
                <div key={row.sl} className="grid gap-2 md:grid-cols-4">
                  <input
                    value={row.equipment}
                    readOnly
                    className="rounded border border-slate-200 bg-slate-100 px-2 py-1 text-xs font-semibold text-lcw-navy"
                  />
                  <input
                    value={row.brand}
                    onChange={(e) => {
                      const next = value.annexureC.map((r, i) =>
                        i === idx ? { ...r, brand: e.target.value } : r,
                      );
                      onChange({ ...value, annexureC: next });
                    }}
                    placeholder="Brand"
                    className={inputCls}
                  />
                  <input
                    value={row.model}
                    onChange={(e) => {
                      const next = value.annexureC.map((r, i) =>
                        i === idx ? { ...r, model: e.target.value } : r,
                      );
                      onChange({ ...value, annexureC: next });
                    }}
                    placeholder="Model"
                    className={inputCls}
                  />
                  <input
                    value={row.specification}
                    onChange={(e) => {
                      const next = value.annexureC.map((r, i) =>
                        i === idx ? { ...r, specification: e.target.value } : r,
                      );
                      onChange({ ...value, annexureC: next });
                    }}
                    placeholder="Specification"
                    className={inputCls}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Annexure D — Payment Schedule &amp; Annexure E — Site Readiness Checklist
            </p>
            <div className="mb-3 grid gap-2 md:grid-cols-2">
              <div>
                <label className={labelCls}>Receipt Number (Annexure D)</label>
                <input
                  value={value.annexureD.receiptNumber}
                  onChange={(e) =>
                    updateSection('annexureD', { receiptNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Outstanding Balance (Annexure D)</label>
                <input
                  value={value.annexureD.outstandingBalance}
                  onChange={(e) =>
                    updateSection('annexureD', { outstandingBalance: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {value.annexureE.items.map((it, idx) => (
                <div key={it.requirement} className="flex items-center gap-2">
                  <span className="w-44 text-xs font-medium text-slate-700">
                    {it.requirement}
                  </span>
                  <select
                    value={it.status}
                    onChange={(e) => {
                      const next = value.annexureE.items.map((row, i) =>
                        i === idx ? { ...row, status: e.target.value } : row,
                      );
                      updateSection('annexureE', { items: next });
                    }}
                    className="flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                  >
                    <option value="Pending / Complete">Pending / Complete</option>
                    <option value="Pending">Pending</option>
                    <option value="Complete">Complete</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ANNEXURES F - J */}
      {subTab === 'annex_fj' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Annexure F (Variation Order) &amp; Annexure G (Warranty Certificate)
            </p>
            <div className="grid gap-3 md:grid-cols-4">
              <div>
                <label className={labelCls}>Variation Order No.</label>
                <input
                  value={value.annexureF.variationOrderNumber}
                  onChange={(e) =>
                    updateSection('annexureF', { variationOrderNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Schedule Impact</label>
                <input
                  value={value.annexureF.scheduleImpact}
                  onChange={(e) =>
                    updateSection('annexureF', { scheduleImpact: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Warranty Cert No.</label>
                <input
                  value={value.annexureG.warrantyCertificateNumber}
                  onChange={(e) =>
                    updateSection('annexureG', { warrantyCertificateNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Equipment Serial No.</label>
                <input
                  value={value.annexureG.equipmentSerialNumber}
                  onChange={(e) =>
                    updateSection('annexureG', { equipmentSerialNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-bold text-lcw-navy">
              Annexure H (Commissioning), I (Handover) &amp; J (AMC)
            </p>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className={labelCls}>Final Commissioning Status (Ann. H)</label>
                <input
                  value={value.annexureH.finalCommissioningStatus}
                  onChange={(e) =>
                    updateSection('annexureH', { finalCommissioningStatus: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Handover Installation Status (Ann. I)</label>
                <input
                  value={value.annexureI.installationStatus}
                  onChange={(e) =>
                    updateSection('annexureI', { installationStatus: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>AMC Number (Ann. J)</label>
                <input
                  value={value.annexureJ.amcNumber}
                  onChange={(e) =>
                    updateSection('annexureJ', { amcNumber: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>AMC Type (Ann. J)</label>
                <input
                  value={value.annexureJ.amcType}
                  onChange={(e) =>
                    updateSection('annexureJ', { amcType: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>AMC Amount (Ann. J)</label>
                <input
                  value={value.annexureJ.amcAmount}
                  onChange={(e) =>
                    updateSection('annexureJ', { amcAmount: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className={labelCls}>Service Frequency (Ann. J)</label>
                <input
                  value={value.annexureJ.serviceFrequency}
                  onChange={(e) =>
                    updateSection('annexureJ', { serviceFrequency: e.target.value })
                  }
                  className={inputCls}
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
