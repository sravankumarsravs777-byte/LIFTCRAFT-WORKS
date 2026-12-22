export type QuotePricingMode = 'itemized' | 'total' | 'technical';
export interface QuoteField { id: string; label: string; value: string; include: boolean }
export interface QuoteSection { id: string; title: string; include: boolean; fields: QuoteField[] }
export interface QuoteCompany { name: string; website: string; email: string; phone: string; address: string; gstin: string }
export interface QuoteLayout {
  sections: QuoteSection[];
  pricingMode: QuotePricingMode;
  includeScope: boolean;
  includeTerms: boolean;
  includeSignature: boolean;
  engineeringReviewed: boolean;
  company: QuoteCompany;
  illustration?: { include: boolean; caption: string };
  includeCustomerContact?: boolean;
}
export const LIFT_CATEGORIES = ['Passenger Elevator','Home Elevator','Commercial Elevator','Hospital Elevator','Goods Elevator','Car Elevator','Capsule / Panoramic Elevator','Hydraulic Elevator','Dumbwaiter'];
export const QUOTE_COMPANY: QuoteCompany = {
  name: 'LIFTCRAFT WORKS (LCW)',
  website: 'www.liftcraftworks.in',
  email: 'contact@liftcraftworks.in',
  phone: '+91 94404 09484',
  address: 'H.No. 2-18/45, Road No. 5, Kukatpally, Hyderabad - 500072, Telangana.',
  gstin: '',
};
export const QUOTE_OPTIONS: Record<string, string[]> = {
  category: LIFT_CATEGORIES,
  buildingConfig: ['G + 1 (2 Stops / 2 Openings)','G + 2 (3 Stops / 3 Openings)','G + 3 (4 Stops / 4 Openings)','G + 4 (5 Stops / 5 Openings)','G + 5 (6 Stops / 6 Openings)'],
  building: ['Residential','Villa / Duplex','Apartment','Commercial','Hospital','Industrial','Other'],
  installation: ['New installation','Replacement','Modernization'],
  drive: ['Monarch (VVVF - Energy Efficient)','Gearless traction','Geared traction','Hydraulic','Other'],
  machineRoom: ['With Machine Room (as per IS Standards)','MRL (Machine Room Less)'],
  power: ['Three phase 415V 50Hz','Single phase 230V 50Hz','As per approved design'],
  finish: ['SS 304 Hairline Finish with Off-Mirror Back Panel','Hairline','Mirror','Hairline + mirror','Rose gold','Gold','Powder coated'],
  wallPanel: ['SS 304 Hairline Finish','SS 304 Mirror Finish','Mild Steel Powder Coated'],
  backPanel: ['Off-Mirror Back Panel','Full Mirror Back Panel','SS 304 Etched Panel'],
  flooringOption1: ['(As per Selection)','Granite / Marble Provision','Anti-Skid Chequered Plate'],
  flooringOption2: ['PVC Floor Mat','Vinyl Flooring','Anti-Skid Tile'],
  flooring: ['PVC Mat / (as per selection)','Granite','Marble','PVC','Vinyl','Other'],
  doorType: ['Cabin Grill Gate','Automatic center opening','Automatic telescopic','Manual swing','Manual collapsible','Other'],
  doorModel: ['Full vision','Big vision','Plain panel','Other'],
  carEntrance: ['Automatic','Manual swing','Manual collapsible','Other'],
  landingEntrance: ['Automatic','Manual swing','Manual collapsible','Other'],
  machineLocation: ['Top of hoistway','Machine room','As per approved drawing'],
  motor: ['Sharp / Montanari / 5 HP / Geared','Sharp','Montanari','Other / specify'],
  driveBrand: ['Monarch','Delta','Yaskawa','Other / specify'],
  controllerType: ['Microprocessor','Down collective','Full collective','Other / specify'],
  ropeBrand: ['Usha Martin','Other / specify'],
  indicator: ['Digital floor indicator','Other / specify'],
  material: ['Stainless Steel (SS 304)','SS 316','Mild steel','Glass','Wood finish','Other'],
  feature: ['Included','Optional','Not included','Subject to technical review'],
};
const catalog: [string, string, [string, string][]][] = [
  ['project','Project details',[['building','Building type'],['address','Site address'],['installation','Installation type'],['floors','Floors'],['stops','Stops'],['entrances','Entrances'],['quantity','Lift quantity'],['location','Installation location'],['landingCount','Number of landings']]],
  ['elevator','Elevator specifications',[['category','Lift category'],['model','Model / code'],['buildingConfig','Building configuration'],['capacity','Capacity (persons / kg)'],['speed','Speed'],['drive','Drive system'],['controller','Controller / brand'],['motor','Motor / brand'],['machineRoom','Machine room'],['power','Power supply'],['travel','Travel height'],['shaft','Shaft dimensions'],['pit','Pit depth'],['overhead','Overhead height'],['machineLocation','Machine location'],['counterweight','Counterweight arrangement'],['indicator','Floor indication']]],
  ['cabin','Cabin specifications',[['material','Cabin material'],['finish','Cabin finish'],['mirror','Mirror'],['cabinSize','Cabin dimensions'],['flooring','Flooring'],['wallPanel','Wall Panel'],['backPanel','Back Panel'],['flooringOption1','Flooring Option 1'],['flooringOption2','Flooring Option 2'],['ceiling','Ceiling'],['lighting','Lighting'],['handrail','Handrail'],['cop','COP'],['display','Display'],['fan','Cabin fan'],['carType','Car / cabin type'],['cabinHeight','Internal cabin height']]],
  ['doors','Door specifications',[['doorType','Door type'],['doorSize','Door dimensions'],['doorFinish','Door material / finish'],['landing','Landing door finish'],['sensor','Door sensor'],['doorModel','Door model / vision'],['carEntrance','Car entrance type'],['landingEntrance','Landing entrance type'],['entranceWidth','Entrance width'],['entranceHeight','Entrance height'],['clearOpening','Clear opening'],['gateBrand','Gate / door brand']]],
  ['safety','Safety & accessories',[['ard','Automatic Rescue Device (ARD)'],['overload','Overload Protection'],['interlock','Door Interlock Safety'],['infrared','Infrared Door Sensor'],['alarm','Emergency Alarm & Light'],['cabinLighting','Cabin Fan & LED Lighting'],['leveling','Automatic Leveling'],['phase','Phase Failure Protection'],['motorProtection','Motor protection'],['fireman','Fireman operation'],['access','Access control'],['cctv','CCTV provision'],['voice','Voice announcement'],['backup','Battery backup'],['remote','Remote monitoring'],['osg','Overspeed governor'],['safetyGear','Safety gear'],['buffers','Buffers'],['limitSwitch','Limit switches'],['announcement','Safety announcement']]],
  ['hoistway','Hoistway & dimensional details',[['carInsideWidth','Car inside width (A)'],['carInsideDepth','Car inside depth (B)'],['wellWidth','Lift well width (C)'],['wellDepth','Lift well depth (D)'],['openingWidth','Entrance clear width'],['openingWall','Clear opening wall-to-wall'],['machineRoomSize','Machine room dimensions'],['machineRoomHeight','Machine room clear height'],['drawingRef','Approved drawing / reference'],['drawingRevision','Drawing revision'],['dimensionNote','Dimension / site note']]],
  ['components','Mechanical & electrical components',[['machineBrand','Machine / motor make'],['machineRating','Machine rating (HP / kW)'],['driveBrand','V3F / VVVF drive make'],['driveRating','Drive rating (kW)'],['controllerType','Controller type'],['controllerBrand','Controller make / model'],['ropeBrand','Rope make'],['ropeSpec','Rope diameter / quantity'],['guideRails','Car guide rail specification'],['counterRails','Counterweight guide rails'],['travelCable','Travel cable / cores'],['powerCable','Power cable specification'],['brake','Brake / braking system'],['controlPanel','Control panel'],['landingIndicators','Landing indicators']]],
  ['commercial','Commercial terms',[['payment','Payment schedule'],['delivery','Delivery'],['installationSchedule','Installation schedule'],['warranty','Warranty'],['amc','AMC'],['exclusions','Scope / exclusions'],['responsibilities','Customer responsibilities']]],

];
const cctvCatalog: typeof catalog = [
 ['project','Project details',[['building','Building type'],['address','Site address'],['installation','Installation type'],['location','Installation location']]],
 ['cctv','CCTV & surveillance specifications',[['system','System type (IP / analogue)'],['cameraType','Camera type'],['cameraBrand','Camera brand'],['cameraModel','Camera model'],['resolution','Resolution'],['cameraCount','Camera quantity'],['lens','Lens / coverage'],['nightVision','Night vision'],['outdoor','Weather protection'],['locations','Camera locations']]],
 ['recording','Recorder & storage',[['recorder','DVR / NVR model'],['channels','Channels'],['storage','Storage capacity'],['retention','Recording retention'],['monitor','Monitor / display'],['remote','Remote access']]],
 ['network','Network & power',[['cabling','Cable type'],['poe','PoE switch'],['power','Power supply'],['ups','UPS / backup'],['conduit','Conduit / accessories']]],
 ['security','Access & security',[['access','Access control'],['alarm','Alarm system'],['intercom','Intercom'],['testing','Testing & handover']]],
 catalog[catalog.length-1],
];
const electricalCatalog: typeof catalog = [
 ['project','Project details',[['building','Building type'],['address','Site address'],['installation','Installation type'],['location','Installation location']]],
 ['electrical','Electrical specifications',[['scope','Scope of work'],['supply','Supply / voltage'],['load','Connected load'],['wiring','Wiring specification'],['cables','Cable specification'],['cableMaterial','Cable material'],['cableSize','Cable size'],['conduit','Conduits'],['switches','Switches & sockets'],['lighting','Lighting & fixtures']]],
 ['distribution','Distribution & panels',[['db','Distribution boards'],['panel','Electrical panels'],['protection','MCB / MCCB / RCCB'],['mcb','MCB specification'],['mccb','MCCB specification'],['rccb','RCCB / RCBO specification'],['metering','Metering'],['backup','Backup power'],['generator','Generator connection'],['ups','UPS / inverter']]],
 ['protection','Earthing & safety',[['earthing','Earthing arrangement'],['surge','Surge protection'],['testing','Testing & inspection'],['handover','Handover documentation']]],
 catalog[catalog.length-1],
];
function divisionCatalog(division?:string) {
 const value=String(division||'').toUpperCase();
 return value.includes('CCTV')||value.includes('SECURITY')?cctvCatalog:value.includes('ELECTRICAL')?electricalCatalog:catalog;
}
export function quotationFieldSuggestions(sectionId:string, fieldId:string): string[] {
  if(QUOTE_OPTIONS[fieldId]) return QUOTE_OPTIONS[fieldId];
  if(sectionId==='safety')return QUOTE_OPTIONS.feature;
  if(['hoistway','components','elevator','doors','cabin','project'].includes(sectionId))
    return ['As per approved specification','To be confirmed after site survey'];
  if(sectionId==='commercial'){
    const options:Record<string,string[]>={payment:['40% advance / 40% dispatch / 15% installation / 5% handover','30% advance / 40% dispatch / 20% installation / 10% handover'],warranty:['12 months from handover','24 months from handover'],amc:['AMC available separately','As per agreed maintenance contract'],delivery:['As per confirmed delivery schedule'],installationSchedule:['Subject to site readiness'],exclusions:['Civil and electrical works excluded unless specified'],responsibilities:['Site readiness and power supply by customer']};
    return [...(options[fieldId]||[]),'As per mutually agreed terms','To be confirmed'];
  }
  return [];
}
export function freshQuoteLayout(division?:string): QuoteLayout {
  return { pricingMode: 'itemized', includeScope: true, includeTerms: true, includeSignature: true, engineeringReviewed: false, company: {...QUOTE_COMPANY}, illustration: {include:false,caption:'Illustrative elevator image - final design as selected'}, includeCustomerContact:false,
    sections: divisionCatalog(division).map(([id,title,fields]) => ({id,title,include:true,fields:fields.map(([key,label]) => ({id:key,label,value:'',include:true}))})) };
}
export function visibleQuoteSections(layout: QuoteLayout) {
  return layout.sections.filter(s=>s.include).map(s=>({...s,fields:s.fields.filter(f=>f.include && f.label.trim() && f.value.trim())})).filter(s=>s.title.trim() && s.fields.length);
}
export interface QuotePriceLine { itemType: string; description: string; quantity: number; unit: string; unitPrice: number }
export function computeQuotePrice(lines: QuotePriceLine[], discountPercent: number, gstRatePercent: number) {
  const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const items = lines.map(i => ({...i, lineTotal: money(i.quantity * i.unitPrice)}));
  const subtotal = money(items.reduce((a,i)=>a+i.lineTotal,0));
  const discountAmount = money(subtotal * discountPercent / 100);
  const taxableAmount = money(subtotal-discountAmount);
  const gstAmount = money(taxableAmount * gstRatePercent / 100);
  const sum = (type: string) => money(items.filter(i=>i.itemType===type).reduce((a,i)=>a+i.lineTotal,0));
  return { items, subtotal, discountPercent, discountAmount, taxableAmount, gstRatePercent, gstAmount, grandTotal:money(taxableAmount+gstAmount), serviceSubtotal:sum('SERVICE'), materialSubtotal:sum('MATERIAL'), labourSubtotal:sum('LABOUR'), additionalSubtotal:sum('ADDITIONAL') };
}

export type ElevatorQuotationPresetKey = 'passenger' | 'goods' | 'home';

export interface ElevatorPresetTemplate {
  key: ElevatorQuotationPresetKey;
  label: string;
  title: string;
  projectDescription: string;
  termsAndConditions: string;
  gstRatePercent: number;
  items: QuotePriceLine[];
  values: Record<string, Record<string, string>>;
}

const DEFAULT_ELEVATOR_TERMS = [
  'Civil work (Shaft, Pit, Overhead) and Electrical provision are in customer scope.',
  'Final dimensions and technical details are subject to site survey and approved drawings.',
  'Any additional works not mentioned in this quotation will be charged extra.',
  'Quotation is valid for 30 days from the date of issue.',
  'Detailed terms and conditions are attached in Annexure - A.',
  'GST will be charged extra as applicable.',
  'LCW reserves the right to revise the price due to changes in scope or specifications.',
].join('\n');

const DEFAULT_ELEVATOR_SCOPE = [
  'Supply of elevator, controller and accessories',
  'Installation and commissioning at site',
  'Testing, calibration and handover',
  'Standard warranty support',
].join('\n');

export const ELEVATOR_QUOTATION_PRESETS: Record<
  ElevatorQuotationPresetKey,
  ElevatorPresetTemplate
> = {
  passenger: {
    key: 'passenger',
    label: 'Passenger Lift (6 Persons / G+3)',
    title: 'Supply, Installation and Commissioning of Passenger Elevator for G+3 Building',
    projectDescription: DEFAULT_ELEVATOR_SCOPE,
    termsAndConditions: DEFAULT_ELEVATOR_TERMS,
    gstRatePercent: 18,
    items: [
      {
        itemType: 'EQUIPMENT',
        description: 'Elevator Supply (6 Persons, SS 304 Cabin)',
        quantity: 1,
        unit: 'lot',
        unitPrice: 510000,
      },
      {
        itemType: 'SERVICE',
        description: 'Installation & Commissioning',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
      {
        itemType: 'SERVICE',
        description: 'Transportation',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
    ],
    values: {
      project: {
        building: 'Residential Building',
        installation: 'New installation',
      },
      elevator: {
        category: 'Passenger Elevator',
        buildingConfig: 'G + 3 (4 Stops / 4 Openings)',
        capacity: '6 Persons / 408 kg',
        speed: '1.0 m/s (Subject to design)',
        drive: 'Monarch (VVVF - Energy Efficient)',
        controller: 'Aravinda / Narsinha (Microprocessor Based)',
        motor: 'Sharp / Montanari / 5 HP / Geared',
        machineRoom: 'With Machine Room (as per IS Standards)',
      },
      doors: {
        doorType: 'Cabin Grill Gate',
      },
      cabin: {
        material: 'Stainless Steel (SS 304)',
        finish: 'SS 304 Hairline Finish with Off-Mirror Back Panel',
        flooring: 'PVC Mat / (as per selection)',
        wallPanel: 'SS 304 Hairline Finish',
        backPanel: 'Off-Mirror Back Panel',
        flooringOption1: '(As per Selection)',
        flooringOption2: 'PVC Floor Mat',
      },
      safety: {
        ard: 'Included',
        overload: 'Included',
        interlock: 'Included',
        infrared: 'Included',
        alarm: 'Included',
        cabinLighting: 'Included',
        leveling: 'Included',
        phase: 'Included',
      },
      commercial: {
        payment: '30% Advance (On Order) / 40% On Material Dispatch / 20% On Installation Completion / 10% On Commissioning & Handover',
        warranty: '12 Months from the date of commissioning (as per LCW terms)',
        amc: 'Annual Maintenance Contract available on request',
        delivery: 'Delivery: 4 - 6 Weeks from PO',
        installationSchedule: 'Installation: 1 - 2 Weeks (subject to site readiness)',
      },
    },
  },
  goods: {
    key: 'goods',
    label: 'Goods Lift (Heavy Duty Freight)',
    title: 'Supply, Installation and Commissioning of Goods Elevator for Industrial / Commercial Facility',
    projectDescription: DEFAULT_ELEVATOR_SCOPE,
    termsAndConditions: DEFAULT_ELEVATOR_TERMS,
    gstRatePercent: 18,
    items: [
      {
        itemType: 'EQUIPMENT',
        description: 'Heavy-Duty Goods Elevator Supply (2000 kg, MS Reinforced Cabin)',
        quantity: 1,
        unit: 'lot',
        unitPrice: 850000,
      },
      {
        itemType: 'SERVICE',
        description: 'Installation & Commissioning',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
      {
        itemType: 'SERVICE',
        description: 'Transportation',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
    ],
    values: {
      project: {
        building: 'Industrial / Warehouse',
        installation: 'New installation',
      },
      elevator: {
        category: 'Goods Elevator',
        buildingConfig: 'G + 2 (3 Stops / 3 Openings)',
        capacity: '2000 kg (Heavy Duty Freight)',
        speed: '0.5 m/s (Geared High Torque)',
        drive: 'VVVF Heavy-Duty Drive',
        controller: 'Microprocessor Based Industrial Controller',
        motor: '10 HP High-Torque Geared Traction Machine',
        machineRoom: 'With Machine Room (as per IS Standards)',
      },
      doors: {
        doorType: 'Heavy-Duty Collapsible / Bi-Parting Freight Gate',
      },
      cabin: {
        material: 'Heavy Gauge Mild Steel (Powder Coated)',
        finish: 'Industrial Enamel Finish with Kick Plates',
        flooring: '5mm MS Chequered Anti-Skid Plate',
        wallPanel: 'Heavy Gauge MS Sheet',
        backPanel: 'Reinforced MS Guard Rails',
        flooringOption1: 'MS Chequered Plate',
        flooringOption2: 'Heavy Duty Rubber Mat',
      },
      safety: {
        ard: 'Included',
        overload: 'Included',
        interlock: 'Included',
        alarm: 'Included',
        cabinLighting: 'Included',
        leveling: 'Included',
        phase: 'Included',
        osg: 'Included',
      },
      commercial: {
        payment: '30% Advance (On Order) / 40% On Material Dispatch / 20% On Installation Completion / 10% On Commissioning & Handover',
        warranty: '12 Months from the date of commissioning (as per LCW terms)',
        amc: 'Annual Maintenance Contract available on request',
        delivery: 'Delivery: 5 - 7 Weeks from PO',
        installationSchedule: 'Installation: 2 - 3 Weeks (subject to site readiness)',
      },
    },
  },
  home: {
    key: 'home',
    label: 'Home Lift (Villa / Duplex)',
    title: 'Supply, Installation and Commissioning of Home Elevator for Residential Villa',
    projectDescription: DEFAULT_ELEVATOR_SCOPE,
    termsAndConditions: DEFAULT_ELEVATOR_TERMS,
    gstRatePercent: 18,
    items: [
      {
        itemType: 'EQUIPMENT',
        description: 'Gearless MRL Home Lift Supply (4 Persons, SS 304 Designer Cabin)',
        quantity: 1,
        unit: 'lot',
        unitPrice: 625000,
      },
      {
        itemType: 'SERVICE',
        description: 'Installation & Commissioning',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
      {
        itemType: 'SERVICE',
        description: 'Transportation',
        quantity: 1,
        unit: 'lot',
        unitPrice: 0,
      },
    ],
    values: {
      project: {
        building: 'Villa / Duplex Residence',
        installation: 'New installation',
      },
      elevator: {
        category: 'Home Elevator',
        buildingConfig: 'G + 2 (3 Stops / 3 Openings)',
        capacity: '4 Persons / 272 kg',
        speed: '0.63 m/s (Ultra Quiet)',
        drive: 'Gearless MRL (VVVF - Energy Efficient)',
        controller: 'Integrated Serial Microprocessor',
        motor: 'PMSM Gearless Traction Motor',
        machineRoom: 'MRL (Machine Room Less - Compact Pit)',
      },
      doors: {
        doorType: 'Automatic Center Opening Vision Door',
      },
      cabin: {
        material: 'Stainless Steel (SS 304)',
        finish: 'SS 304 Hairline & Gold Mirror Accent',
        flooring: 'Granite / Marble Inlay Provision',
        wallPanel: 'SS 304 Designer Etched',
        backPanel: 'Full Vision Mirror Panel',
        flooringOption1: 'Granite Flooring',
        flooringOption2: '(As per Selection)',
      },
      safety: {
        ard: 'Included',
        overload: 'Included',
        interlock: 'Included',
        infrared: 'Included',
        alarm: 'Included',
        cabinLighting: 'Included',
        leveling: 'Included',
        phase: 'Included',
      },
      commercial: {
        payment: '30% Advance (On Order) / 40% On Material Dispatch / 20% On Installation Completion / 10% On Commissioning & Handover',
        warranty: '12 Months from the date of commissioning (as per LCW terms)',
        amc: 'Annual Maintenance Contract available on request',
        delivery: 'Delivery: 4 - 6 Weeks from PO',
        installationSchedule: 'Installation: 1 - 2 Weeks (subject to site readiness)',
      },
    },
  },
};

export function buildElevatorPresetQuotation(
  presetKey: ElevatorQuotationPresetKey,
  currentCompany?: QuoteCompany,
): {
  title: string;
  projectDescription: string;
  termsAndConditions: string;
  gstRatePercent: number;
  items: QuotePriceLine[];
  layout: QuoteLayout;
} {
  const preset = ELEVATOR_QUOTATION_PRESETS[presetKey];
  const base = freshQuoteLayout('LIFTS_ELEVATORS');
  const sections = base.sections.map((sec) => {
    const vals = preset.values[sec.id] || {};
    return {
      ...sec,
      fields: sec.fields.map((f) => ({
        ...f,
        value: vals[f.id] ?? f.value,
      })),
    };
  });
  return {
    title: preset.title,
    projectDescription: preset.projectDescription,
    termsAndConditions: preset.termsAndConditions,
    gstRatePercent: preset.gstRatePercent,
    items: preset.items.map((i) => ({ ...i })),
    layout: {
      ...base,
      includeSignature: false,
      includeCustomerContact: true,
      company: {
        ...QUOTE_COMPANY,
        ...(currentCompany || {}),
        name: currentCompany?.name || QUOTE_COMPANY.name,
        address: currentCompany?.address || QUOTE_COMPANY.address,
        phone: currentCompany?.phone || QUOTE_COMPANY.phone,
        email: currentCompany?.email || QUOTE_COMPANY.email,
        website: currentCompany?.website || QUOTE_COMPANY.website,
      },
      sections,
    },
  };
}
