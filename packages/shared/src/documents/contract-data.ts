import { BusinessDivision } from '../enums';
import { createDefaultWorksContractAgreementData } from './works-contract-agreement';
import { createDefaultCctvWorksContractData, createDefaultElectricalWorksContractData } from './department-agreements';

// Only project-specific technical / schedule data is editable. Parties, totals,
// approval, signatures and document identifiers belong to the Studio workflow.
export function editableContractData(division: BusinessDivision): Record<string, unknown> {
  if (division === BusinessDivision.LIFTS_ELEVATORS) {
    const d=createDefaultWorksContractAgreementData();
    const { elevatorCategory, numberOfElevators, buildingType, numberOfFloors, numberOfStops, numberOfEntrances, projectType }=d.projectDetails;
    const {customerSignature,lcwRepresentative,approvalDate,...specs}=d.annexureA;
    return {projectDetails:{elevatorCategory,numberOfElevators,buildingType,numberOfFloors,numberOfStops,numberOfEntrances,projectType},
      scopeOfWorkItems:d.scopeOfWorkItems,technicalSpecChecklist:d.technicalSpecChecklist,annexureA:specs,
      deliverySchedule:d.deliverySchedule,warrantySchedule:d.warrantySchedule,paymentMilestones:d.paymentMilestones,jurisdictionLocation:d.jurisdictionLocation,
      annexureB:d.annexureB,annexureC:d.annexureC};
  }
  if (division === BusinessDivision.CCTV_SECURITY || division === BusinessDivision.ELECTRICAL) {
    const d=division===BusinessDivision.CCTV_SECURITY?createDefaultCctvWorksContractData():createDefaultElectricalWorksContractData();
    const {projectName: _projectName,projectLocation: _projectLocation,...projectDetails}=d.projectDetails;
    return {projectDetails,scopeOfWork:d.scopeOfWork,technicalSpecs:d.technicalSpecs,paymentTerms:d.paymentTerms,warrantyPeriods:d.warrantyPeriods,jurisdictionLocation:d.jurisdictionLocation};
  }
  throw new Error('Unsupported works contract division');
}
// Exact allowed shape, bounded text and arrays, no arbitrary data or prototypes.
export function validateContractData(division: BusinessDivision, value: unknown): Record<string, unknown> {
  if(JSON.stringify(value)?.length>80000)throw new Error('Contract data is too large');
  const check=(shape:unknown,raw:unknown):unknown=>{
    if(typeof shape==='string'){if(typeof raw!=='string'||raw.length>240)throw new Error('Invalid contract text');return raw.trim();}
    if(typeof shape==='number'){if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0||raw>1000000)throw new Error('Invalid contract number');return raw;}
    if(Array.isArray(shape)){if(!Array.isArray(raw)||raw.length>50||!raw.length)throw new Error('Invalid contract list');return raw.map(v=>check(shape[0],v));}
    if(shape&&typeof shape==='object'){
      if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Invalid contract section');
      const input=raw as Record<string,unknown>,template=shape as Record<string,unknown>;
      if(Object.keys(input).some(k=>!Object.prototype.hasOwnProperty.call(template,k)))throw new Error('Unknown contract field');
      return Object.fromEntries(Object.entries(template).map(([k,v])=>[k,check(v,Object.prototype.hasOwnProperty.call(input,k)?input[k]:v)]));
    }
    throw new Error('Invalid contract value');
  };
  return check(editableContractData(division),value) as Record<string,unknown>;
}
