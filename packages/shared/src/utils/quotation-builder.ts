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
export const QUOTE_COMPANY: QuoteCompany = { name: 'LIFTCRAFT WORKS', website: 'liftcraftworks.in', email: 'contact@liftcraftworks.in', phone: '+91 9440409484', address: '', gstin: '' };
export const QUOTE_OPTIONS: Record<string, string[]> = {
  category: LIFT_CATEGORIES,
  building: ['Residential','Villa / Duplex','Apartment','Commercial','Hospital','Industrial','Other'],
  installation: ['New installation','Replacement','Modernization'],
  drive: ['Gearless traction','Geared traction','Hydraulic','Other'],
  machineRoom: ['MRL','Machine room'],
  power: ['Single phase','Three phase','As per approved design'],
  finish: ['Hairline','Mirror','Hairline + mirror','Rose gold','Gold','Powder coated'],
  flooring: ['Granite','Marble','PVC','Vinyl','Other'],
  doorType: ['Automatic center opening','Automatic telescopic','Manual swing','Manual collapsible','Other'],
  doorModel: ['Full vision','Big vision','Plain panel','Other'],
  carEntrance: ['Automatic','Manual swing','Manual collapsible','Other'],
  landingEntrance: ['Automatic','Manual swing','Manual collapsible','Other'],
  machineLocation: ['Top of hoistway','Machine room','As per approved drawing'],
  motor: ['Sharp','Other / specify'],
  driveBrand: ['Delta','Yaskawa','Other / specify'],
  controllerType: ['Microprocessor','Down collective','Full collective','Other / specify'],
  ropeBrand: ['Usha Martin','Other / specify'],
  indicator: ['Digital floor indicator','Other / specify'],
  material: ['SS 304','SS 316','Mild steel','Glass','Wood finish','Other'],
  feature: ['Included','Optional','Not included','Subject to technical review'],
};
const catalog: [string, string, [string, string][]][] = [
  ['project','Project details',[['building','Building type'],['address','Site address'],['installation','Installation type'],['floors','Floors'],['stops','Stops'],['entrances','Entrances'],['quantity','Lift quantity'],['location','Installation location'],['landingCount','Number of landings']]],
  ['elevator','Elevator specifications',[['category','Lift category'],['model','Model / code'],['capacity','Capacity (persons / kg)'],['speed','Speed'],['drive','Drive system'],['machineRoom','Machine room'],['motor','Motor / brand'],['controller','Controller / brand'],['power','Power supply'],['travel','Travel height'],['shaft','Shaft dimensions'],['pit','Pit depth'],['overhead','Overhead height'],['machineLocation','Machine location'],['counterweight','Counterweight arrangement'],['indicator','Floor indication']]],
  ['cabin','Cabin specifications',[['material','Cabin material'],['finish','Cabin finish'],['mirror','Mirror'],['cabinSize','Cabin dimensions'],['flooring','Flooring'],['ceiling','Ceiling'],['lighting','Lighting'],['handrail','Handrail'],['cop','COP'],['display','Display'],['fan','Cabin fan'],['carType','Car / cabin type'],['cabinHeight','Internal cabin height']]],
  ['doors','Door specifications',[['doorType','Door type'],['doorSize','Door dimensions'],['doorFinish','Door material / finish'],['landing','Landing door finish'],['sensor','Door sensor'],['doorModel','Door model / vision'],['carEntrance','Car entrance type'],['landingEntrance','Landing entrance type'],['entranceWidth','Entrance width'],['entranceHeight','Entrance height'],['clearOpening','Clear opening'],['gateBrand','Gate / door brand']]],
  ['safety','Safety & accessories',[['ard','Automatic Rescue Device'],['overload','Overload protection'],['interlock','Door interlock'],['infrared','Infrared sensor'],['alarm','Emergency alarm'],['emergencyLight','Emergency lighting'],['leveling','Automatic leveling'],['phase','Phase protection'],['motorProtection','Motor protection'],['fireman','Fireman operation'],['access','Access control'],['cctv','CCTV provision'],['voice','Voice announcement'],['backup','Battery backup'],['remote','Remote monitoring'],['osg','Overspeed governor'],['safetyGear','Safety gear'],['buffers','Buffers'],['limitSwitch','Limit switches'],['announcement','Safety announcement']]],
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
