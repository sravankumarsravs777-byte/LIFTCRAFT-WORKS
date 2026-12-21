import { amountInWordsInr, validateContractData, BusinessDivision, canTransitionStudioStatus, computeDocumentPricing, DOCUMENT_STUDIO_CATALOG, getCatalogEntryByType, GstSupplyType, PdfTemplateType, QuotationItemType, resolveDefaultDocumentTemplate, studioAllowedDivisions, STUDIO_STATUSES, UserRole, UserType, type DocumentTemplateEffectiveConfig, type DocumentStudioCatalogEntry } from '@lcw/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import { COLLECTIONS, serializeDoc, toObjectId, WorkerDb } from '../lib/db';
import { recordAuditLog } from '../lib/audit';
import { ok, HttpApiError, type WorkerContext } from '../lib/http';
import { applySearchFilter, paginatedOk, parseWorkerPagination } from '../lib/pagination';
import { buildLcwPdfBytes, pdfBinaryResponse, type LcwPdfSection } from '../lib/pdf';
import { buildWorksContractAgreementPdfBytes } from '../lib/works-contract-pdf';
import { prepareImageXObject, type PdfPreparedImage } from '../lib/pdf-image';
import { uploadFileToSupabase, downloadFromSupabase, deleteFromSupabase } from '../lib/supabase-storage';
import { requireAuth } from '../middleware/auth';
import type { AppVariables, WorkerEnv, AuthenticatedWorkerUser } from '../types';

const error=(status:number,message:string)=>{throw new HttpApiError(status,message,status===403?'ForbiddenException':status===404?'NotFoundException':status===409?'ConflictException':'BadRequestException');};
const text=(max:number)=>z.string().trim().max(max);
const field=z.object({key:text(60).regex(/^[a-zA-Z][a-zA-Z0-9_]*$/).refine(v=>!['constructor','prototype'].includes(v)),label:text(80).min(1),type:z.enum(['text','textarea','number','date','select']),required:z.boolean().optional(),options:z.array(text(80)).max(30).optional(),placeholder:text(120).optional()});
const party=z.object({name:text(140),phone:text(40).optional(),email:text(120).optional(),billingAddress:text(300).optional(),gstin:text(30).optional()});
const line=z.object({itemType:z.nativeEnum(QuotationItemType).default(QuotationItemType.SERVICE),description:text(300).min(1),quantity:z.number().finite().min(.01).max(100000),unit:text(30).default('unit'),unitPrice:z.number().finite().min(0).max(100000000),discountPercent:z.number().finite().min(0).max(100).default(0),hsnSac:text(30).nullish().transform(v=>v??undefined)});
const form=z.object({templateType:z.nativeEnum(PdfTemplateType),division:z.nativeEnum(BusinessDivision),title:text(180).min(2),referenceCode:text(80).optional().default(''),partySnapshot:party,projectSnapshot:z.object({projectName:text(180).optional(),projectCode:text(80).optional(),projectLocation:text(240).optional()}).default({}),fieldValues:z.record(text(1000)).default({}),items:z.array(line).max(100).default([]),gstRatePercent:z.number().finite().min(0).max(28).default(0),supplyType:z.nativeEnum(GstSupplyType).default(GstSupplyType.INTRA_STATE),discountPercent:z.number().finite().min(0).max(100).default(0),otherCharges:z.number().finite().min(0).max(100000000).default(0),applyRoundOff:z.boolean().default(false),terms:z.array(text(400)).max(30).default([]),paymentTerms:text(1200).optional().default(''),contractData:z.record(z.unknown()).optional()}).strict();
const templateForm=z.object({templateType:z.nativeEnum(PdfTemplateType),division:z.nativeEnum(BusinessDivision),heading:text(120).min(2),subheading:text(180).default(''),optionalFields:z.array(field).max(30),defaultTerms:z.array(text(400)).max(30),showSignature:z.boolean(),showCustomerSignature:z.boolean(),version:z.number().int().min(1)}).strict();
type Doc=Record<string,unknown>;
type Input=z.infer<typeof form>;
const has=(u:AuthenticatedWorkerUser,p:string)=>u.role===UserRole.SUPER_ADMIN||u.permissions.includes('*')||u.permissions.includes(p);
const admin=(u:AuthenticatedWorkerUser)=>has(u,'settings.payment.manage');
function staff(u:AuthenticatedWorkerUser){if(u.userType===UserType.TECHNICIAN)error(403,'CRM staff access required');}
function entryFor(u:AuthenticatedWorkerUser,t:string,write=false):DocumentStudioCatalogEntry{staff(u);const e=getCatalogEntryByType(t);if(!e)throw new HttpApiError(400,'Unknown document type','BadRequestException');if(!has(u,e.requiredReadPermission)||(write&&!has(u,e.requiredWritePermission)))error(403,'Document permission required');return e;}
function divisionFor(u:AuthenticatedWorkerUser,v:string){if(!studioAllowedDivisions(u).includes(v as BusinessDivision))error(403,'Division is outside your assigned department');}
function getUser(c:WorkerContext){const u=c.get('user')!;staff(u);return u;}
function parse<T>(schema:z.ZodType<T,z.ZodTypeDef,unknown>,value:unknown):T{const r=schema.safeParse(value);if(!r.success)throw new HttpApiError(400,r.error.issues[0]?.message||'Invalid request','BadRequestException');return r.data;}
const event=(u:AuthenticatedWorkerUser,action:string,reason?:string)=>({action,actorId:u.userId,actorName:u.fullName,at:new Date(),...(reason?{reason}:{})});
async function audit(db:WorkerDb,u:AuthenticatedWorkerUser,action:string,id:string,state:Doc={}){await recordAuditLog(db,{actorUserId:u.userId,actorRole:u.role,action:'STUDIO_'+action,entityType:'StudioDocument',entityId:id,afterState:state});}
async function template(db:WorkerDb,t:PdfTemplateType,d:BusinessDivision):Promise<DocumentTemplateEffectiveConfig>{
 const defaults=resolveDefaultDocumentTemplate(t,d),custom=await db.findOne<Doc>(COLLECTIONS.DOCUMENT_TEMPLATES,{templateKey:defaults.templateKey});
 if(!custom)return defaults;
 // Explicitly allow only editable template content; never expose storage credentials or other DB fields.
 return {...defaults,heading:String(custom.heading||defaults.heading),subheading:String(custom.subheading??defaults.subheading),optionalFields:Array.isArray(custom.optionalFields)?custom.optionalFields as typeof defaults.optionalFields:defaults.optionalFields,defaultTerms:Array.isArray(custom.defaultTerms)?custom.defaultTerms as string[]:defaults.defaultTerms,showSignature:custom.showSignature!==false,showCustomerSignature:custom.showCustomerSignature===true,version:Number(custom.version||1),isSystem:false};
}
function validatedFields(data:Input,t:DocumentTemplateEffectiveConfig,complete:boolean){
 const fields:Record<string,string>={};for(const f of t.optionalFields){const v=String(data.fieldValues[f.key]||'').trim();if(complete&&f.required&&!v)error(400,f.label+' is required');if(v)fields[f.key]=v;}
 return fields;
}
function content(data:Input,e:DocumentStudioCatalogEntry,t:DocumentTemplateEffectiveConfig,complete=false){
 if(complete&&!data.partySnapshot.name.trim())error(400,'Recipient name required');
 const pricing=computeDocumentPricing({items:e.supportsLineItems?data.items:[],discountPercent:data.discountPercent,gstRatePercent:e.supportsTax?data.gstRatePercent:0,supplyType:data.supplyType,otherCharges:e.supportsLineItems?data.otherCharges:0,applyRoundOff:data.applyRoundOff});
 let contractData:Record<string,unknown>|undefined;
 if(data.contractData!==undefined){
  if(data.templateType!==PdfTemplateType.AGREEMENT)error(400,'Works contract fields are only permitted for project agreements');
  try{contractData=validateContractData(data.division,data.contractData);}catch(err){error(400,err instanceof Error?err.message:'Invalid works contract data');}
 }
 return {...data,...(contractData?{contractData}:{}),fieldValues:validatedFields(data,t,complete),items:pricing.items,pricing,gstRatePercent:pricing.gstRatePercent,templateSnapshot:t};
}
async function nextDocumentNumber(db:WorkerDb,data:Input,e:DocumentStudioCatalogEntry){
 if(data.templateType===PdfTemplateType.AGREEMENT&&data.contractData){
  const year=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Kolkata',year:'numeric'}).format(new Date()),dept=data.division===BusinessDivision.CCTV_SECURITY?'CCTV/':data.division===BusinessDivision.ELECTRICAL?'ELEC/':'';
  return (await db.nextCode('STUDIO_WCA_'+data.division+'_'+year,'LCW/'+dept+'WCA/'+year)).replace(/-(\d+)$/,'/$1');
 }
 return db.nextCode('STUDIO_'+e.typeCode,'LCW-DOC-'+e.typeCode);
}
async function loadDoc(db:WorkerDb,u:AuthenticatedWorkerUser,id:string,write=false){
 const oid=toObjectId(id);if(!oid)throw new HttpApiError(404,'Document not found','NotFoundException');
 const d=await db.findOne<Doc>(COLLECTIONS.STUDIO_DOCUMENTS,{_id:oid});
 if(!d)throw new HttpApiError(404,'Document not found','NotFoundException');
 const e=entryFor(u,String(d.templateType),write);divisionFor(u,String(d.division));return {oid,d,e};
}
const isBusinessCopy=(e:DocumentStudioCatalogEntry)=>/^(finance|procurement|materials|technician_payments|employees)\./.test(e.requiredReadPermission);
const money=(n:unknown)=>Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
async function render(d:Doc,image?:PdfPreparedImage):Promise<Uint8Array>{
 const e=getCatalogEntryByType(String(d.templateType))!,t=d.templateSnapshot as DocumentTemplateEffectiveConfig, p=(d.partySnapshot||{}) as Doc, project=(d.projectSnapshot||{}) as Doc, fields=(d.fieldValues||{}) as Doc, price=(d.pricing||{}) as Doc;
 if(d.templateType===PdfTemplateType.AGREEMENT&&d.contractData){
  const division=d.division as BusinessDivision,status=String(d.status||'DRAFT'),date=new Date(String(d.issueDate||d.createdAt||new Date())).toISOString().slice(0,10),number=String(d.documentNumber||'DRAFT');
  const data=validateContractData(division,d.contractData),customerName=String(p.name||''),projectName=String(project.projectName||''),location=String(project.projectLocation||''),address=String(p.billingAddress||'');
  const value={basicAmount:Number(price.subtotal||0),discount:Number(price.discountAmount||0),gst:Number(price.gstAmount||0),additionalCharges:Number(price.otherCharges||0),totalContractValue:Number(price.grandTotal||0),amountInWords:amountInWordsInr(Number(price.grandTotal||0))};
  const signatory=status==='ISSUED'&&t.showSignature?String(d.approvedByName||'Authorized approver'):'';
  const isLift=division===BusinessDivision.LIFTS_ELEVATORS;
  const contractData=isLift?{...data,documentControl:{agreementNumber:number,agreementDate:date,agreementStatus:status,quotationNumber:String(fields.quotationRef||d.referenceCode||''),workOrderNumber:'',customerId:'',salesRepresentative:'',projectName,projectAddress:location},parties:{customerName,customerCompanyName:'',customerAddress:address,customerMobile:String(p.phone||''),customerEmail:String(p.email||''),customerGstin:String(p.gstin||'')},pricingSummary:{basicContractValue:value.basicAmount,discount:value.discount,taxableAmount:Number(price.taxableAmount||0),gst:value.gst,additionalApprovedCharges:value.additionalCharges,totalContractValue:value.totalContractValue,amountInWords:value.amountInWords},lcwAcceptance:{representativeName:signatory},annexureF:{originalAgreementNumber:number,projectName},annexureI:{agreementNumber:number,projectName},annexureG:{customerName,project:projectName},annexureJ:{customer:customerName,project:projectName}}
    :{...data,agreementCode:number,customerDetails:{customerName,companyOrganization:'',projectAddress:location||address,mobile:String(p.phone||''),email:String(p.email||''),gstin:String(p.gstin||'')},projectDetails:{...data.projectDetails as Record<string,unknown>,projectName,projectLocation:location},contractValue:value,lcwSignatory:division===BusinessDivision.CCTV_SECURITY?{representative:signatory}:{authorizedRepresentative:signatory}};
  return buildWorksContractAgreementPdfBytes({division,documentNumber:number,status,issueDate:date,contractData,signatureImage:status==='ISSUED'&&t.showSignature?image:undefined,referenceCode:String(d.referenceCode||''),extraTerms:[...((d.items||[]) as Doc[]).map((i,n)=>'Commercial item '+(n+1)+': '+String(i.description)+' — '+String(i.quantity)+' '+String(i.unit||'unit')+' x Rs. '+money(i.unitPrice)+'; line total Rs. '+money(i.lineTotal)), 'GST rate: '+String(price.gstRatePercent||0)+'%; Round off: Rs. '+money(price.roundOff),...((d.terms||[]) as string[]),...(d.paymentTerms?[String(d.paymentTerms)]:[]),...t.optionalFields.filter(f=>fields[f.key]).map(f=>f.label+': '+String(fields[f.key]))]});
 }
 const sections:LcwPdfSection[]=[];
 const specs=t.optionalFields.filter(f=>fields[f.key]).map(f=>[f.label,String(fields[f.key])]);if(specs.length)sections.push({title:'Specifications & Details',columns:['Specification','Details'],rows:specs});
 if(e.supportsLineItems&&Array.isArray(d.items)&&d.items.length){const rows=(d.items as Doc[]).map((v,i)=>[String(i+1),String(v.description)+' ('+String(v.quantity)+' '+String(v.unit||'unit')+' x Rs. '+money(v.unitPrice)+')',money(v.lineTotal)]);sections.push({title:'Commercial Offer',columns:['Sl. No.','Description','Amount (INR)'],rows,summary:[['Subtotal',money(price.subtotal)],['Discount',money(price.discountAmount)],['Other charges',money(price.otherCharges)],['GST ('+String(price.gstRatePercent||0)+'%)',money(price.gstAmount)],['Round off',money(price.roundOff)]],total:money(price.grandTotal)});}
 if(d.paymentTerms)sections.push({title:'Payment Terms',paragraphs:String(d.paymentTerms).split(/\r?\n/).filter(Boolean)});
 if(Array.isArray(d.terms)&&d.terms.length)sections.push({title:'Terms & Conditions',paragraphs:d.terms.map(String)});
 if(t.showCustomerSignature)sections.push({title:'Recipient Acceptance',paragraphs:['Name / Signature / Date: ______________________________']});
 const status=String(d.status||'DRAFT');const signed=status==='ISSUED'&&t.showSignature;
 return buildLcwPdfBytes({title:(status==='ISSUED'?'':status+' ')+t.heading,subtitle:t.subheading,subject:String(d.title),division:String(d.division),documentCode:String(d.documentNumber||'DRAFT'),party:[p.name,p.phone,p.email,p.billingAddress,p.gstin?'GSTIN: '+p.gstin:undefined].filter(Boolean).map(String),metadata:[['Document No.',String(d.documentNumber||'DRAFT')],['Date',new Date(String(d.issueDate||d.createdAt||new Date())).toISOString().slice(0,10)],['Status',status],['Revision',String(d.revisionNumber||1)],['Reference',String(d.referenceCode||'-')],['Project',String(project.projectName||project.projectCode||'-')],['Location',String(project.projectLocation||'-')]],lines:isBusinessCopy(e)?['Document copy: does not post an accounting or stock transaction.']:[],sections,...(signed?{authorizedSignature:{name:String(d.approvedByName||'Authorized approver'),image}}:{})});
}
async function signatoryImage(db:WorkerDb,env:WorkerEnv,t:DocumentTemplateEffectiveConfig){
 if(!t.showSignature)return undefined;const cfg=await db.findOne<Doc>(COLLECTIONS.SETTINGS,{singletonKey:'PAYMENT_SETTINGS'});if(typeof cfg?.signatureStorageKey!=='string')return undefined;
 const obj=await downloadFromSupabase(env,'private',cfg.signatureStorageKey);if(!obj?.body)throw new HttpApiError(503,'Configured signature could not be loaded','ServiceUnavailableException');
 const bytes=new Uint8Array(await new Response(obj.body).arrayBuffer());if(bytes.length>2_000_000)error(400,'Company signature exceeds supported size');const img=await prepareImageXObject(bytes);if(!img)error(400,'Company signature must be a supported JPEG or PNG');return img||undefined;
}
export const documentStudioRoutes=new Hono<{Bindings:WorkerEnv;Variables:AppVariables}>();
documentStudioRoutes.get('/document-studio/catalog',requireAuth,c=>{const u=getUser(c);return ok(c,{entries:DOCUMENT_STUDIO_CATALOG.filter(e=>has(u,e.requiredReadPermission)),divisions:studioAllowedDivisions(u)});});
documentStudioRoutes.get('/document-studio/templates',requireAuth,async c=>{const u=getUser(c),t=c.req.query('templateType')||'',d=c.req.query('division')||'';entryFor(u,t);divisionFor(u,d);return ok(c,await template(new WorkerDb(c.env),t as PdfTemplateType,d as BusinessDivision));});
documentStudioRoutes.put('/document-studio/templates/:key',requireAuth,async c=>{
 const u=getUser(c);if(!admin(u))error(403,'Template settings permission required');const data=parse(templateForm,await c.req.json());entryFor(u,data.templateType);divisionFor(u,data.division);
 const db=new WorkerDb(c.env),current=await template(db,data.templateType,data.division);if(current.templateKey!==c.req.param('key')||current.version!==data.version)error(409,'Template changed; refresh before saving.');
 if(new Set(data.optionalFields.map(f=>f.key)).size!==data.optionalFields.length)error(400,'Template field keys must be unique');
 const next={...data,templateKey:current.templateKey,version:current.version+1,updatedAt:new Date(),updatedBy:u.userId};
 const stored=await db.findOne<Doc>(COLLECTIONS.DOCUMENT_TEMPLATES,{templateKey:current.templateKey});
 if(stored){const r=await db.updateOne(COLLECTIONS.DOCUMENT_TEMPLATES,{_id:stored._id,version:data.version},{$set:next});if(!r.matchedCount)error(409,'Template changed; refresh before saving.');}
 else await db.insertOne(COLLECTIONS.DOCUMENT_TEMPLATES,{_id:'studio-template:'+current.templateKey,...next,createdAt:new Date()});
 await audit(db,u,'TEMPLATE_UPDATED',current.templateKey,{version:next.version});return ok(c,await template(db,data.templateType,data.division));
});
documentStudioRoutes.get('/document-studio/documents',requireAuth,async c=>{
 const u=getUser(c),db=new WorkerDb(c.env),query=parseWorkerPagination(c,{defaultLimit:25,allowedSortFields:['createdAt','updatedAt','documentNumber']});
 const types=DOCUMENT_STUDIO_CATALOG.filter(e=>has(u,e.requiredReadPermission)).map(e=>e.templateType),ds=studioAllowedDivisions(u);
 const filter:Doc={templateType:{$in:types},division:{$in:ds}};
 const tpl=c.req.query('templateType'),div=c.req.query('division'),status=c.req.query('status'),root=c.req.query('rootDocumentNumber');
 if(tpl){entryFor(u,tpl);filter.templateType=tpl;}if(div){divisionFor(u,div);filter.division=div;}if(status){if(!STUDIO_STATUSES.includes(status as typeof STUDIO_STATUSES[number]))error(400,'Unknown status');filter.status=status;}if(root&&root.length<=100)filter.rootDocumentNumber=root;
 applySearchFilter(filter,query.searchRegex,['documentNumber','title','referenceCode','partySnapshot.name']);
 const [rows,total]=await Promise.all([db.find<Doc>(COLLECTIONS.STUDIO_DOCUMENTS,filter,{sort:query.sort,skip:query.skip,limit:query.limit,projection:{documentNumber:1,templateType:1,division:1,title:1,status:1,revisionNumber:1,rootDocumentNumber:1,partySnapshot:1,referenceCode:1,createdAt:1,updatedAt:1}}),db.count(COLLECTIONS.STUDIO_DOCUMENTS,filter)]);
 return paginatedOk(c,rows,total,query.page,query.limit,serializeDoc);
});
documentStudioRoutes.get('/document-studio/documents/:id',requireAuth,async c=>{const db=new WorkerDb(c.env),{d}=await loadDoc(db,getUser(c),c.req.param('id'));return ok(c,serializeDoc(d));});
documentStudioRoutes.post('/document-studio/preview-pdf',requireAuth,async c=>{
 const u=getUser(c),data=parse(form,await c.req.json()),e=entryFor(u,data.templateType,true);divisionFor(u,data.division);
 const t=await template(new WorkerDb(c.env),data.templateType,data.division);
 c.header('Cache-Control','private, no-store');return pdfBinaryResponse(c,await render({...content(data,e,t),status:'DRAFT',documentNumber:'DRAFT-PREVIEW',revisionNumber:1,createdAt:new Date()}),'LCW-draft.pdf',true);
});
documentStudioRoutes.post('/document-studio/documents',requireAuth,async c=>{
 const u=getUser(c),data=parse(form,await c.req.json()),e=entryFor(u,data.templateType,true);divisionFor(u,data.division);
 const db=new WorkerDb(c.env),t=await template(db,data.templateType,data.division),docNo=await nextDocumentNumber(db,data,e),now=new Date();
 const doc={...content(data,e,t),documentNumber:docNo,rootDocumentNumber:docNo,status:'DRAFT',revisionNumber:1,editVersion:1,history:[event(u,'CREATED_DRAFT')],createdBy:u.userId,createdAt:now,updatedAt:now};
 const ins=await db.insertOne(COLLECTIONS.STUDIO_DOCUMENTS,doc);await audit(db,u,'CREATED',String(ins.insertedId),{documentNumber:docNo});return ok(c,serializeDoc({_id:ins.insertedId,...doc}),201);
});
documentStudioRoutes.patch('/document-studio/documents/:id',requireAuth,async c=>{
 const u=getUser(c),db=new WorkerDb(c.env),{oid,d,e}=await loadDoc(db,u,c.req.param('id'),true);
 const data=parse(form.extend({editVersion:z.number().int().min(1)}),await c.req.json());if(d.status!=='DRAFT'||d.templateType!==data.templateType||d.division!==data.division||d.editVersion!==data.editVersion)error(409,'Only the current draft can be edited; refresh and try again.');
 const {editVersion,...values}=data,t=d.templateSnapshot as DocumentTemplateEffectiveConfig;
 const updated=await db.findOneAndUpdate<Doc>(COLLECTIONS.STUDIO_DOCUMENTS,{_id:oid,status:'DRAFT',editVersion},{$set:{...content(values,e,t),updatedAt:new Date()},$inc:{editVersion:1},$push:{history:event(u,'EDITED_DRAFT')}});
 if(!updated)error(409,'Document changed; refresh before saving');await audit(db,u,'EDITED',String(oid),{documentNumber:d.documentNumber});return ok(c,serializeDoc(updated!));
});
for(const action of ['duplicate','revise'] as const)documentStudioRoutes.post(`/document-studio/documents/:id/${action}` as const,requireAuth,async c=>{
 const u=getUser(c),db=new WorkerDb(c.env),{oid,d,e}=await loadDoc(db,u,c.req.param('id'),true);if(action==='revise'&&d.status==='DRAFT')error(400,'Edit the draft instead of revising it.');
 const base=parse(form,Object.fromEntries(Object.keys(form.shape).filter(k=>k in d).map(k=>[k,d[k]])));
 const num=await nextDocumentNumber(db,base,e),now=new Date();
 const snap=d.templateSnapshot as DocumentTemplateEffectiveConfig;
 const out={...content(base,e,snap),documentNumber:num,rootDocumentNumber:action==='revise'?d.rootDocumentNumber:num,parentDocumentId:action==='revise'?String(oid):undefined,sourceDocumentNumber:d.documentNumber,status:'DRAFT',revisionNumber:action==='revise'?Number(d.revisionNumber||1)+1:1,editVersion:1,createdAt:now,updatedAt:now,createdBy:u.userId,history:[event(u,action==='revise'?'REVISED_FROM':'DUPLICATED_FROM',String(d.documentNumber))]};
 const ins=await db.insertOne(COLLECTIONS.STUDIO_DOCUMENTS,out);await audit(db,u,action.toUpperCase(),String(ins.insertedId),{sourceDocumentNumber:d.documentNumber,documentNumber:num});return ok(c,serializeDoc({_id:ins.insertedId,...out}),201);
});
for(const [action,target] of [['approve','APPROVED'],['issue','ISSUED'],['cancel','CANCELLED']] as const)documentStudioRoutes.post(`/document-studio/documents/:id/${action}` as const,requireAuth,async c=>{
 const u=getUser(c),db=new WorkerDb(c.env),{oid,d,e}=await loadDoc(db,u,c.req.param('id'),true);if(!admin(u))error(403,'Authorized approval permission required');
 if(!canTransitionStudioStatus(String(d.status),target))error(409,'Invalid document status transition');
 const raw=await c.req.json().catch(()=>({}));const reason=action==='cancel'?parse(z.object({reason:text(500).min(3)}),raw).reason:undefined;
 const now=new Date(),set:Doc={status:target,updatedAt:now},t=d.templateSnapshot as DocumentTemplateEffectiveConfig;
 if(action==='approve'){const data=parse(form,Object.fromEntries(Object.keys(form.shape).filter(k=>k in d).map(k=>[k,d[k]])));validatedFields(data,t,true);if(data.contractData){const validated=validateContractData(data.division,data.contractData);const project=validated.projectDetails as Record<string,unknown>,specs=(validated.technicalSpecs||validated.annexureA) as Record<string,unknown>;const required=data.division===BusinessDivision.LIFTS_ELEVATORS?[project.elevatorCategory,project.numberOfElevators,specs.capacity]:data.division===BusinessDivision.CCTV_SECURITY?[project.systemType,specs.cameraQuantity,specs.cameraTechnology]:[project.workCategory,specs.supplyType,specs.connectedLoad];if(!data.projectSnapshot.projectName?.trim()||!data.projectSnapshot.projectLocation?.trim()||required.some(v=>!String(v||'').trim()||String(v).includes('[')))error(400,'Complete project name, location and key department technical specifications before approval');const percentage=(v:unknown)=>/^\d+(?:\.\d{1,2})?%?$/.test(String(v))?Number(String(v).replace('%','')):NaN;const milestones=data.division===BusinessDivision.LIFTS_ELEVATORS?(validated.paymentMilestones as {percentage:string}[]).map(v=>percentage(v.percentage)):Object.values(validated.paymentTerms as Record<string,string>).map(percentage);if(milestones.some(v=>!Number.isFinite(v)||v<0||v>100)||Math.abs(milestones.reduce((a,b)=>a+b,0)-100)>.001)error(400,'Contract payment percentages must total 100%');}if(!data.partySnapshot.name.trim())error(400,'Recipient name required');if(isBusinessCopy(e)&&!data.referenceCode)error(400,'Reference the original business record before approval.');set.approvedByName=u.fullName;set.approvedBy=u.userId;set.approvedAt=now;}
 if(action==='cancel'){set.cancellationReason=reason;set.cancelledAt=now;set.cancelledBy=u.userId;}
 let stored:Awaited<ReturnType<typeof uploadFileToSupabase>>|undefined;
 if(action==='issue'){
  set.issueDate=now;set.issuedBy=u.userId;const sig=await signatoryImage(db,c.env,t);const bytes=await render({...d,...set},sig);
  const file=new File([bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer],String(d.documentNumber).replace(/[^a-zA-Z0-9_.-]/g,'_')+'.pdf',{type:'application/pdf'});
  stored=await uploadFileToSupabase(c.env,file,{bucket:'private',folder:'document-studio/'+String(c.env.MONGODB_DB_NAME||c.env.NODE_ENV||'local')+'/'+String(oid),allowedMimes:['application/pdf']});set.issuedPdf={storageKey:stored.storageKey,checksum:stored.sha256Checksum,sizeBytes:stored.sizeBytes};
 }
 let updated:Doc|null;
 try{updated=await db.findOneAndUpdate<Doc>(COLLECTIONS.STUDIO_DOCUMENTS,{_id:oid,status:d.status,editVersion:d.editVersion},{$set:set,$inc:{editVersion:1},$push:{history:event(u,target,reason)}});}
 catch(err){/* Ambiguous DB result: retain the private object rather than deleting a potentially referenced issued PDF. */throw err;}
 if(!updated){if(stored)await deleteFromSupabase(c.env,stored.bucket,stored.storageKey).catch(()=>undefined);error(409,'Document changed; refresh before retrying.');}
 await audit(db,u,target,String(oid),{documentNumber:d.documentNumber,reason});return ok(c,serializeDoc(updated!));
});
documentStudioRoutes.get('/document-studio/documents/:id/pdf',requireAuth,async c=>{
 const u=getUser(c),db=new WorkerDb(c.env),{d,oid}=await loadDoc(db,u,c.req.param('id'));const mode=c.req.query('mode')||'preview';if(!['preview','download','print','whatsapp','email'].includes(mode))error(400,'Invalid PDF action');
 if(['whatsapp','email'].includes(mode)&&d.status!=='ISSUED')error(409,'Only issued documents may be shared');
 c.header('Cache-Control','private, no-store');let bytes:Uint8Array;const archived=d.issuedPdf as Doc|undefined;
 if(d.status==='ISSUED'){
  if(!archived||typeof archived.storageKey!=='string')throw new HttpApiError(503,'Issued PDF missing from archive','ServiceUnavailableException');
  const obj=await downloadFromSupabase(c.env,'private',archived.storageKey);if(!obj?.body)throw new HttpApiError(404,'Issued PDF archive not found','NotFoundException');bytes=new Uint8Array(await new Response(obj.body).arrayBuffer());
 }else bytes=await render(d);
 await audit(db,u,'PDF_'+mode.toUpperCase()+'_REQUESTED',String(oid),{documentNumber:d.documentNumber});return pdfBinaryResponse(c,bytes,String(d.documentNumber).replace(/[^a-zA-Z0-9_.-]/g,'_')+'.pdf',mode==='preview'||mode==='print');
});
