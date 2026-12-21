'use client';

import React, { useState } from 'react';
import {
  amountInWordsInr,
  type CctvWorksContractData,
  type ElectricalWorksContractData,
} from '@lcw/shared';

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs';
const labelCls = 'mb-1 block text-[11px] font-semibold text-slate-600';

export function CctvWorksContractFields({
  value,
  onChange,
  onSyncFromHeader,
}: {
  value: CctvWorksContractData;
  onChange: (next: CctvWorksContractData) => void;
  onSyncFromHeader?: () => void;
}) {
  const [subTab, setSubTab] = useState<'parties' | 'specs' | 'commercial'>('parties');

  function update<K extends keyof CctvWorksContractData>(
    key: K,
    patch: Partial<CctvWorksContractData[K]>,
  ) {
    const cur = value[key];
    onChange({
      ...value,
      [key]:
        typeof cur === 'object' && cur !== null && !Array.isArray(cur)
          ? { ...cur, ...patch }
          : patch,
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-lcw-blue/30 bg-slate-50/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p className="text-xs font-extrabold text-lcw-navy">
            CCTV &amp; SECURITY SYSTEMS WORKS CONTRACT AGREEMENT (LCW/CCTV/WCA/&#123;YEAR&#125;/&#123;NUMBER&#125;)
          </p>
          <p className="text-[11px] text-slate-500">
            Clauses 1–18 (including Data Privacy &amp; Recording) + CCTV Annexures A–J
          </p>
        </div>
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

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['parties', 'Customer & Project Details'],
            ['specs', '15 Technical Specifications'],
            ['commercial', 'Contract Value, Warranty & Signatories'],
          ] as const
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

      {subTab === 'parties' && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-3">
          <div>
            <label className={labelCls}>Agreement Code</label>
            <input
              value={value.agreementCode}
              onChange={(e) => onChange({ ...value, agreementCode: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Customer Name</label>
            <input
              value={value.customerDetails.customerName}
              onChange={(e) => update('customerDetails', { customerName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Company / Organization</label>
            <input
              value={value.customerDetails.companyOrganization}
              onChange={(e) => update('customerDetails', { companyOrganization: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Mobile</label>
            <input
              value={value.customerDetails.mobile}
              onChange={(e) => update('customerDetails', { mobile: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Email</label>
            <input
              value={value.customerDetails.email}
              onChange={(e) => update('customerDetails', { email: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>GSTIN</label>
            <input
              value={value.customerDetails.gstin}
              onChange={(e) => update('customerDetails', { gstin: e.target.value })}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label className={labelCls}>Project Address</label>
            <input
              value={value.customerDetails.projectAddress}
              onChange={(e) => update('customerDetails', { projectAddress: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Project Name</label>
            <input
              value={value.projectDetails.projectName}
              onChange={(e) => update('projectDetails', { projectName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Project Type</label>
            <input
              value={value.projectDetails.projectType}
              onChange={(e) => update('projectDetails', { projectType: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>System Type</label>
            <input
              value={value.projectDetails.systemType}
              onChange={(e) => update('projectDetails', { systemType: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Total Camera Quantity</label>
            <input
              value={value.projectDetails.totalCameraQuantity}
              onChange={(e) => update('projectDetails', { totalCameraQuantity: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      )}

      {subTab === 'specs' && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-3">
          {(
            [
              ['cameraTechnology', 'Camera Technology'],
              ['cameraQuantity', 'Camera Quantity'],
              ['cameraResolution', 'Camera Resolution (MP)'],
              ['cameraType', 'Camera Type (Dome / Bullet / PTZ)'],
              ['cameraBrand', 'Camera Brand'],
              ['cameraModel', 'Camera Model'],
              ['dvrNvr', 'DVR / NVR'],
              ['recordingChannels', 'Recording Channels'],
              ['hardDisk', 'Hard Disk'],
              ['poeSwitch', 'PoE Switch'],
              ['networkCable', 'Network Cable'],
              ['powerSupply', 'Power Supply'],
              ['installationLocation', 'Installation Location'],
              ['remoteViewing', 'Remote Viewing'],
              ['retentionRequirement', 'Retention Requirement'],
            ] as Array<[keyof CctvWorksContractData['technicalSpecs'], string]>
          ).map(([k, lbl]) => (
            <div key={k}>
              <label className={labelCls}>{lbl}</label>
              <input
                value={value.technicalSpecs[k]}
                onChange={(e) => update('technicalSpecs', { [k]: e.target.value })}
                className={inputCls}
              />
            </div>
          ))}
        </div>
      )}

      {subTab === 'commercial' && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className={labelCls}>Basic Amount (INR)</label>
              <input
                type="number"
                value={value.contractValue.basicAmount}
                onChange={(e) => {
                  const basic = Number(e.target.value) || 0;
                  const total = Math.max(0, basic - value.contractValue.discount) + value.contractValue.gst + value.contractValue.additionalCharges;
                  update('contractValue', {
                    basicAmount: basic,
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
                value={value.contractValue.gst}
                onChange={(e) => {
                  const gst = Number(e.target.value) || 0;
                  const total = Math.max(0, value.contractValue.basicAmount - value.contractValue.discount) + gst + value.contractValue.additionalCharges;
                  update('contractValue', {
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
                value={value.contractValue.totalContractValue}
                onChange={(e) => {
                  const total = Number(e.target.value) || 0;
                  update('contractValue', {
                    totalContractValue: total,
                    amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                  });
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Jurisdiction</label>
              <input
                value={value.jurisdictionLocation}
                onChange={(e) => onChange({ ...value, jurisdictionLocation: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ['cctvCamera', 'CCTV Camera Warranty'],
                ['dvrNvr', 'DVR / NVR Warranty'],
                ['hardDisk', 'Hard Disk Warranty'],
                ['poeSwitch', 'PoE Switch Warranty'],
                ['powerSupply', 'Power Supply Warranty'],
                ['installationWorkmanship', 'Workmanship Warranty'],
              ] as Array<[keyof CctvWorksContractData['warrantyPeriods'], string]>
            ).map(([k, lbl]) => (
              <div key={k}>
                <label className={labelCls}>{lbl}</label>
                <input
                  value={value.warrantyPeriods[k]}
                  onChange={(e) => update('warrantyPeriods', { [k]: e.target.value })}
                  className={inputCls}
                />
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className={labelCls}>Customer Signatory Name</label>
              <input
                value={value.customerSignatory.name}
                onChange={(e) => update('customerSignatory', { name: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>LCW Authorized Representative</label>
              <input
                value={value.lcwSignatory.representative}
                onChange={(e) => update('lcwSignatory', { representative: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ElectricalWorksContractFields({
  value,
  onChange,
  onSyncFromHeader,
}: {
  value: ElectricalWorksContractData;
  onChange: (next: ElectricalWorksContractData) => void;
  onSyncFromHeader?: () => void;
}) {
  const [subTab, setSubTab] = useState<'parties' | 'specs' | 'commercial'>('parties');

  function update<K extends keyof ElectricalWorksContractData>(
    key: K,
    patch: Partial<ElectricalWorksContractData[K]>,
  ) {
    const cur = value[key];
    onChange({
      ...value,
      [key]:
        typeof cur === 'object' && cur !== null && !Array.isArray(cur)
          ? { ...cur, ...patch }
          : patch,
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-lcw-blue/30 bg-slate-50/80 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div>
          <p className="text-xs font-extrabold text-lcw-navy">
            ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT (LCW/ELEC/WCA/&#123;YEAR&#125;/&#123;NUMBER&#125;)
          </p>
          <p className="text-[11px] text-slate-500">
            Clauses 1–20 (including Safety &amp; Regulatory Compliance) + Electrical Annexures A–J
          </p>
        </div>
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

      <div className="flex flex-wrap gap-2">
        {(
          [
            ['parties', 'Customer & Project Details'],
            ['specs', '16 Technical Specifications'],
            ['commercial', 'Contract Value, Warranty & Signatories'],
          ] as const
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

      {subTab === 'parties' && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-3">
          <div>
            <label className={labelCls}>Agreement Code</label>
            <input
              value={value.agreementCode}
              onChange={(e) => onChange({ ...value, agreementCode: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Customer Name</label>
            <input
              value={value.customerDetails.customerName}
              onChange={(e) => update('customerDetails', { customerName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Company / Organization</label>
            <input
              value={value.customerDetails.companyOrganization}
              onChange={(e) => update('customerDetails', { companyOrganization: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Mobile</label>
            <input
              value={value.customerDetails.mobile}
              onChange={(e) => update('customerDetails', { mobile: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Email</label>
            <input
              value={value.customerDetails.email}
              onChange={(e) => update('customerDetails', { email: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>GSTIN</label>
            <input
              value={value.customerDetails.gstin}
              onChange={(e) => update('customerDetails', { gstin: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Project Name</label>
            <input
              value={value.projectDetails.projectName}
              onChange={(e) => update('projectDetails', { projectName: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Work Category</label>
            <input
              value={value.projectDetails.workCategory}
              onChange={(e) => update('projectDetails', { workCategory: e.target.value })}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Connected Load</label>
            <input
              value={value.projectDetails.connectedLoad}
              onChange={(e) => update('projectDetails', { connectedLoad: e.target.value })}
              className={inputCls}
            />
          </div>
        </div>
      )}

      {subTab === 'specs' && (
        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 md:grid-cols-4">
          {(
            [
              ['supplyType', 'Supply Type'],
              ['supplyVoltage', 'Supply Voltage'],
              ['connectedLoad', 'Connected Load'],
              ['wiringType', 'Wiring Type'],
              ['cableMaterial', 'Cable Material'],
              ['cableSize', 'Cable Size (mm2)'],
              ['conduitType', 'Conduit Type'],
              ['distributionPanel', 'Distribution Panel'],
              ['mcb', 'MCB'],
              ['mccb', 'MCCB'],
              ['rccbRcbo', 'RCCB / RCBO'],
              ['earthingSystem', 'Earthing System'],
              ['lighting', 'Lighting'],
              ['switchesAndSockets', 'Switches and Sockets'],
              ['generatorConnection', 'Generator Connection'],
              ['upsInverter', 'UPS / Inverter'],
            ] as Array<[keyof ElectricalWorksContractData['technicalSpecs'], string]>
          ).map(([k, lbl]) => (
            <div key={k}>
              <label className={labelCls}>{lbl}</label>
              <input
                value={value.technicalSpecs[k]}
                onChange={(e) => update('technicalSpecs', { [k]: e.target.value })}
                className={inputCls}
              />
            </div>
          ))}
        </div>
      )}

      {subTab === 'commercial' && (
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className={labelCls}>Basic Amount (INR)</label>
              <input
                type="number"
                value={value.contractValue.basicAmount}
                onChange={(e) => {
                  const basic = Number(e.target.value) || 0;
                  const total = Math.max(0, basic - value.contractValue.discount) + value.contractValue.gst + value.contractValue.additionalApprovedCharges;
                  update('contractValue', {
                    basicAmount: basic,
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
                value={value.contractValue.gst}
                onChange={(e) => {
                  const gst = Number(e.target.value) || 0;
                  const total = Math.max(0, value.contractValue.basicAmount - value.contractValue.discount) + gst + value.contractValue.additionalApprovedCharges;
                  update('contractValue', {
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
                value={value.contractValue.totalContractValue}
                onChange={(e) => {
                  const total = Number(e.target.value) || 0;
                  update('contractValue', {
                    totalContractValue: total,
                    amountInWords: total > 0 ? amountInWordsInr(total) : '[Amount in Words]',
                  });
                }}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Jurisdiction</label>
              <input
                value={value.jurisdictionLocation}
                onChange={(e) => onChange({ ...value, jurisdictionLocation: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {(
              [
                ['installationWorkmanship', 'Workmanship Warranty'],
                ['wiringMaterials', 'Wiring Materials Warranty'],
                ['electricalPanels', 'Electrical Panels Warranty'],
                ['mcbMccbRccb', 'MCB / MCCB / RCCB Warranty'],
                ['lightingEquipment', 'Lighting Equipment Warranty'],
                ['otherEquipment', 'Other Equipment Warranty'],
              ] as Array<[keyof ElectricalWorksContractData['warrantyPeriods'], string]>
            ).map(([k, lbl]) => (
              <div key={k}>
                <label className={labelCls}>{lbl}</label>
                <input
                  value={value.warrantyPeriods[k]}
                  onChange={(e) => update('warrantyPeriods', { [k]: e.target.value })}
                  className={inputCls}
                />
              </div>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label className={labelCls}>Customer Authorized Person</label>
              <input
                value={value.customerSignatory.authorizedPerson}
                onChange={(e) => update('customerSignatory', { authorizedPerson: e.target.value })}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>LCW Authorized Representative</label>
              <input
                value={value.lcwSignatory.authorizedRepresentative}
                onChange={(e) => update('lcwSignatory', { authorizedRepresentative: e.target.value })}
                className={inputCls}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
