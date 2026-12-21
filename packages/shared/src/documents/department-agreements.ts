import { LCW_BRAND } from '../constants/brand';
import { amountInWordsInr } from '../validation';

// ============================================================================
// CCTV & SECURITY SYSTEMS WORKS CONTRACT AGREEMENT (LCW/CCTV/WCA/{YEAR}/{NO})
// ============================================================================

export const LCW_CCTV_SCOPE_ITEMS = [
  'Supply of CCTV cameras.',
  'Supply of DVR / NVR recording equipment.',
  'Supply of surveillance hard disks.',
  'Supply of networking equipment.',
  'Camera mounting and installation.',
  'Cable laying and termination.',
  'Power supply arrangements within the approved scope.',
  'DVR / NVR configuration.',
  'Camera IP configuration.',
  'Recording and playback configuration.',
  'Mobile application viewing setup.',
  'User access configuration.',
  'System testing and demonstration.',
  'Customer handover.',
] as const;

export const LCW_CCTV_DELIVERY_ITEMS = [
  'Materials shall be delivered according to the agreed schedule.',
  'Installation shall begin after site readiness confirmation.',
  'Camera locations shall be finalized with the customer.',
  'Cable routing shall follow the approved installation plan.',
  'Equipment shall be configured according to the agreed requirements.',
  'Any delay caused by site conditions, material availability or customer-side requirements shall be communicated.',
] as const;

export const LCW_CCTV_CUSTOMER_RESP = [
  'Provide access to the installation premises.',
  'Provide suitable installation locations.',
  'Arrange necessary electrical supply.',
  'Provide internet and network access where required.',
  'Provide permissions for drilling and cable routing.',
  'Provide secure space for recording equipment.',
  'Approve camera positions.',
  'Provide required network credentials and authorized access.',
  'Ensure suitable environmental protection for outdoor equipment.',
] as const;

export const LCW_CCTV_LCW_RESP = [
  'Supply approved equipment.',
  'Carry out installation within the agreed scope.',
  'Configure recording equipment.',
  'Test live viewing and playback.',
  'Demonstrate the system.',
  'Provide applicable warranty documents.',
  'Provide basic operational instructions.',
] as const;

export const LCW_CCTV_PRIVACY_ITEMS = [
  'The customer shall be responsible for lawful camera placement and surveillance use.',
  'Cameras shall not be installed in locations where recording would unlawfully violate privacy.',
  'Recording retention shall depend on storage capacity, camera resolution, recording mode and configuration.',
  'Customer shall control authorized access to recordings.',
  'LCW shall not be responsible for customer misuse or unlawful disclosure of recorded footage.',
  'Remote viewing shall be configured using authorized accounts and appropriate access protection.',
  'Cloud recording or subscription services shall be included only when expressly specified.',
] as const;

export const LCW_CCTV_EXCLUSIONS = [
  'Civil and major structural work.',
  'Internet subscription charges.',
  'Monthly cloud storage charges.',
  'Electrical infrastructure upgrades.',
  'Additional cable beyond the approved quantity.',
  'Network upgrades.',
  'Additional cameras.',
  'Existing equipment repair.',
  'Additional monitoring stations.',
  'Government permissions and charges.',
] as const;

export const LCW_CCTV_TESTING_ITEMS = [
  'Camera live feed.',
  'Recording functionality.',
  'Playback.',
  'Storage operation.',
  'Camera positioning.',
  'Remote viewing, if included.',
  'Network connectivity.',
  'User access.',
] as const;

export const LCW_CCTV_ANNEXURES_LIST = [
  { annexure: 'Annexure A', title: 'Camera Location and Layout Plan' },
  { annexure: 'Annexure B', title: 'Camera and Equipment Specification Sheet' },
  { annexure: 'Annexure C', title: 'Material and Brand Declaration' },
  { annexure: 'Annexure D', title: 'Payment Schedule' },
  { annexure: 'Annexure E', title: 'Site Readiness Checklist' },
  { annexure: 'Annexure F', title: 'Additional Work / Variation Order' },
  { annexure: 'Annexure G', title: 'Project-Specific Warranty Certificate' },
  { annexure: 'Annexure H', title: 'Installation and Testing Report' },
  { annexure: 'Annexure I', title: 'Customer Handover Certificate' },
  { annexure: 'Annexure J', title: 'AMC and Maintenance Schedule' },
] as const;

export interface CctvWorksContractData {
  agreementCode: string;
  customerDetails: {
    customerName: string;
    companyOrganization: string;
    projectAddress: string;
    mobile: string;
    email: string;
    gstin: string;
  };
  projectDetails: {
    projectName: string;
    projectType: string;
    systemType: string;
    totalCameraQuantity: string;
    projectLocation: string;
  };
  scopeOfWork: string[];
  technicalSpecs: {
    cameraTechnology: string;
    cameraQuantity: string;
    cameraResolution: string;
    cameraType: string;
    cameraBrand: string;
    cameraModel: string;
    dvrNvr: string;
    recordingChannels: string;
    hardDisk: string;
    poeSwitch: string;
    networkCable: string;
    powerSupply: string;
    installationLocation: string;
    remoteViewing: string;
    retentionRequirement: string;
  };
  contractValue: {
    basicAmount: number;
    discount: number;
    gst: number;
    additionalCharges: number;
    totalContractValue: number;
    amountInWords: string;
  };
  paymentTerms: {
    advancePercent: string;
    dispatchPercent: string;
    handoverPercent: string;
  };
  warrantyPeriods: {
    cctvCamera: string;
    dvrNvr: string;
    hardDisk: string;
    poeSwitch: string;
    powerSupply: string;
    installationWorkmanship: string;
  };
  jurisdictionLocation: string;
  customerSignatory: {
    name: string;
    signature: string;
    seal: string;
    date: string;
  };
  lcwSignatory: {
    representative: string;
    signature: string;
    seal: string;
    date: string;
  };
  annexures: Array<{ annexure: string; title: string }>;
}

export function formatCctvWorksContractNumber(
  sequenceNumber: number,
  issueDate: Date = new Date(),
  padLength = 4,
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError('Sequence number must be a positive integer');
  }
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).format(issueDate);
  return `LCW/CCTV/WCA/${year}/${String(sequenceNumber).padStart(padLength, '0')}`;
}

export function createDefaultCctvWorksContractData(
  overrides?: Partial<CctvWorksContractData>,
): CctvWorksContractData {
  const base: CctvWorksContractData = {
    agreementCode: 'LCW/CCTV/WCA/2026/0001',
    customerDetails: {
      customerName: '[Name]',
      companyOrganization: '[Name]',
      projectAddress: '[Address]',
      mobile: '[Number]',
      email: '[Email]',
      gstin: '[If Applicable]',
    },
    projectDetails: {
      projectName: '[Name]',
      projectType: '[Residential / Commercial / Industrial / Institutional]',
      systemType: '[IP CCTV / HD Analog / Wi-Fi / Hybrid]',
      totalCameraQuantity: '[Number]',
      projectLocation: '[Address]',
    },
    scopeOfWork: [...LCW_CCTV_SCOPE_ITEMS],
    technicalSpecs: {
      cameraTechnology: '[IP / Analog / Wi-Fi]',
      cameraQuantity: '[Number]',
      cameraResolution: '[MP]',
      cameraType: '[Dome / Bullet / PTZ]',
      cameraBrand: '[Brand]',
      cameraModel: '[Model]',
      dvrNvr: '[Brand / Model]',
      recordingChannels: '[Channels]',
      hardDisk: '[Capacity / Brand]',
      poeSwitch: '[Specification]',
      networkCable: '[Cat6 / Other]',
      powerSupply: '[Specification]',
      installationLocation: '[Indoor / Outdoor]',
      remoteViewing: '[Yes / No]',
      retentionRequirement: '[Days / Estimated]',
    },
    contractValue: {
      basicAmount: 0,
      discount: 0,
      gst: 0,
      additionalCharges: 0,
      totalContractValue: 0,
      amountInWords: '[Amount in Words]',
    },
    paymentTerms: {
      advancePercent: '40%',
      dispatchPercent: '50%',
      handoverPercent: '10%',
    },
    warrantyPeriods: {
      cctvCamera: '[Period]',
      dvrNvr: '[Period]',
      hardDisk: '[Period]',
      poeSwitch: '[Period]',
      powerSupply: '[Period]',
      installationWorkmanship: '[Period]',
    },
    jurisdictionLocation: '[District / City, Telangana]',
    customerSignatory: { name: '', signature: '', seal: '', date: '' },
    lcwSignatory: { representative: '', signature: '', seal: '', date: '' },
    annexures: LCW_CCTV_ANNEXURES_LIST.map((a) => ({ ...a })),
  };
  return overrides ? mergeCctvWorksContractData(base, overrides) : base;
}

export function mergeCctvWorksContractData(
  base: CctvWorksContractData,
  patch: Partial<CctvWorksContractData> | Record<string, unknown>,
): CctvWorksContractData {
  const p = patch as Partial<CctvWorksContractData>;
  const merged: CctvWorksContractData = {
    ...base,
    agreementCode: p.agreementCode || base.agreementCode,
    customerDetails: { ...base.customerDetails, ...(p.customerDetails || {}) },
    projectDetails: { ...base.projectDetails, ...(p.projectDetails || {}) },
    scopeOfWork:
      Array.isArray(p.scopeOfWork) && p.scopeOfWork.length > 0
        ? p.scopeOfWork
        : base.scopeOfWork,
    technicalSpecs: { ...base.technicalSpecs, ...(p.technicalSpecs || {}) },
    contractValue: { ...base.contractValue, ...(p.contractValue || {}) },
    paymentTerms: { ...base.paymentTerms, ...(p.paymentTerms || {}) },
    warrantyPeriods: { ...base.warrantyPeriods, ...(p.warrantyPeriods || {}) },
    jurisdictionLocation: p.jurisdictionLocation || base.jurisdictionLocation,
    customerSignatory: { ...base.customerSignatory, ...(p.customerSignatory || {}) },
    lcwSignatory: { ...base.lcwSignatory, ...(p.lcwSignatory || {}) },
    annexures:
      Array.isArray(p.annexures) && p.annexures.length > 0
        ? p.annexures
        : base.annexures,
  };
  if (
    merged.contractValue.totalContractValue > 0 &&
    (!merged.contractValue.amountInWords ||
      merged.contractValue.amountInWords === '[Amount in Words]')
  ) {
    merged.contractValue.amountInWords = amountInWordsInr(
      merged.contractValue.totalContractValue,
    );
  }
  return merged;
}

// ============================================================================
// ELECTRICAL SERVICES WORKS CONTRACT AGREEMENT (LCW/ELEC/WCA/{YEAR}/{NUMBER})
// ============================================================================

export const LCW_ELEC_SCOPE_ITEMS = [
  'Electrical wiring and cabling.',
  'Conduit and cable tray installation.',
  'Distribution board installation.',
  'Main and sub distribution panel installation.',
  'Switch and socket installation.',
  'Lighting and fixture installation.',
  'MCB / MCCB / RCCB installation.',
  'Earthing and grounding.',
  'Electrical cable termination.',
  'Load distribution arrangements.',
  'Generator / changeover connection, if included.',
  'UPS / inverter connection, if included.',
  'Electrical testing and inspection.',
  'Commissioning and handover.',
] as const;

export const LCW_ELEC_MATERIALS_LIST = [
  'Electrical wires and cables.',
  'Conduits and accessories.',
  'Distribution boards.',
  'Electrical panels.',
  'MCBs and MCCBs.',
  'RCCBs and RCBOs.',
  'Switches and sockets.',
  'Lighting fixtures.',
  'Earthing materials.',
  'Cable trays.',
  'Termination accessories.',
] as const;

export const LCW_ELEC_CUSTOMER_RESP = [
  'Provide site access.',
  'Provide approved electrical drawings where applicable.',
  'Arrange necessary civil openings and finishing.',
  'Provide access to the electrical supply point.',
  'Obtain required building and utility permissions.',
  'Coordinate with other contractors.',
  'Provide a safe working environment.',
  'Approve material selections.',
  'Arrange timely project payments.',
] as const;

export const LCW_ELEC_LCW_RESP = [
  'Execute the approved electrical scope.',
  'Use materials according to approved specifications.',
  'Employ suitably qualified electrical personnel.',
  'Follow applicable safety requirements.',
  'Carry out required electrical testing.',
  'Rectify eligible installation defects.',
  'Provide applicable handover documentation.',
  'Communicate project progress and delays.',
] as const;

export const LCW_ELEC_SAFETY_COMPLIANCE = [
  'Electrical work shall be performed by appropriately qualified and authorized personnel.',
  'Applicable Indian electrical safety regulations and standards shall be followed.',
  'Appropriate electrical protection and earthing shall be provided within the agreed scope.',
  'Circuits and distribution equipment shall be installed according to the approved design and ratings.',
  'Electrical testing shall be conducted before energization as applicable.',
  'Work requiring statutory inspection or approval shall not be treated as approved merely because installation is complete.',
  'Energization shall be carried out only after the necessary safety checks and permissions.',
] as const;

export const LCW_ELEC_EXCLUSIONS = [
  'Transformer supply and installation.',
  'Utility connection charges.',
  'Major civil and RCC work.',
  'Building-wide electrical infrastructure.',
  'Generator supply.',
  'Solar power systems.',
  'Lift electrical equipment outside the agreed electrical scope.',
  'Fire alarm and firefighting systems.',
  'Major structural modifications.',
  'Additional work outside the approved drawings.',
] as const;

export const LCW_ELEC_TESTING_ITEMS = [
  'Visual inspection.',
  'Continuity testing.',
  'Insulation resistance testing.',
  'Polarity checks.',
  'Earthing continuity.',
  'Earth electrode resistance testing where applicable.',
  'Protective device verification.',
  'Functional testing.',
  'Phase sequence checks where applicable.',
  'Load-related checks as applicable.',
] as const;

export const LCW_ELEC_ANNEXURES_LIST = [
  { annexure: 'Annexure A', title: 'Electrical Layout and Circuit Schedule' },
  { annexure: 'Annexure B', title: 'Technical Specification Sheet' },
  { annexure: 'Annexure C', title: 'Material and Brand Declaration' },
  { annexure: 'Annexure D', title: 'Payment Schedule' },
  { annexure: 'Annexure E', title: 'Site Readiness Checklist' },
  { annexure: 'Annexure F', title: 'Additional Work / Variation Order' },
  { annexure: 'Annexure G', title: 'Project-Specific Warranty Certificate' },
  { annexure: 'Annexure H', title: 'Electrical Testing and Inspection Report' },
  { annexure: 'Annexure I', title: 'Completion and Handover Certificate' },
  { annexure: 'Annexure J', title: 'AMC and Maintenance Agreement' },
] as const;

export interface ElectricalWorksContractData {
  agreementCode: string;
  customerDetails: {
    customerName: string;
    companyOrganization: string;
    projectAddress: string;
    mobile: string;
    email: string;
    gstin: string;
  };
  projectDetails: {
    projectName: string;
    projectType: string;
    workCategory: string;
    supplyType: string;
    connectedLoad: string;
    projectLocation: string;
  };
  scopeOfWork: string[];
  technicalSpecs: {
    supplyType: string;
    supplyVoltage: string;
    connectedLoad: string;
    wiringType: string;
    cableMaterial: string;
    cableSize: string;
    conduitType: string;
    distributionPanel: string;
    mcb: string;
    mccb: string;
    rccbRcbo: string;
    earthingSystem: string;
    lighting: string;
    switchesAndSockets: string;
    generatorConnection: string;
    upsInverter: string;
  };
  contractValue: {
    basicAmount: number;
    discount: number;
    gst: number;
    additionalApprovedCharges: number;
    totalContractValue: number;
    amountInWords: string;
  };
  paymentTerms: {
    advancePercent: string;
    dispatchPercent: string;
    handoverPercent: string;
  };
  warrantyPeriods: {
    installationWorkmanship: string;
    wiringMaterials: string;
    electricalPanels: string;
    mcbMccbRccb: string;
    lightingEquipment: string;
    otherEquipment: string;
  };
  jurisdictionLocation: string;
  customerSignatory: {
    customerName: string;
    authorizedPerson: string;
    signature: string;
    companySeal: string;
    date: string;
  };
  lcwSignatory: {
    authorizedRepresentative: string;
    designation: string;
    signature: string;
    companySeal: string;
    date: string;
  };
  annexures: Array<{ annexure: string; title: string }>;
}

export function formatElectricalWorksContractNumber(
  sequenceNumber: number,
  issueDate: Date = new Date(),
  padLength = 4,
): string {
  if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
    throw new RangeError('Sequence number must be a positive integer');
  }
  const year = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
  }).format(issueDate);
  return `LCW/ELEC/WCA/${year}/${String(sequenceNumber).padStart(padLength, '0')}`;
}

export function createDefaultElectricalWorksContractData(
  overrides?: Partial<ElectricalWorksContractData>,
): ElectricalWorksContractData {
  const base: ElectricalWorksContractData = {
    agreementCode: 'LCW/ELEC/WCA/2026/0001',
    customerDetails: {
      customerName: '[Name]',
      companyOrganization: '[Name]',
      projectAddress: '[Address]',
      mobile: '[Number]',
      email: '[Email]',
      gstin: '[If Applicable]',
    },
    projectDetails: {
      projectName: '[Name]',
      projectType: '[Residential / Commercial / Industrial]',
      workCategory: '[New Installation / Renovation / Maintenance]',
      supplyType: '[Single Phase / Three Phase]',
      connectedLoad: '[kW / kVA]',
      projectLocation: '[Address]',
    },
    scopeOfWork: [...LCW_ELEC_SCOPE_ITEMS],
    technicalSpecs: {
      supplyType: '[Single / Three Phase]',
      supplyVoltage: '[Voltage]',
      connectedLoad: '[kW / kVA]',
      wiringType: '[Concealed / Surface]',
      cableMaterial: '[Copper / Aluminium]',
      cableSize: '[mm2]',
      conduitType: '[PVC / GI / Other]',
      distributionPanel: '[DB / MDP / SDP / LT]',
      mcb: '[Brand / Rating]',
      mccb: '[Brand / Rating]',
      rccbRcbo: '[Brand / Rating]',
      earthingSystem: '[Specification]',
      lighting: '[Specification]',
      switchesAndSockets: '[Brand / Model]',
      generatorConnection: '[Yes / No]',
      upsInverter: '[Yes / No]',
    },
    contractValue: {
      basicAmount: 0,
      discount: 0,
      gst: 0,
      additionalApprovedCharges: 0,
      totalContractValue: 0,
      amountInWords: '[Amount in Words]',
    },
    paymentTerms: {
      advancePercent: '40%',
      dispatchPercent: '50%',
      handoverPercent: '10%',
    },
    warrantyPeriods: {
      installationWorkmanship: '[Period]',
      wiringMaterials: '[Period]',
      electricalPanels: '[Period]',
      mcbMccbRccb: '[Period]',
      lightingEquipment: '[Period]',
      otherEquipment: '[Period]',
    },
    jurisdictionLocation: '[District / City, Telangana]',
    customerSignatory: {
      customerName: '',
      authorizedPerson: '',
      signature: '',
      companySeal: '',
      date: '',
    },
    lcwSignatory: {
      authorizedRepresentative: '',
      designation: '',
      signature: '',
      companySeal: '',
      date: '',
    },
    annexures: LCW_ELEC_ANNEXURES_LIST.map((a) => ({ ...a })),
  };
  return overrides ? mergeElectricalWorksContractData(base, overrides) : base;
}

export function mergeElectricalWorksContractData(
  base: ElectricalWorksContractData,
  patch: Partial<ElectricalWorksContractData> | Record<string, unknown>,
): ElectricalWorksContractData {
  const p = patch as Partial<ElectricalWorksContractData>;
  const merged: ElectricalWorksContractData = {
    ...base,
    agreementCode: p.agreementCode || base.agreementCode,
    customerDetails: { ...base.customerDetails, ...(p.customerDetails || {}) },
    projectDetails: { ...base.projectDetails, ...(p.projectDetails || {}) },
    scopeOfWork:
      Array.isArray(p.scopeOfWork) && p.scopeOfWork.length > 0
        ? p.scopeOfWork
        : base.scopeOfWork,
    technicalSpecs: { ...base.technicalSpecs, ...(p.technicalSpecs || {}) },
    contractValue: { ...base.contractValue, ...(p.contractValue || {}) },
    paymentTerms: { ...base.paymentTerms, ...(p.paymentTerms || {}) },
    warrantyPeriods: { ...base.warrantyPeriods, ...(p.warrantyPeriods || {}) },
    jurisdictionLocation: p.jurisdictionLocation || base.jurisdictionLocation,
    customerSignatory: { ...base.customerSignatory, ...(p.customerSignatory || {}) },
    lcwSignatory: { ...base.lcwSignatory, ...(p.lcwSignatory || {}) },
    annexures:
      Array.isArray(p.annexures) && p.annexures.length > 0
        ? p.annexures
        : base.annexures,
  };
  if (
    merged.contractValue.totalContractValue > 0 &&
    (!merged.contractValue.amountInWords ||
      merged.contractValue.amountInWords === '[Amount in Words]')
  ) {
    merged.contractValue.amountInWords = amountInWordsInr(
      merged.contractValue.totalContractValue,
    );
  }
  return merged;
}

export const LCW_DEPARTMENT_OFFICE_ADDRESS = LCW_BRAND.CONTACT.OFFICE_ADDRESS;
