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
  material: ['SS 304','SS 316','Mild steel','Glass','Other'],
  finish: ['Hairline','Mirror','Hairline + mirror','Rose gold','Gold','Powder coated'],
  flooring: ['Granite','Marble','PVC','Vinyl','Other'],
  doorType: ['Automatic center opening','Automatic telescopic','Manual swing','Other'],
  feature: ['Included','Optional','Not included','Subject to technical review'],
};
const catalog: [string, string, [string, string][]][] = [
  ['project','Project details',[['building','Building type'],['address','Site address'],['installation','Installation type'],['floors','Floors'],['stops','Stops'],['entrances','Entrances'],['quantity','Lift quantity']]],
  ['elevator','Elevator specifications',[['category','Lift category'],['model','Model / code'],['capacity','Capacity (persons / kg)'],['speed','Speed'],['drive','Drive system'],['machineRoom','Machine room'],['motor','Motor / brand'],['controller','Controller / brand'],['power','Power supply'],['travel','Travel height'],['shaft','Shaft dimensions'],['pit','Pit depth'],['overhead','Overhead']]],
  ['cabin','Cabin specifications',[['material','Cabin material'],['finish','Cabin finish'],['mirror','Mirror'],['cabinSize','Cabin dimensions'],['flooring','Flooring'],['ceiling','Ceiling'],['lighting','Lighting'],['handrail','Handrail'],['cop','COP'],['display','Display'],['fan','Cabin fan']]],
  ['doors','Door specifications',[['doorType','Door type'],['doorSize','Door dimensions'],['doorFinish','Door material / finish'],['landing','Landing door finish'],['sensor','Door sensor']]],
  ['safety','Safety & accessories',[['ard','Automatic Rescue Device'],['overload','Overload protection'],['interlock','Door interlock'],['infrared','Infrared sensor'],['alarm','Emergency alarm'],['emergencyLight','Emergency lighting'],['leveling','Automatic leveling'],['phase','Phase protection'],['motorProtection','Motor protection'],['fireman','Fireman operation'],['access','Access control'],['cctv','CCTV provision'],['voice','Voice announcement'],['backup','Battery backup'],['remote','Remote monitoring']]],
  ['commercial','Commercial terms',[['payment','Payment schedule'],['delivery','Delivery'],['installationSchedule','Installation schedule'],['warranty','Warranty'],['amc','AMC'],['exclusions','Scope / exclusions'],['responsibilities','Customer responsibilities']]],
];
export function freshQuoteLayout(): QuoteLayout {
  return { pricingMode: 'itemized', includeScope: true, includeTerms: true, includeSignature: true, engineeringReviewed: false, company: {...QUOTE_COMPANY},
    sections: catalog.map(([id,title,fields]) => ({id,title,include:true,fields:fields.map(([key,label]) => ({id:key,label,value:'',include:true}))})) };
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
