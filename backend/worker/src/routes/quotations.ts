import { BusinessDivision, studioAllowedDivisions, UserType, LCW_ID_PREFIXES, QuotationItemType, computeQuotePrice, freshQuoteLayout, QUOTE_COMPANY, visibleQuoteSections, normalizeIndianMobile, type QuoteLayout } from '@lcw/shared';
import { Hono } from 'hono';
import { ObjectId } from 'bson';
import { z } from 'zod';
import { WorkerDb, COLLECTIONS, serializeDoc, toObjectId } from '../lib/db';
import { recordAuditLog } from '../lib/audit';
import { fail, ok, HttpApiError, type WorkerContext } from '../lib/http';
import { renderQuotationPdf, quotationPdfTextIssue, type QuotationPdfData } from '../lib/quotation-pdf';
import { applySearchFilter, paginatedOk, parseWorkerPagination } from '../lib/pagination';
import { uploadFileToSupabase, downloadFromSupabase, deleteFromSupabase } from '../lib/supabase-storage';
import { requireAuth, requirePermissions } from '../middleware/auth';
import type { AppVariables, WorkerEnv } from '../types';

const str=(max:number)=>z.string().trim().max(max);
const companySchema=z.object({name:str(75).min(1),website:str(60),email:str(70),phone:str(30),address:str(260),gstin:str(30)});
const fieldSchema=z.object({id:str(80).min(1),label:str(100).min(1),value:str(600),include:z.boolean()});
const layoutSchema=z.object({
  sections:z.array(z.object({id:str(80).min(1),title:str(90).min(1),include:z.boolean(),fields:z.array(fieldSchema).max(40)})).max(16),
  pricingMode:z.enum(['itemized','total','technical']),includeScope:z.boolean(),includeTerms:z.boolean(),includeSignature:z.boolean(),engineeringReviewed:z.boolean(),company:companySchema,
  illustration:z.object({include:z.boolean(),caption:str(180)}).optional(),includeCustomerContact:z.boolean().optional(),
}).superRefine((layout,ctx)=>{
  if(new Set(layout.sections.map(s=>s.id)).size!==layout.sections.length)ctx.addIssue({code:'custom',message:'Duplicate sections'});
  for(const s of layout.sections)if(new Set(s.fields.map(f=>f.id)).size!==s.fields.length)ctx.addIssue({code:'custom',message:'Duplicate fields'});
});
const lineSchema=z.object({itemType:z.nativeEnum(QuotationItemType),description:str(300).min(1),quantity:z.number().finite().min(.01).max(10000),unit:str(24).min(1),unitPrice:z.number().finite().min(0).max(100000000)});
const payloadSchema=z.object({
  customerId:str(24).optional(),projectId:str(24).optional(),
  newCustomer:z.object({name:str(120).min(1),companyName:str(120).optional(),primaryMobile:str(25).min(1),gstNumber:str(30).optional(),billingAddress:str(300).optional(),email:str(120).optional()}).optional(),
  title:str(200).min(1), projectDescription:str(1500).optional(),division:z.nativeEnum(BusinessDivision),
  items:z.array(lineSchema).max(100),discountPercent:z.number().finite().min(0).max(100),gstRatePercent:z.number().finite().min(0).max(50),
  validUntil:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>!Number.isNaN(Date.parse(v))).optional(),
  notes:str(2000).optional(),termsAndConditions:str(3000).optional(),layout:layoutSchema.optional(),
}).superRefine((p,ctx)=>{
  if(!p.items.length && p.layout?.pricingMode!=='technical')ctx.addIssue({code:'custom',message:'Add at least one price item'});
});
type Payload=z.infer<typeof payloadSchema>;
type Doc=Record<string,unknown>;
function bad(message:string):never {throw new HttpApiError(400,message);}
const oid=(id:unknown)=>typeof id==='string'?toObjectId(id):id instanceof ObjectId?id:null;
const customerRef=(doc:Doc)=>oid(doc.customerId) || oid((doc.customerId as Doc|undefined)?._id);
function oldLayout(doc:Doc):QuoteLayout {const parsed=layoutSchema.safeParse(doc.layout);return parsed.success?parsed.data:freshQuoteLayout(String(doc.division||''));}
function pricingOf(doc:Doc){
  const lines=z.array(lineSchema).max(100).safeParse(doc.items);
  if(!lines.success) return computeQuotePrice([],0,0);
  const totals=computeQuotePrice(lines.data,Number(doc.discountPercent||0),Number(doc.gstRatePercent||0));
  if(!doc.layout){
    const legacy=Array.isArray(doc.items)?doc.items as Doc[]:[];
    return {...totals,items:totals.items.map((item,i)=>({...item,lineTotal:typeof legacy[i]?.lineTotal==='number'?legacy[i].lineTotal as number:item.lineTotal})),
      ...Object.fromEntries(['subtotal','discountAmount','taxableAmount','gstAmount','grandTotal','serviceSubtotal','materialSubtotal','labourSubtotal','additionalSubtotal'].filter(k=>typeof doc[k]==='number').map(k=>[k,doc[k]]))};
  }
  return totals;
}
function responseDoc(doc:Doc,customer?:Doc|null,project?:Doc|null){
  const { approvedSnapshot: _snapshot, pdfStorage: _storage, ...rest }=doc;
  return serializeDoc({...rest,...pricingOf(doc),layout:oldLayout(doc),version:Number(doc.version||1),quotationCode:String(doc.quotationCode||'Draft'),status:doc.status||'DRAFT',customerId:customer?{_id:customer._id,name:customer.name,customerCode:customer.customerCode,companyName:customer.companyName,billingAddress:customer.billingAddress,primaryMobile:customer.primaryMobile,email:customer.email}:undefined,projectId:project?{_id:project._id,projectCode:project.projectCode,title:project.title}:undefined});
}
function quoteDivisions(c:WorkerContext){
 const user=c.get('user')!;
 if(user.userType===UserType.TECHNICIAN)throw new HttpApiError(403,'CRM staff access required');
 return studioAllowedDivisions(user);
}
function requireDivision(c:WorkerContext,division:unknown){if(!quoteDivisions(c).includes(division as BusinessDivision))throw new HttpApiError(403,'Division is outside your assigned department');}
async function getDoc(c:WorkerContext,db:WorkerDb,id:string|undefined){const idValue=oid(id);if(!idValue)throw new HttpApiError(400,'Invalid quotation ID');const doc=await db.findOne(COLLECTIONS.QUOTATIONS,{_id:idValue});if(!doc)throw new HttpApiError(404,'Quotation not found');requireDivision(c,doc.division);return doc;}
async function hydrated(db:WorkerDb,doc:Doc){const cid=customerRef(doc);const pid=oid(doc.projectId);const [c,p]=await Promise.all([cid?db.findOne(COLLECTIONS.CUSTOMERS,{_id:cid}):Promise.resolve(null),pid?db.findOne(COLLECTIONS.PROJECTS,{_id:pid}):Promise.resolve(null)]);return responseDoc(doc,c,p);}
async function resolveCustomer(db:WorkerDb,p:Payload,actor:string,create:boolean){
  const projectId=p.projectId?oid(p.projectId):null;
  if(p.projectId&&!projectId)bad('Invalid project');
  const project=projectId?await db.findOne(COLLECTIONS.PROJECTS,{_id:projectId}):null;
  if(projectId&&!project)bad('Project not found');
  if(project&&project.division!==p.division)bad('Project belongs to a different division');
  if(p.newCustomer){
    if(projectId)bad('Choose an existing customer when linking a project');
    const mobile=normalizeIndianMobile(p.newCustomer.primaryMobile);
    if(!mobile)bad('Enter a valid Indian mobile number');
    const existing=await db.findOne(COLLECTIONS.CUSTOMERS,{primaryMobile:mobile});
    if(existing&&create)bad('Customer already exists with this mobile; select the existing customer');
    const data={...p.newCustomer,primaryMobile:mobile};
    if(!create)return {_id:null,...data};
    const now=new Date();
    const customer={...data,customerCode:await nextUnusedCode(db,COLLECTIONS.CUSTOMERS,'customerCode','CUS',LCW_ID_PREFIXES.CUSTOMER),locations:[],createdBy:oid(actor),createdAt:now,updatedAt:now};
    const result=await db.insertOne(COLLECTIONS.CUSTOMERS,customer);return {...customer,_id:result.insertedId};
  }
  const cid=p.customerId?oid(p.customerId):oid(project?.customerId);
  if(!cid)bad('Select a customer');
  if(project && String(project.customerId)!==String(cid))bad('Project belongs to a different customer');
  const customer=await db.findOne(COLLECTIONS.CUSTOMERS,{_id:cid});if(!customer)throw new HttpApiError(404,'Customer not found');
  return customer;
}
function makePayload(p:Payload,customer:Doc){
  return {customerId:customer._id,projectId:p.projectId?oid(p.projectId):null,title:p.title,division:p.division,projectDescription:p.projectDescription||'',termsAndConditions:p.termsAndConditions||'',notes:p.notes||'',validUntil:p.validUntil?new Date(p.validUntil):null,layout:p.layout||freshQuoteLayout(p.division),...computeQuotePrice(p.items,p.discountPercent,p.gstRatePercent)};
}
function pdfData(doc:Doc,customer:Doc|null,draft:boolean):QuotationPdfData {
  return {quotationCode:String(doc.quotationCode||'Draft'),version:Number(doc.version||1),title:String(doc.title||'Quotation'),division:String(doc.division||''),customer:{name:String(customer?.name||'Customer'),companyName:String(customer?.companyName||''),billingAddress:String(customer?.billingAddress||''),primaryMobile:String(customer?.primaryMobile||''),email:String(customer?.email||'')},createdAt:String(doc.createdAt||new Date()),validUntil:doc.validUntil?String(doc.validUntil):undefined,projectDescription:typeof doc.projectDescription==='string'?doc.projectDescription:undefined,termsAndConditions:typeof doc.termsAndConditions==='string'?doc.termsAndConditions:undefined,layout:oldLayout(doc),...pricingOf(doc),draft};
}
function pdf(c:WorkerContext,data:QuotationPdfData){
  checkPdfCharacters(data);
  return c.body(renderQuotationPdf(data),200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="quotation.pdf"','Cache-Control':'private, no-store'});
}
function checkPdfCharacters(data:QuotationPdfData){
  const issue=quotationPdfTextIssue(data);
  if(issue)bad(issue);
}
async function nextUnusedCode(db:WorkerDb,collection:string,field:string,key:string,prefix:string){
  for(let i=0;i<100;i++){const code=await db.nextCode(key,prefix);if(!await db.findOne(collection,{[field]:code}))return code;}
  throw new HttpApiError(409,'Unable to allocate unique reference');
}
async function parse(c:WorkerContext){const result=payloadSchema.safeParse(await c.req.json().catch(()=>null));if(!result.success){const issue=result.error.issues[0];throw new HttpApiError(400,issue?((issue.path.length?issue.path.join('.')+': ':'')+issue.message):'Invalid quotation');}requireDivision(c,result.data.division);return result.data;}
async function log(c:WorkerContext,db:WorkerDb,action:string,doc:Doc){const actor=c.get('user');await recordAuditLog(db,{actorUserId:actor?.userId,actorRole:actor?.role,action,entityType:'quotations',entityId:String(doc._id),afterState:{quotationCode:doc.quotationCode,status:doc.status,version:doc.version,grandTotal:doc.grandTotal}});}
function approvedChecks(doc:Doc){
  const layout=oldLayout(doc);
  if(doc.division===BusinessDivision.LIFTS_ELEVATORS){
    if(!layout.engineeringReviewed)bad('Confirm technical/safety review before approval');
    if(!visibleQuoteSections(layout).some(s=>s.id==='safety'))bad('Include the reviewed safety specifications in the PDF');
  }
  if(layout.pricingMode!=='technical' && (!layout.includeTerms||!String(doc.termsAndConditions||'').trim()))bad('Include commercial terms before approval');
  if(layout.pricingMode!=='technical' && pricingOf(doc).grandTotal<=0)bad('Enter the correct commercial price before approval');
}
export const quotationRoutes=new Hono<{Bindings:WorkerEnv;Variables:AppVariables}>();
const read=[requireAuth,requirePermissions('quotations.read')] as const;
const write=[requireAuth,requirePermissions('quotations.write')] as const;
const approve=[requireAuth,requirePermissions('quotations.approve')] as const;
quotationRoutes.get('/quotations/company-profile',...read,async c=>{
  const row=await new WorkerDb(c.env).findOne(COLLECTIONS.SETTINGS,{key:'quotation-company'});
  const data=companySchema.safeParse(row?.profile);return ok(c,data.success?data.data:QUOTE_COMPANY);
});
quotationRoutes.put('/quotations/company-profile',requireAuth,requirePermissions('settings.payment.manage'),async c=>{
  const data=companySchema.safeParse(await c.req.json().catch(()=>null));if(!data.success)return fail(c,400,'Invalid company profile');
  const db=new WorkerDb(c.env);await db.updateOne(COLLECTIONS.SETTINGS,{key:'quotation-company'},{$set:{profile:data.data,updatedAt:new Date()}},true);
  return ok(c,data.data);
});
quotationRoutes.get('/quotations',...read,async c=>{
  const db=new WorkerDb(c.env);
  const {page,limit,skip,sort,searchRegex}=parseWorkerPagination(c,{defaultLimit:10,defaultSortBy:'createdAt',defaultSortOrder:'desc',allowedSortFields:['createdAt','updatedAt','quotationCode','title','grandTotal','status','validUntil']});
  const filter:Doc={division:{$in:quoteDivisions(c)}};for(const key of ['status','division']){const value=c.req.query(key)?.trim();if(value){if(key==='division')requireDivision(c,value);filter[key]=value;}}
  for(const key of ['customerId','projectId']){const value=c.req.query(key);if(value){const id=oid(value);if(!id)bad('Invalid filter');filter[key]=id;}}
  applySearchFilter(filter,searchRegex,['quotationCode','title','division','status']);
  const [rows,total]=await Promise.all([db.find(COLLECTIONS.QUOTATIONS,filter,{sort,skip,limit}),db.count(COLLECTIONS.QUOTATIONS,filter)]);
  const ids=rows.map(customerRef).filter((id):id is ObjectId=>!!id);
  const customers=ids.length?await db.find(COLLECTIONS.CUSTOMERS,{_id:{$in:ids}}):[];
  const byId=new Map(customers.map(c=>[String(c._id),c]));
  return paginatedOk(c,rows,total,page,limit,d=>responseDoc(d,byId.get(String(customerRef(d)))));
});
quotationRoutes.post('/quotations/preview-pdf',...write,async c=>{
  const p=await parse(c);const db=new WorkerDb(c.env);const customer=await resolveCustomer(db,p,c.get('user')!.userId,false);
  return pdf(c,pdfData({...makePayload(p,customer),quotationCode:'PREVIEW',version:1,createdAt:new Date()},customer,true));
});
quotationRoutes.post('/quotations',...write,async c=>{
  const p=await parse(c);const db=new WorkerDb(c.env),actor=c.get('user')!;
  if(p.newCustomer && !(actor.permissions.includes('customers.write')||actor.permissions.includes('*')||actor.role==='SUPER_ADMIN'))return fail(c,403,'Customer create permission required');
  // Do all validation before persisting a new customer.
  const customer=await resolveCustomer(db,p,actor.userId,true);
  const now=new Date(),id=new ObjectId();
  const doc={_id:id,...makePayload(p,customer),quotationCode:'DRAFT-'+String(id),version:1,isDraft:true,status:'DRAFT',createdBy:oid(actor.userId),createdAt:now,updatedAt:now,history:[]};
  await db.insertOne(COLLECTIONS.QUOTATIONS,doc);await log(c,db,'QUOTATION_CREATED',doc);
  return ok(c,responseDoc(doc,customer),201);
});
quotationRoutes.get('/quotations/:id/pdf',...read,async c=>{
  const db=new WorkerDb(c.env),doc=await getDoc(c,db,c.req.param('id'));
  const storage=doc.pdfStorage as {bucket:string;storageKey:string}|undefined;
  if(storage){
    const stored=await downloadFromSupabase(c.env,'private',storage.storageKey);
    if(!stored?.body)return fail(c,404,'Approved quotation PDF is missing from private storage');
    return new Response(stored.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="quotation.pdf"','Cache-Control':'private, no-store'}});
  }
  const snapshot=doc.approvedSnapshot as QuotationPdfData|undefined;
  if(snapshot)return pdf(c,snapshot);
  const ref=customerRef(doc);const customer=ref?await db.findOne(COLLECTIONS.CUSTOMERS,{_id:ref}):null;
  return pdf(c,pdfData(doc,customer, !['APPROVED','SENT','VIEWED','ACCEPTED','CONVERTED'].includes(String(doc.status))));
});
quotationRoutes.get('/quotations/:id',...read,async c=>{const db=new WorkerDb(c.env);return ok(c,await hydrated(db,await getDoc(c,db,c.req.param('id'))));});
quotationRoutes.patch('/quotations/:id',...write,async c=>{
  const db=new WorkerDb(c.env),doc=await getDoc(c,db,c.req.param('id'));
  if((doc.status||'DRAFT')!=='DRAFT'||doc.approvedSnapshot)return fail(c,409,'Only a draft may be edited; duplicate an approved quotation');
  const p=await parse(c);if(p.newCustomer)return fail(c,400,'Select an existing customer when editing');
  const customer=await resolveCustomer(db,p,c.get('user')!.userId,false);
  const next=await db.findOneAndUpdate(COLLECTIONS.QUOTATIONS,{_id:doc._id,status:doc.status||{$exists:false},updatedAt:doc.updatedAt},{$set:{...makePayload(p,customer),status:'DRAFT',updatedAt:new Date()},$inc:{version:1}});
  if(!next)return fail(c,409,'Quotation changed; reload and try again');
  await log(c,db,'QUOTATION_EDITED',next);return ok(c,await hydrated(db,next));
});
quotationRoutes.post('/quotations/:id/approve',...approve,async c=>{
  const db=new WorkerDb(c.env),doc=await getDoc(c,db,c.req.param('id'));
  if(doc.status!=='DRAFT'||doc.approvedSnapshot)return fail(c,409,'Only a draft may be approved');
  approvedChecks(doc);
  const ref=customerRef(doc);const customer=ref?await db.findOne(COLLECTIONS.CUSTOMERS,{_id:ref}):null;
  if(!customer)return fail(c,400,'Customer not found');
  // Atomic counter; a failed concurrency check can consume a number, never reuse it.
  const code=await nextUnusedCode(db,COLLECTIONS.QUOTATIONS,'quotationCode','QUO',LCW_ID_PREFIXES.QUOTATION),now=new Date();
  const snapshot=pdfData({...doc,quotationCode:code},customer,false);
  checkPdfCharacters(snapshot);
  const file=new File([renderQuotationPdf(snapshot)],code+'.pdf',{type:'application/pdf'});
  const pdfStorage=await uploadFileToSupabase(c.env,file,{bucket:'private',folder:'quotations/'+String(doc._id),allowedMimes:['application/pdf']});
  const next=await db.findOneAndUpdate(COLLECTIONS.QUOTATIONS,{_id:doc._id,status:'DRAFT',updatedAt:doc.updatedAt},{$set:{quotationCode:code,status:'APPROVED',isDraft:false,approvedAt:now,approvedBy:oid(c.get('user')!.userId),approvedSnapshot:snapshot,pdfStorage,updatedAt:now},$push:{history:{action:'APPROVED',version:doc.version,grandTotal:snapshot.grandTotal,recordedAt:now}}});
  if(!next){await deleteFromSupabase(c.env,'private',pdfStorage.storageKey).catch(()=>{});return fail(c,409,'Quotation changed; reload and try again');}
  await log(c,db,'QUOTATION_APPROVED',next);return ok(c,await hydrated(db,next));
});
for(const [action,permission,from,to] of [
  ['send','quotations.write',['APPROVED'],'SENT'],
  ['viewed','quotations.write',['SENT'],'VIEWED'],
  ['accept','quotations.approve',['SENT','VIEWED'],'ACCEPTED'],
  ['reject','quotations.approve',['DRAFT','APPROVED','SENT','VIEWED'],'REJECTED'],
  ['expire','quotations.write',['APPROVED','SENT','VIEWED'],'EXPIRED'],
] as const){
  quotationRoutes.post('/quotations/:id/'+action,requireAuth,requirePermissions(permission),async c=>{
    const db=new WorkerDb(c.env),doc=await getDoc(c,db,c.req.param('id'));
    if(!from.some(s=>s===doc.status))return fail(c,409,'Invalid quotation status for this action');
    const body=await c.req.json().catch(()=>({})) as Doc;
    if(action==='send'&&body.confirmed!==true)return fail(c,400,'Confirm PDF was actually sent to the customer');
    if(action==='reject'&&(typeof body.reason!=='string'||body.reason.trim().length<3||body.reason.length>500))return fail(c,400,'Enter rejection reason');
    const now=new Date();
    const next=await db.findOneAndUpdate(COLLECTIONS.QUOTATIONS,{_id:doc._id,status:doc.status,updatedAt:doc.updatedAt},{$set:{status:to,updatedAt:now,...(action==='send'?{sentAt:now}:action==='accept'?{acceptedAt:now}:action==='viewed'?{viewedAt:now}:action==='reject'?{rejectionReason:body.reason}:{})},$push:{history:{action:to,version:doc.version,grandTotal:pricingOf(doc).grandTotal,recordedAt:now}}});
    if(!next)return fail(c,409,'Quotation changed; reload and try again');await log(c,db,'QUOTATION_'+to,next);return ok(c,await hydrated(db,next));
  });
}
quotationRoutes.post('/quotations/:id/convert-to-project',requireAuth,requirePermissions('quotations.write','projects.write'),async c=>{
  const db=new WorkerDb(c.env),doc=await getDoc(c,db,c.req.param('id'));
  if(!['ACCEPTED','CONVERTED'].includes(String(doc.status)))return fail(c,409,'Customer acceptance is required');
  const ref=customerRef(doc);if(!ref)return fail(c,400,'Customer required');
  // Persist a deterministic project reference first. Retries cannot create a second project.
  const pid=oid(doc.projectId)||oid(doc._id)!;
  let project=await db.findOne(COLLECTIONS.PROJECTS,{_id:pid});
  if(!project){
    if(doc.projectId)return fail(c,404,'Linked project not found');
    const code=await nextUnusedCode(db,COLLECTIONS.PROJECTS,'projectCode','PRJ',LCW_ID_PREFIXES.PROJECT);
    await db.updateOne(COLLECTIONS.PROJECTS,{_id:pid},{$setOnInsert:{projectCode:code,customerId:ref,title:doc.title,division:doc.division,status:'PLANNED',progressPercent:0,createdBy:oid(c.get('user')!.userId),budget:pricingOf(doc).grandTotal,quotationId:doc._id,createdAt:new Date(),updatedAt:new Date()}},true);
    project=await db.findOne(COLLECTIONS.PROJECTS,{_id:pid});
  }
  if(!project||String(project.customerId)!==String(ref))return fail(c,409,'Project customer mismatch');
  const next=await db.findOneAndUpdate(COLLECTIONS.QUOTATIONS,{_id:doc._id,status:{$in:['ACCEPTED','CONVERTED']}},{$set:{projectId:pid,status:'CONVERTED',updatedAt:new Date()}});
  if(!next)return fail(c,409,'Quotation changed');await log(c,db,'QUOTATION_CONVERTED',next);return ok(c,{quotation:await hydrated(db,next),project:serializeDoc(project)});
});
