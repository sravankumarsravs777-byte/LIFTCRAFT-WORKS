import { EJSON, ObjectId } from 'bson';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import {
  BusinessDivision,
  PdfTemplateType,
  DOCUMENT_STUDIO_CATALOG,
  editableContractData,
  resolveDefaultDocumentTemplate,
  GstSupplyType,
  QuotationItemType,
  freshQuoteLayout,
  InvoiceStatus,
  JobPriority,
  JobType,
  LeadStatus,
  MaterialRequestStatus,
  PaymentMethod,
  ServiceCategory,
  TechnicianRegistrationStatus,
  UserRole,
  UserStatus,
  UserType,
  VerificationStatus,
  WebsiteContentStatus,
} from '@lcw/shared';
import { createApp } from '../src';
import { hashPasswordPbkdf2, signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

type Doc = Record<string, unknown>;

function readPath(obj: unknown, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      return cur.map((item) => readPath(item, parts.slice(parts.indexOf(part)).join('.')));
    }
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && !Array.isArray(right)) {
    return left.some((item) => sameValue(item, right));
  }
  if (left instanceof ObjectId || right instanceof ObjectId) {
    return String(left) === String(right);
  }
  if (left instanceof Date || right instanceof Date) {
    return new Date(left as Date).getTime() === new Date(right as Date).getTime();
  }
  return left === right;
}

function compareComparable(left: unknown, right: unknown): number {
  if (left instanceof Date || right instanceof Date) {
    return new Date(left as Date).getTime() - new Date(right as Date).getTime();
  }
  return Number(left) - Number(right);
}

function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, expected]) => {
    if (key === '$or') {
      return (expected as Doc[]).some((candidate) => matches(doc, candidate));
    }
    if (key === '$and') {
      return (expected as Doc[]).every((candidate) => matches(doc, candidate));
    }
    const actual = key.includes('.') ? readPath(doc, key) : doc[key];
    if (expected instanceof RegExp) {
      return expected.test(String(actual ?? ''));
    }
    if (
      expected &&
      typeof expected === 'object' &&
      !(expected instanceof ObjectId) &&
      !(expected instanceof Date)
    ) {
      const operator = expected as Record<string, unknown>;
      if ('$in' in operator) {
        return (operator.$in as unknown[]).some((item) => sameValue(actual, item));
      }
      if ('$nin' in operator) {
        return !(operator.$nin as unknown[]).some((item) => sameValue(actual, item));
      }
      if ('$ne' in operator) {
        return !sameValue(actual, operator.$ne);
      }
      if ('$exists' in operator) {
        return Boolean(operator.$exists) ? actual !== undefined : actual === undefined;
      }
      if ('$gt' in operator) {
        return compareComparable(actual, operator.$gt) > 0;
      }
      if ('$gte' in operator) {
        return compareComparable(actual, operator.$gte) >= 0;
      }
      if ('$lt' in operator) {
        return compareComparable(actual, operator.$lt) < 0;
      }
      if ('$lte' in operator) {
        return compareComparable(actual, operator.$lte) <= 0;
      }
      if ('$regex' in operator) {
        const pattern = String(operator.$regex);
        const flags = typeof operator.$options === 'string' ? operator.$options : '';
        return new RegExp(pattern, flags).test(String(actual ?? ''));
      }
    }
    return sameValue(actual, expected);
  });
}

function applyUpdate(doc: Doc, update: Doc, isInsert = false): void {
  const set = (update.$set || {}) as Doc;
  const setOnInsert = (update.$setOnInsert || {}) as Doc;
  const unset = (update.$unset || {}) as Doc;
  const inc = (update.$inc || {}) as Doc;
  const push = (update.$push || {}) as Doc;
  const addToSet = (update.$addToSet || {}) as Doc;

  if (isInsert) {
    Object.assign(doc, setOnInsert);
  }
  Object.assign(doc, set);
  for (const key of Object.keys(unset)) delete doc[key];
  for (const [key, delta] of Object.entries(inc)) {
    doc[key] = Number(doc[key] || 0) + Number(delta);
  }
  for (const [key, value] of Object.entries(push)) {
    const existing = Array.isArray(doc[key]) ? doc[key] : [];
    if (value && typeof value === 'object' && '$each' in value) {
      const operator = value as { $each: unknown[]; $slice?: number };
      const next = [...existing, ...operator.$each];
      doc[key] = typeof operator.$slice === 'number' ? next.slice(operator.$slice) : next;
    } else {
      doc[key] = [...existing, value];
    }
  }
  for (const [key, value] of Object.entries(addToSet)) {
    const existing = Array.isArray(doc[key]) ? [...doc[key]] : [];
    const additions =
      value && typeof value === 'object' && '$each' in value
        ? (value as { $each: unknown[] }).$each
        : [value];
    for (const item of additions) {
      if (!existing.some((cur) => sameValue(cur, item))) {
        existing.push(item);
      }
    }
    doc[key] = existing;
  }
}

function sortRows(rows: Doc[], sortSpec?: Record<string, 1 | -1>): Doc[] {
  if (!sortSpec || Object.keys(sortSpec).length === 0) return rows;
  const entries = Object.entries(sortSpec);
  return [...rows].sort((a, b) => {
    for (const [field, dir] of entries) {
      const av = a[field];
      const bv = b[field];
      if (av === bv) continue;
      if (av instanceof Date || bv instanceof Date) {
        const diff =
          new Date((av as Date) || 0).getTime() - new Date((bv as Date) || 0).getTime();
        if (diff !== 0) return diff * dir;
      } else if (typeof av === 'number' && typeof bv === 'number') {
        if (av !== bv) return (av - bv) * dir;
      } else {
        const cmp = String(av || '').localeCompare(String(bv || ''));
        if (cmp !== 0) return cmp * dir;
      }
    }
    return 0;
  });
}

class InMemoryMongoPool {
  readonly collections = new Map<string, Doc[]>();
  readonly counters = new Map<string, number>();

  constructor(initial: Record<string, Doc[]> = {}) {
    for (const [name, docs] of Object.entries(initial)) {
      this.collections.set(name, docs);
    }
  }

  checkRateLimit = vi.fn().mockResolvedValue({
    allowed: true,
    remaining: 99,
    resetAt: Date.now() + 60_000,
  });

  ensureTechnicianOnboardingIndexes = vi.fn().mockResolvedValue(undefined);

  find = vi.fn(
    async (
      collection: string,
      filterJson?: string,
      options?: { sort?: Record<string, 1 | -1>; skip?: number; limit?: number },
    ) => {
      const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
      let rows = (this.collections.get(collection) || []).filter((doc) =>
        matches(doc, filter),
      );
      rows = sortRows(rows, options?.sort);
      const skip = options?.skip || 0;
      const limit = options?.limit || rows.length;
      return EJSON.stringify(rows.slice(skip, skip + limit));
    },
  );

  findOne = vi.fn(
    async (
      collection: string,
      filterJson: string,
      options?: { sort?: Record<string, 1 | -1> },
    ) => {
      const filter = EJSON.parse(filterJson) as Doc;
      let rows = (this.collections.get(collection) || []).filter((doc) =>
        matches(doc, filter),
      );
      rows = sortRows(rows, options?.sort);
      return rows[0] ? EJSON.stringify(rows[0]) : null;
    },
  );

  count = vi.fn(async (collection: string, filterJson?: string) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    return (this.collections.get(collection) || []).filter((doc) =>
      matches(doc, filter),
    ).length;
  });

  insertOne = vi.fn(async (collection: string, docJson: string) => {
    const doc = EJSON.parse(docJson) as Doc;
    const insertedId = (doc._id as ObjectId) || new ObjectId();
    doc._id = insertedId;
    const rows = this.collections.get(collection) || [];
    rows.push(doc);
    this.collections.set(collection, rows);
    return EJSON.stringify({ insertedId, acknowledged: true });
  });

  updateOne = vi.fn(
    async (
      collection: string,
      filterJson: string,
      updateJson: string,
      upsert: boolean | { upsert?: boolean } = false,
    ) => {
      const isUpsert = typeof upsert === 'boolean' ? upsert : Boolean(upsert?.upsert);
      const filter = EJSON.parse(filterJson) as Doc;
      const update = EJSON.parse(updateJson) as Doc;
      const rows = this.collections.get(collection) || [];
      let doc = rows.find((item) => matches(item, filter));
      if (!doc) {
        if (!isUpsert) {
          return { matchedCount: 0, modifiedCount: 0 };
        }
        doc = { _id: new ObjectId() };
        for (const [k, v] of Object.entries(filter)) {
          if (!k.startsWith('$') && (typeof v !== 'object' || v instanceof ObjectId || v instanceof Date)) {
            doc[k] = v;
          }
        }
        applyUpdate(doc, update, true);
        rows.push(doc);
        this.collections.set(collection, rows);
        return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
      }
      applyUpdate(doc, update, false);
      return { matchedCount: 1, modifiedCount: 1 };
    },
  );

  findOneAndUpdate = vi.fn(
    async (
      collection: string,
      filterJson: string,
      updateJson: string,
      upsert: boolean | { upsert?: boolean } = false,
    ) => {
      const isUpsert = typeof upsert === 'boolean' ? upsert : Boolean(upsert?.upsert);
      const filter = EJSON.parse(filterJson) as Doc;
      const update = EJSON.parse(updateJson) as Doc;
      const rows = this.collections.get(collection) || [];
      let doc = rows.find((item) => matches(item, filter));
      if (!doc) {
        if (!isUpsert) return null;
        doc = { _id: new ObjectId() };
        for (const [k, v] of Object.entries(filter)) {
          if (!k.startsWith('$') && (typeof v !== 'object' || v instanceof ObjectId || v instanceof Date)) {
            doc[k] = v;
          }
        }
        applyUpdate(doc, update, true);
        rows.push(doc);
        this.collections.set(collection, rows);
        return EJSON.stringify(doc);
      }
      applyUpdate(doc, update, false);
      return EJSON.stringify(doc);
    },
  );

  updateMany = vi.fn(
    async (collection: string, filterJson: string, updateJson: string) => {
      const filter = EJSON.parse(filterJson) as Doc;
      const update = EJSON.parse(updateJson) as Doc;
      const rows = (this.collections.get(collection) || []).filter((item) =>
        matches(item, filter),
      );
      for (const doc of rows) {
        applyUpdate(doc, update, false);
      }
      return { matchedCount: rows.length, modifiedCount: rows.length };
    },
  );

  deleteOne = vi.fn(async (collection: string, filterJson: string) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const rows = this.collections.get(collection) || [];
    const idx = rows.findIndex((item) => matches(item, filter));
    if (idx === -1) return { deletedCount: 0 };
    rows.splice(idx, 1);
    return { deletedCount: 1 };
  });

  nextCode = vi.fn(async (key: string, prefix: string) => {
    const next = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, next);
    return `${prefix}-${String(next).padStart(4, '0')}`;
  });
}

class InMemorySupabaseStore {
  readonly objects = new Map<string, { data: Uint8Array; contentType: string }>();

  installFetchStub(): void {
    const store = this;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : input.toString();
        const url = new URL(urlStr);
        const method = (init?.method || 'GET').toUpperCase();

        // Supabase Storage REST API mock
        if (url.hostname === 'mock.supabase.co' && url.pathname.startsWith('/storage/v1/object')) {
          const auth = new Headers(init?.headers || {}).get('Authorization') || '';
          if (auth !== 'Bearer sb_secret_test_valid_mock_key_123456') {
            return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 403 });
          }

          if (method === 'POST' && url.pathname.startsWith('/storage/v1/object/sign/')) {
            const rest = url.pathname.slice('/storage/v1/object/sign/'.length);
            const slash = rest.indexOf('/');
            const bucket = decodeURIComponent(rest.slice(0, slash));
            const key = decodeURIComponent(rest.slice(slash + 1));
            if (!store.objects.has(`${bucket}:${key}`)) {
              return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
            }
            return new Response(
              JSON.stringify({
                signedURL: `/object/sign/${bucket}/${key}?token=mock-sig`,
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            );
          }

          if (method === 'POST' && url.pathname.startsWith('/storage/v1/object/')) {
            const rest = url.pathname.slice('/storage/v1/object/'.length);
            const slash = rest.indexOf('/');
            const bucket = decodeURIComponent(rest.slice(0, slash));
            const key = decodeURIComponent(rest.slice(slash + 1));
            const body =
              init?.body instanceof Uint8Array
                ? init.body
                : new Uint8Array(await new Response(init?.body as BodyInit).arrayBuffer());
            const contentType =
              new Headers(init?.headers || {}).get('Content-Type') || 'application/octet-stream';
            store.objects.set(`${bucket}:${key}`, { data: body, contentType });
            return new Response(JSON.stringify({ Key: `${bucket}/${key}` }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }

          if (method === 'GET' && url.pathname.startsWith('/storage/v1/object/authenticated/')) {
            const rest = url.pathname.slice('/storage/v1/object/authenticated/'.length);
            const slash = rest.indexOf('/');
            const bucket = decodeURIComponent(rest.slice(0, slash));
            const key = decodeURIComponent(rest.slice(slash + 1));
            const item = store.objects.get(`${bucket}:${key}`);
            if (!item) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
            return new Response(Buffer.from(item.data), {
              status: 200,
              headers: { 'Content-Type': item.contentType },
            });
          }

          if (method === 'GET' && url.pathname.startsWith('/storage/v1/object/public/')) {
            const rest = url.pathname.slice('/storage/v1/object/public/'.length);
            const slash = rest.indexOf('/');
            const bucket = decodeURIComponent(rest.slice(0, slash));
            const key = decodeURIComponent(rest.slice(slash + 1));
            const item = store.objects.get(`${bucket}:${key}`);
            if (!item) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404 });
            return new Response(Buffer.from(item.data), {
              status: 200,
              headers: { 'Content-Type': item.contentType },
            });
          }

          if (method === 'DELETE' && url.pathname.startsWith('/storage/v1/object/')) {
            const bucket = decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
            const body = JSON.parse(String(init?.body || '{}')) as { prefixes?: string[] };
            for (const p of body.prefixes || []) {
              store.objects.delete(`${bucket}:${p}`);
            }
            return new Response(JSON.stringify({ deleted: body.prefixes || [] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
        }

        return new Response('Not Found', { status: 404 });
      }),
    );
  }
}

function makeEnv(
  pool: InMemoryMongoPool,
  opts: { withSupabase?: boolean; nodeEnv?: string; extra?: Partial<WorkerEnv> } = {},
): WorkerEnv {
  return {
    NODE_ENV: opts.nodeEnv || 'test',
    MONGODB_URI: 'mongodb://test',
    MONGODB_DB_NAME: 'lcw_staging',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    KYC_ENCRYPTION_KEY: 'c'.repeat(64),
    CORS_ORIGINS: 'https://staging.lcw-crm.pages.dev,https://staging.lcw-website.pages.dev',
    WEBSITE_URL: 'https://staging.lcw-website.pages.dev',
    SUPABASE_PUBLIC_BUCKET: 'lcw-public-media',
    SUPABASE_PRIVATE_BUCKET: 'lcw-private-documents',
    MONGO_POOL: {
      idFromName: vi.fn(() => 'pool'),
      get: vi.fn(() => pool),
    } as unknown as WorkerEnv['MONGO_POOL'],
    ...(opts.withSupabase
      ? {
          SUPABASE_URL: 'https://mock.supabase.co',
          SUPABASE_SECRET_KEY: 'sb_secret_test_valid_mock_key_123456',
        }
      : {}),
    ...opts.extra,
  };
}

async function seedAdminUser(pool: InMemoryMongoPool): Promise<{
  token: string;
  adminId: ObjectId;
  techRoleId: ObjectId;
}> {
  const superRoleId = new ObjectId();
  const techRoleId = new ObjectId();
  const adminId = new ObjectId();
  pool.collections.set('roles', [
    { _id: superRoleId, name: UserRole.SUPER_ADMIN, permissionKeys: ['*'] },
    { _id: techRoleId, name: UserRole.TECHNICIAN, permissionKeys: [] },
  ]);
  const passwordHash = await hashPasswordPbkdf2('AdminPass@1234');
  pool.collections.set('users', [
    {
      _id: adminId,
      employeeCode: 'LCW-EMP-0001',
      fullName: 'Sravan Admin',
      mobile: '9999999999',
      email: 'admin@liftcraftworks.in',
      userType: UserType.CRM_STAFF,
      roleId: superRoleId,
      department: 'Executive',
      status: UserStatus.ACTIVE,
      passwordHash,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);

  const token = await signJwtHs256(
    {
      sub: String(adminId),
      userType: UserType.CRM_STAFF,
      role: UserRole.SUPER_ADMIN,
      permissions: ['*'],
      type: 'access',
    },
    'a'.repeat(64),
    3600,
  );
  return { token, adminId, techRoleId };
}

describe('LCW Worker End-to-End Integration Audit Suite', () => {
  let app: ReturnType<typeof createApp>;
  let supaStore: InMemorySupabaseStore;

  beforeEach(() => {
    app = createApp();
    supaStore = new InMemorySupabaseStore();
    supaStore.installFetchStub();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });


  it('Document Studio: department templates, draft edit, authorization, archive, revisions, audit and PDF access', async () => {
    const pool=new InMemoryMongoPool(),{token}=await seedAdminUser(pool),env=makeEnv(pool,{withSupabase:true});
    const call=(path:string,method='GET',body?:unknown,access=token)=>app.request('https://api.test/api/v1/document-studio'+path,{method,headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})},env);
    const div=BusinessDivision.LIFTS_ELEVATORS;
    expect(DOCUMENT_STUDIO_CATALOG.length).toBeGreaterThanOrEqual(46);
    for(const d of Object.values(BusinessDivision)){const fields=resolveDefaultDocumentTemplate(PdfTemplateType.QUOTATION,d).optionalFields.map(f=>f.key);expect(fields).toContain(d===div?'liftCapacity':d===BusinessDivision.CCTV_SECURITY?'cameraType':'electricalLoad');}
    const payload={templateType:PdfTemplateType.QUOTATION,division:div,title:'Studio test quotation',referenceCode:'TEST',partySnapshot:{name:'Demo recipient'},projectSnapshot:{projectName:'Demo site'},fieldValues:{liftCapacity:'6 persons'},items:[{description:'Supply',quantity:1,unitPrice:10000}],gstRatePercent:18,terms:['Test terms']};
    const preview=await call('/preview-pdf','POST',payload);expect(preview.status).toBe(200);expect(await preview.text()).toContain('DRAFT-PREVIEW');expect(pool.collections.get('studioDocuments')||[]).toHaveLength(0);
    const created=await call('/documents','POST',payload);expect(created.status).toBe(201);const doc=(await created.json() as {data:{_id:string;documentNumber:string;editVersion:number}}).data, path='/documents/'+doc._id;
    expect(doc.documentNumber).toMatch(/^LCW-DOC-QUO/);
    expect((await call(path+'/issue','POST',{})).status).toBe(409);
    expect((await call(path+'/pdf?mode=email')).status).toBe(409);
    expect((await call(path,'PATCH',{...payload,title:'Updated draft',editVersion:doc.editVersion})).status).toBe(200);
    expect((await call(path,'PATCH',{...payload,editVersion:doc.editVersion})).status).toBe(409);
    const approved=await call(path+'/approve','POST',{});expect(approved.status,await approved.clone().text()).toBe(200);
    expect((await call(path+'/approve','POST',{})).status).toBe(409);
    const issued=await call(path+'/issue','POST',{});expect(issued.status,await issued.clone().text()).toBe(200);
    const pdf=await call(path+'/pdf?mode=download');expect(pdf.status).toBe(200);const issuedBytes=await pdf.text();expect(issuedBytes).toContain(doc.documentNumber);expect(issuedBytes).toContain('Authorized signatory: Sravan Admin');
    const duplicate=await call(path+'/duplicate','POST',{});expect(duplicate.status,await duplicate.clone().text()).toBe(201);
    const rev=await call(path+'/revise','POST',{});expect(rev.status,await rev.clone().text()).toBe(201);const revision=(await rev.json() as {data:{revisionNumber:number;status:string;documentNumber:string}}).data;expect(revision.revisionNumber).toBe(2);expect(revision.status).toBe('DRAFT');expect(revision.documentNumber).not.toBe(doc.documentNumber);
    expect(await (await call(path+'/pdf?mode=download')).text()).toBe(issuedBytes);
    const staffRole=new ObjectId(),staffId=new ObjectId();
    pool.collections.get('roles')!.push({_id:staffRole,name:'EMPLOYEE',permissionKeys:['quotations.read','quotations.write']});
    pool.collections.get('users')!.push({_id:staffId,fullName:'CCTV staff',mobile:'9000000001',userType:UserType.CRM_STAFF,department:'CCTV',roleId:staffRole,status:UserStatus.ACTIVE});
    const scoped=await signJwtHs256({sub:String(staffId),userType:UserType.CRM_STAFF},'a'.repeat(64),3600);
    expect((await call(path,'GET',undefined,scoped)).status).toBe(403);
    expect((await call(path+'/pdf','GET',undefined,scoped)).status).toBe(403);
    expect((await call(path+'/cancel','POST',{reason:'Unauthorized'},scoped)).status).toBe(403);
    const list=await call('/documents','GET',undefined,scoped);expect(list.status).toBe(200);expect((await list.json() as {data:{data:unknown[]}}).data.data).toHaveLength(0);
    expect((await call(path+'/cancel','POST',{reason:'Test cancelled'})).status).toBe(200);
    expect((await call(path+'/pdf?mode=email')).status).toBe(409);
    expect(pool.collections.get('auditLogs')?.some(r=>r.action==='STUDIO_ISSUED')).toBe(true);
    expect(pool.collections.get('invoices')||[]).toHaveLength(0);
  });

  it('Works contracts: three department PDFs, canonical data, bounded fields, issued archive', async()=>{
    const pool=new InMemoryMongoPool(),{token}=await seedAdminUser(pool),env=makeEnv(pool,{withSupabase:true});
    const call=(path:string,method='GET',body?:unknown)=>app.request('https://api.test/api/v1/document-studio'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})},env);
    for(const division of [BusinessDivision.LIFTS_ELEVATORS,BusinessDivision.CCTV_SECURITY,BusinessDivision.ELECTRICAL]){
      const contractData=editableContractData(division);
      const project=contractData.projectDetails as Record<string,unknown>;
      if(division===BusinessDivision.LIFTS_ELEVATORS){Object.assign(project,{elevatorCategory:'Passenger Lift',numberOfElevators:'1'});Object.assign(contractData.annexureA as object,{capacity:'408 kg'});}
      else if(division===BusinessDivision.CCTV_SECURITY){Object.assign(project,{systemType:'IP CCTV'});Object.assign(contractData.technicalSpecs as object,{cameraQuantity:'8',cameraTechnology:'IP'});}
      else {Object.assign(project,{workCategory:'New Installation'});Object.assign(contractData.technicalSpecs as object,{supplyType:'Three Phase',connectedLoad:'15 kW'});}
      const payload={templateType:PdfTemplateType.AGREEMENT,division,title:'Department contract',referenceCode:'Quotation 001',partySnapshot:{name:'Contract Recipient'},projectSnapshot:{projectName:'Sample project',projectLocation:'Hyderabad'},items:[{description:'Supply',quantity:1,unitPrice:510000}],gstRatePercent:0,terms:['Project-specific term'],contractData};
      const forged=await call('/documents','POST',{...payload,contractData:{...contractData,agreementCode:'FORGED'}});
      expect(forged.status).toBe(400);
      const created=await call('/documents','POST',payload);expect(created.status,await created.clone().text()).toBe(201);
      const doc=(await created.json() as {data:{_id:string;documentNumber:string}}).data,path='/documents/'+doc._id;
      expect(doc.documentNumber).toMatch(/^LCW\/(CCTV\/|ELEC\/)?WCA\/\d{4}\/\d+$/);
      const draft=await call(path+'/pdf');expect(draft.status,await draft.clone().text()).toBe(200);
      const text=await draft.text();expect(text).toContain('%PDF-1.4');expect(text).toContain(doc.documentNumber);expect(text).toContain('Contract Recipient');expect(text).toContain('5,10,000.00');expect(text).toContain('/GSWatermark');expect(text).toContain('Project-specific term');expect(text.indexOf('Project-specific term')).toBeLessThan(text.indexOf(division===BusinessDivision.LIFTS_ELEVATORS?'FINAL DECLARATION':'FINAL ACCEPTANCE'));
      const approved=await call(path+'/approve','POST',{});expect(approved.status,await approved.clone().text()).toBe(200);
      const issued=await call(path+'/issue','POST',{});expect(issued.status,await issued.clone().text()).toBe(200);
      const pdf=await call(path+'/pdf?mode=download');expect(pdf.status).toBe(200);expect(await pdf.text()).toContain('ISSUED');
    }
  });

  it('Website public enquiry + Supabase upload -> CRM lead listing, signed attachment & customer conversion (with 503 when unconfigured)', async () => {
    const pool = new InMemoryMongoPool();
    const { token } = await seedAdminUser(pool);

    // 1. Unconfigured Supabase Storage must fail closed with 503
    const jpegBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    ]);
    const formUnbound = new FormData();
    formUnbound.append('file', new File([jpegBytes], 'site.jpg', { type: 'image/jpeg' }));
    const failUpload = await app.request(
      'https://api.test/api/v1/public/uploads/enquiry-image',
      { method: 'POST', body: formUnbound },
      makeEnv(pool, { withSupabase: false }),
    );
    expect(failUpload.status).toBe(503);

    // 2. Configured Supabase Storage uploads site photo cleanly to private bucket
    const envWithSupa = makeEnv(pool, { withSupabase: true });
    const formBound = new FormData();
    formBound.append('file', new File([jpegBytes], 'site.jpg', { type: 'image/jpeg' }));
    const okUpload = await app.request(
      'https://api.test/api/v1/public/uploads/enquiry-image',
      { method: 'POST', body: formBound },
      envWithSupa,
    );
    expect(okUpload.status).toBe(201);
    const uploadJson = (await okUpload.json()) as { data: { bucket: string; storageKey: string } };
    expect(uploadJson.data.bucket).toBe('lcw-private-documents');
    expect(uploadJson.data.storageKey).toBeTruthy();

    // 3. Submit website enquiry
    const submitRes = await app.request(
      'https://api.test/api/v1/public/enquiries',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: 'Anil Sharma',
          mobile: '9876543211',
          email: 'anil@example.com',
          serviceCategory: ServiceCategory.PASSENGER_ELEVATOR,
          location: 'Hyderabad',
          projectDescription: 'G+5 commercial building elevator installation',
          attachmentKeys: [uploadJson.data.storageKey],
          consentAccepted: true,
        }),
      },
      envWithSupa,
    );
    expect(submitRes.status).toBe(201);
    const enqBody = (await submitRes.json()) as { data: { id: string; enquiryCode: string } };
    expect(enqBody.data.enquiryCode).toBe('LCW-ENQ-0001');

    // CRM can obtain signed URL for enquiry site photo and fetch binary
    const enqSignedRes = await app.request(
      `https://api.test/api/v1/enquiries/${enqBody.data.id}/attachments/signed-url?storageKey=${encodeURIComponent(uploadJson.data.storageKey)}`,
      { headers: { Authorization: `Bearer ${token}` } },
      envWithSupa,
    );
    expect(enqSignedRes.status).toBe(200);
    const enqSignedJson = (await enqSignedRes.json()) as { data: { signedPath: string } };
    const enqImgFetch = await app.request(`https://api.test${enqSignedJson.data.signedPath}`, {}, envWithSupa);
    expect(enqImgFetch.status).toBe(200);

    // 4. CRM converts enquiry -> customer created & enquiry marked CONVERTED
    const convertRes = await app.request(
      `https://api.test/api/v1/enquiries/${enqBody.data.id}/convert`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      envWithSupa,
    );
    expect(convertRes.status).toBe(201);
    const convertJson = (await convertRes.json()) as {
      data: { enquiry: { leadStatus: string; convertedCustomerId: string }; customer: { customerCode: string } };
    };
    expect(convertJson.data.enquiry.leadStatus).toBe(LeadStatus.CONVERTED);
    expect(convertJson.data.customer.customerCode).toBe('LCW-CUS-0001');
  });

  it('Technician Register with PIN -> CRM Approve -> Login -> CRM Reset PIN -> KYC Approval -> Offline Sync -> Attendance & Deactivation', async () => {
    const pool = new InMemoryMongoPool();
    const { token: adminToken } = await seedAdminUser(pool);
    const env = makeEnv(pool, { withSupabase: true, nodeEnv: 'test' });

    // 1. Submit three synthetic image files and the matching PIN pair.
    const form = new FormData();
    const initialPin = '638407';
    form.append('details', JSON.stringify({
      fullName:'Kiran Reddy', mobile:'9502326793', email:'kiran@example.com', address:'Madhapur, Hyderabad',
      experienceYears:4, skills:['Elevator AMC','CCTV'], preferredDepartment:'Lifts & Elevators',consentAccepted:true,
      pin:initialPin,confirmPin:initialPin,
    }));
    form.append('identityType','PASSPORT');
    const jpeg = new Uint8Array([0xff,0xd8,0xff,0xe0,0,0x10,0x4a,0x46,0x49,0x46,0,1,0,0xff,0xd9]);
    for (const slot of ['PROFILE_PHOTO','IDENTITY_FRONT','IDENTITY_BACK']) form.append(slot,new File([jpeg],slot+'.jpg',{type:'image/jpeg'}));
    const regRes=await app.request('https://api.test/api/v1/auth/technician/register',{method:'POST',body:form},env);
    expect(regRes.status).toBe(201);
    const regJson=await regRes.json() as {data:{deviceSecret:string;request:{_id:string;requestCode:string;status:string;pinRegistered:boolean;documents:unknown[]}}};
    expect(regJson.data.request.requestCode).toBe('LCW-REG-0001');
    expect(regJson.data.request.status).toBe(TechnicianRegistrationStatus.PENDING_APPROVAL);
    expect(regJson.data.request.pinRegistered).toBe(true);
    expect(regJson.data.request.documents).toHaveLength(3);
    expect(JSON.stringify(regJson.data.request)).not.toContain('registrationPinHash');
    const initialSecret=regJson.data.deviceSecret;
    const login=(pin:string, pinDeviceSecret:string)=>app.request('https://api.test/api/v1/auth/technician/login',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mobile:'9502326793',pin,pinDeviceSecret})
    },env);
    expect((await login(initialPin,initialSecret)).status).toBe(401);

    // 2. Approval enables PIN login without an invitation.
    const approveRes=await app.request(`https://api.test/api/v1/technician-registration-requests/${regJson.data.request._id}/approve`,{
      method:'POST',headers:{Authorization:`Bearer ${adminToken}`,'Content-Type':'application/json'},body:'{}'
    },env);
    expect(approveRes.status).toBe(201);
    const approveJson=await approveRes.json() as {data:{technicianId:string;pinReady:boolean;setupUrl?:string}};
    const techId=approveJson.data.technicianId;
    expect(approveJson.data.pinReady).toBe(true);
    expect(approveJson.data.setupUrl).toBeUndefined();
    const signIn=await login(initialPin,initialSecret);
    expect(signIn.status).toBe(201);
    const originalToken=(await signIn.json() as {data:{accessToken:string}}).data.accessToken;

    // 3. Authorized CRM reset revokes existing sessions and device PIN.
    const reset=await app.request(`https://api.test/api/v1/technicians/${techId}/setup-invitation`,{method:'POST',headers:{Authorization:`Bearer ${adminToken}`}},env);
    expect(reset.status).toBe(201);
    const setupToken=new URL((await reset.json() as {data:{setupUrl:string}}).data.setupUrl).searchParams.get('token')!;
    expect([401,403]).toContain((await login(initialPin,initialSecret)).status);
    expect([401,403]).toContain((await app.request('https://api.test/api/v1/auth/me',{headers:{Authorization:`Bearer ${originalToken}`}},env)).status);
    const newPin='482731';
    const postSetup=(pin:string)=>app.request('https://api.test/api/v1/auth/technician/setup-pin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:setupToken,pin})},env);
    expect((await postSetup('123')).status).toBe(400);
    const newSetup=await postSetup(newPin);
    expect(newSetup.status).toBe(201);
    const newDeviceSecret=(await newSetup.json() as {data:{deviceSecret:string}}).data.deviceSecret;
    expect((await postSetup(newPin)).status).toBe(400);
    const loginRes=await login(newPin,newDeviceSecret);
    expect(loginRes.status).toBe(201);
    const techToken=(await loginRes.json() as {data:{accessToken:string}}).data.accessToken;
    const dossier=await app.request(`https://api.test/api/v1/technicians/${techId}/registration`,{headers:{Authorization:`Bearer ${adminToken}`}},env);
    expect(dossier.status).toBe(200);
    const dossierJson=await dossier.json() as {data:{pinStatus:string;request:{documents:unknown[]}}};
    expect(dossierJson.data.pinStatus).toBe('Enrolled');
    expect(dossierJson.data.request.documents).toHaveLength(3);
    expect(JSON.stringify(dossierJson)).not.toContain(newDeviceSecret);

    // 6. Technician KYC photo & document upload -> Admin pending review -> Signed URL -> Verify
    const statusRes = await app.request(
      'https://api.test/api/v1/verification/my-status',
      { headers: { Authorization: `Bearer ${techToken}` } },
      env,
    );
    expect(statusRes.status).toBe(200);

    const kycPdfBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x45, 0x4f, 0x46, 0x0a, 0x00, 0x00,
    ]);
    const kycForm = new FormData();
    kycForm.append('documentCategory', 'IDENTITY_PROOF');
    kycForm.append('documentType', 'AADHAAR');
    kycForm.append('file', new File([kycPdfBytes], 'kyc.pdf', { type: 'application/pdf' }));
    const kycUploadRes = await app.request(
      'https://api.test/api/v1/verification/documents',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${techToken}` },
        body: kycForm,
      },
      env,
    );
    expect(kycUploadRes.status).toBe(201);
    const kycDocJson = (await kycUploadRes.json()) as { data: { id: string } };

    const pendingRes = await app.request(
      'https://api.test/api/v1/verification/pending',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(pendingRes.status).toBe(200);

    const signedUrlRes = await app.request(
      `https://api.test/api/v1/verification/documents/${kycDocJson.data.id}/signed-url`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(signedUrlRes.status).toBe(200);
    const signedUrlJson = (await signedUrlRes.json()) as { data: { signedPath: string } };
    const fetchSigned = await app.request(`https://api.test${signedUrlJson.data.signedPath}`, {}, env);
    expect(fetchSigned.status).toBe(200);

    const verifyDecisionRes = await app.request(
      `https://api.test/api/v1/verification/${techId}/decision`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status: VerificationStatus.VERIFIED, remarks: 'KYC ok' }),
      },
      env,
    );
    expect(verifyDecisionRes.status).toBe(201);

    // 7. Create customer, project, site, material, job, assign technician
    const custRes = await app.request(
      'https://api.test/api/v1/customers',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Apollo Heights Society',
          primaryMobile: '9888888888',
          billingAddress: 'Banjara Hills, Hyderabad',
        }),
      },
      env,
    );
    expect(custRes.status).toBe(201);
    const cust = ((await custRes.json()) as { data: { _id: string } }).data;

    const projRes = await app.request(
      'https://api.test/api/v1/projects',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: cust._id,
          title: 'Apollo Lift Modernization',
          division: BusinessDivision.LIFTS_ELEVATORS,
        }),
      },
      env,
    );
    expect(projRes.status).toBe(201);
    const proj = ((await projRes.json()) as { data: { _id: string } }).data;

    const siteRes = await app.request(
      `https://api.test/api/v1/projects/${proj._id}/sites`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteName: 'Block A Shaft',
          registeredAddress: 'Road No 12, Banjara Hills',
          registeredCoordinates: { lat: 17.4126, lng: 78.4398 },
        }),
      },
      env,
    );
    expect(siteRes.status).toBe(201);
    const site = ((await siteRes.json()) as { data: { _id: string } }).data;

    const matRes = await app.request(
      'https://api.test/api/v1/materials',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sku: 'LCW-CAB-10',
          name: 'Steel Hoist Cable',
          unit: 'meters',
          initialStock: 20,
          reorderLevel: 5,
        }),
      },
      env,
    );
    expect(matRes.status).toBe(201);
    const mat = ((await matRes.json()) as { data: { _id: string } }).data;

    const jobRes = await app.request(
      'https://api.test/api/v1/jobs',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteId: site._id,
          title: 'Install traction motor & cable',
          division: BusinessDivision.LIFTS_ELEVATORS,
          priority: JobPriority.HIGH,
          jobType: JobType.INSTALLATION,
        }),
      },
      env,
    );
    expect(jobRes.status).toBe(201);
    const job = ((await jobRes.json()) as { data: { _id: string } }).data;

    const assignRes = await app.request(
      `https://api.test/api/v1/jobs/${job._id}/assign`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ technicianIds: [techId] }),
      },
      env,
    );
    expect(assignRes.status).toBe(201);

    // 8. Android Sync Pull gets populated site & project details + assignment notification
    const pullRes = await app.request(
      'https://api.test/api/v1/sync/pull',
      { headers: { Authorization: `Bearer ${techToken}` } },
      env,
    );
    expect(pullRes.status).toBe(200);
    const pullJson = (await pullRes.json()) as {
      data: {
        jobs: Array<{
          siteId: { siteName: string; siteCode: string };
          projectId: { title: string; projectCode: string };
        }>;
        notifications: Array<{ isRead: boolean }>;
      };
    };
    expect(pullJson.data.jobs).toHaveLength(1);
    expect(pullJson.data.jobs[0].siteId.siteName).toBe('Block A Shaft');
    expect(pullJson.data.jobs[0].projectId.title).toBe('Apollo Lift Modernization');
    expect(pullJson.data.notifications.some((n) => n.isRead === false)).toBe(true);

    // 9. Android Sync Push (idempotent) + auto Attendance + Site Timeline + Material Dispatch
    const nowIso = new Date().toISOString();
    const pushPayload = {
      operations: [
        {
          operationId: 'op-resp-1',
          entityType: 'JOB_RESPONSE',
          deviceTimestamp: nowIso,
          payload: { jobId: job._id, decision: 'ACCEPT' },
        },
        {
          operationId: 'op-gps-1',
          entityType: 'GPS_CHECKIN',
          deviceTimestamp: nowIso,
          payload: { jobId: job._id, latitude: 17.4126, longitude: 78.4398, accuracyMeters: 12 },
        },
        {
          operationId: 'op-prog-1',
          entityType: 'SITE_PROGRESS',
          deviceTimestamp: nowIso,
          payload: { jobId: job._id, progressStatus: 'WORK_IN_PROGRESS', notes: 'Rails aligned' },
        },
        {
          operationId: 'op-mat-1',
          entityType: 'MATERIAL_REQUEST',
          deviceTimestamp: nowIso,
          payload: { jobId: job._id, materialId: mat._id, materialName: 'Steel Hoist Cable', unit: 'meters', requestedQty: 6 },
        },
      ],
    };
    const pushRes = await app.request(
      'https://api.test/api/v1/sync/push',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${techToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(pushPayload),
      },
      env,
    );
    expect(pushRes.status).toBe(201);
    const pushJson = (await pushRes.json()) as {
      data: { results: Array<{ operationId: string; status: string; serverId?: string }> };
    };
    expect(pushJson.data.results.every((r) => r.status === 'SYNCED')).toBe(true);

    // Replay same batch -> idempotent DUPLICATE / SYNCED without duplicating attendance/material requests
    const replayRes = await app.request(
      'https://api.test/api/v1/sync/push',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${techToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(pushPayload),
      },
      env,
    );
    expect(replayRes.status).toBe(201);
    expect((pool.collections.get('materialRequests') || []).length).toBe(1);

    // CRM attendance shows technician PRESENT from GPS check-in
    const attRes = await app.request(
      'https://api.test/api/v1/employees/attendance',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(attRes.status).toBe(200);
    const attJson = (await attRes.json()) as { data: { items: Array<{ status: string }> } };
    expect(attJson.data.items.some((a) => a.status === 'PRESENT')).toBe(true);

    // Approve & Dispatch material request deducts inventory stock (20 - 6 = 14)
    const matReqId = pushJson.data.results.find((r) => r.operationId === 'op-mat-1')!.serverId!;
    const approveMatRes = await app.request(
      `https://api.test/api/v1/material-requests/${matReqId}/approve`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ approvedQty: 6 }),
      },
      env,
    );
    expect(approveMatRes.status).toBe(201);

    const dispatchMatRes = await app.request(
      `https://api.test/api/v1/material-requests/${matReqId}/dispatch`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ materialId: mat._id, dispatchedQty: 6 }),
      },
      env,
    );
    expect(dispatchMatRes.status).toBe(201);
    const dispatchJson = (await dispatchMatRes.json()) as {
      data: { workflowStatus: string; dispatchedQty: number };
    };
    expect(dispatchJson.data.workflowStatus).toBe(MaterialRequestStatus.DISPATCHED);
    expect(dispatchJson.data.dispatchedQty).toBe(6);

    const matsAfterRes = await app.request(
      'https://api.test/api/v1/materials',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    const matsAfterJson = (await matsAfterRes.json()) as {
      data: { items: Array<{ _id: string; currentStock: number }> };
    };
    expect(matsAfterJson.data.items.find((m) => m._id === mat._id)?.currentStock).toBe(14);

    // Signed completion is not a completed job until a supervisor approves it.
    const post = (path: string, token: string, body: unknown) => app.request('https://api.test/api/v1' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
    const get = (path: string, token: string) => app.request('https://api.test/api/v1' + path, { headers: { Authorization: 'Bearer ' + token } }, env);
    const receipt = await post('/sync/push', techToken, { operations: [{ operationId: 'receive-test', entityType: 'MATERIAL_RECEIPT', payload: { materialRequestId: matReqId, receivedQty: 6 } }] });
    expect((await receipt.json() as { data: { results: Array<{ status: string }> } }).data.results[0].status).toBe('SYNCED');
    const ret = await post('/sync/push', techToken, { operations: [{ operationId: 'return-test', entityType: 'MATERIAL_RETURN', payload: { materialRequestId: matReqId, quantity: 2 } }] });
    expect((await ret.json() as { data: { results: Array<{ status: string }> } }).data.results[0].status).toBe('SYNCED');
    const confirmReturn = await post('/material-requests/' + matReqId + '/return-decision', adminToken, { operationId: 'return-test', decision: 'APPROVED' });
    expect(confirmReturn.status).toBe(200);
    const duplicateReturn = await post('/material-requests/' + matReqId + '/return-decision', adminToken, { operationId: 'return-test', decision: 'APPROVED' });
    expect(duplicateReturn.status).toBe(409);
    const stock = (pool.collections.get('materials') || []).find(m => String(m._id) === mat._id);
    expect(stock?.currentStock).toBe(16);
    const unsigned = await post('/mobile/reports', techToken, { jobId: job._id, reportType: 'COMPLETION_REPORT', summary: 'Done' });
    expect(unsigned.status).toBe(400);
    const bypass = await post('/mobile/progress', techToken, { jobId: job._id, progressStatus: 'WORK_COMPLETED' });
    expect(bypass.status).toBe(400);
    const signed = await post('/mobile/reports', techToken, { jobId: job._id, reportType: 'COMPLETION_REPORT', summary: 'Completed work', customerSignOffName: 'Test customer', customerSignatureJson: JSON.stringify([[{ x: 4, y: 3 }, { x: 16, y: 8 }]]) });
    expect(signed.status).toBe(201);
    const reportId = (await signed.json() as { data: { _id: string } }).data._id;
    const review = await get('/jobs/' + job._id + '/completion-review', adminToken);
    expect(review.status).toBe(200);
    expect((await review.json() as { data: { status: string } }).data.status).toBe('PENDING');
    expect((pool.collections.get('jobs') || []).find(j => String(j._id) === job._id)?.status).not.toBe('COMPLETED');
    const denied = await post('/jobs/' + job._id + '/completion-review', techToken, { reportId, decision: 'APPROVED' });
    expect(denied.status).toBe(403);
    const accepted = await post('/jobs/' + job._id + '/completion-review', adminToken, { reportId, decision: 'APPROVED' });
    expect(accepted.status).toBe(200);
    expect((pool.collections.get('jobs') || []).find(j => String(j._id) === job._id)?.status).toBe('COMPLETED');
    const activity = await get('/reports/activity', adminToken);
    expect(activity.status).toBe(200);
    expect((await get('/reports/activity', techToken)).status).toBe(403);

    // 10. Deactivating technician immediately blocks sync pull & login
    const deactivateRes = await app.request(
      `https://api.test/api/v1/technicians/${techId}/status`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: false }),
      },
      env,
    );
    expect(deactivateRes.status).toBe(200);

    const blockedSync = await app.request(
      'https://api.test/api/v1/sync/pull',
      { headers: { Authorization: `Bearer ${techToken}` } },
      env,
    );
    expect([401, 403]).toContain(blockedSync.status);

    const blockedLogin = await app.request(
      'https://api.test/api/v1/auth/technician/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: '9502326793', pin:newPin,pinDeviceSecret:newDeviceSecret }),
      },
      env,
    );
    expect([401, 403]).toContain(blockedLogin.status);
  });

  it('Quotation -> Invoice -> Partial Payment -> Real %PDF-1.4 Binary & CMS Public Parity + Fail-Closed External Webhooks', async () => {
    const pool = new InMemoryMongoPool();
    const { token: adminToken } = await seedAdminUser(pool);
    const env = makeEnv(pool, { withSupabase: true });

    // Dynamic quotation saves a draft and cannot be issued without explicit review.
    const layout = freshQuoteLayout();
    const payload = {
      title: '6-Passenger MRL Elevator Supply & Install',
      division: BusinessDivision.LIFTS_ELEVATORS,
      newCustomer: { name: 'Greenview Villas', primaryMobile: '9700000001', billingAddress: 'Gachibowli, Hyderabad' },
      items: [{ itemType: QuotationItemType.MATERIAL, description: 'Elevator Equipment', unit: 'set', quantity: 1, unitPrice: 1000000 }],
      discountPercent: 0,
      gstRatePercent: 18,
      termsAndConditions: 'Subject to signed commercial agreement.',
      layout,
    };
    const headers = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
    const quoRes = await app.request('https://api.test/api/v1/quotations', {
      method: 'POST', headers, body: JSON.stringify(payload),
    }, env);
    const quoBody = await quoRes.json() as { data: { _id: string; grandTotal: number; status: string; customerId: { _id: string } } };
    expect(quoRes.status, JSON.stringify(quoBody)).toBe(201);
    const quo = quoBody.data;
    expect(quo.grandTotal).toBe(1180000);
    expect(quo.status).toBe('DRAFT');

    const restrictedRole=new ObjectId(),restrictedUser=new ObjectId();
    pool.collections.get('roles')!.push({_id:restrictedRole,name:'EMPLOYEE',permissionKeys:['quotations.read','quotations.write']});
    pool.collections.get('users')!.push({_id:restrictedUser,fullName:'CCTV sales',mobile:'9000000002',userType:UserType.CRM_STAFF,department:'CCTV',roleId:restrictedRole,status:UserStatus.ACTIVE});
    const restrictedToken=await signJwtHs256({sub:String(restrictedUser),userType:UserType.CRM_STAFF},'a'.repeat(64),3600);
    const restrictedHeaders={Authorization:'Bearer '+restrictedToken,'Content-Type':'application/json'};
    expect((await app.request('https://api.test/api/v1/quotations/'+quo._id,{headers:restrictedHeaders},env)).status).toBe(403);
    expect((await app.request('https://api.test/api/v1/quotations/'+quo._id+'/pdf',{headers:restrictedHeaders},env)).status).toBe(403);
    expect((await app.request('https://api.test/api/v1/quotations?division=LIFTS_ELEVATORS',{headers:restrictedHeaders},env)).status).toBe(403);
    const restrictedList=await app.request('https://api.test/api/v1/quotations',{headers:restrictedHeaders},env);
    expect(restrictedList.status).toBe(200);expect((await restrictedList.json() as {data:{data:unknown[]}}).data.data).toHaveLength(0);
    expect((await app.request('https://api.test/api/v1/quotations/preview-pdf',{method:'POST',headers:restrictedHeaders,body:JSON.stringify(payload)},env)).status).toBe(403);

    const approveUrl = `https://api.test/api/v1/quotations/${quo._id}/approve`;
    const premature = await app.request(approveUrl, { method: 'POST', headers }, env);
    expect(premature.status).toBe(400);

    const safety = layout.sections.find(s => s.id === 'safety')!;
    safety.fields.find(f => f.id === 'ard')!.value = 'Reviewed specification';
    layout.engineeringReviewed = true;
    const { newCustomer: _newCustomer, ...edited } = payload;
    const patched = await app.request(`https://api.test/api/v1/quotations/${quo._id}`, {
      method: 'PATCH', headers, body: JSON.stringify({ ...edited, customerId: quo.customerId._id }),
    }, env);
    expect(patched.status, await patched.text()).toBe(200);

    const approved = await app.request(approveUrl, { method: 'POST', headers }, env);
    const approvedBody = await approved.json() as { data?: { status: string } };
    expect(approved.status, JSON.stringify(approvedBody)).toBe(200);
    expect(approvedBody.data?.status).toBe('APPROVED');

    const quoPdf = await app.request(
      `https://api.test/api/v1/quotations/${quo._id}/pdf`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(quoPdf.status).toBe(200);
    expect(quoPdf.headers.get('Content-Type')).toContain('application/pdf');
    const downloaded = new Uint8Array(await quoPdf.arrayBuffer());
    expect(new TextDecoder().decode(downloaded).startsWith('%PDF-1.4')).toBe(true);
    const archived = [...supaStore.objects.entries()].find(([key]) => key.startsWith('lcw-private-documents:quotations/'));
    expect(archived).toBeDefined();
    expect(downloaded).toEqual(archived![1].data);

    // Invoice + Partial payment
    const invRes = await app.request(
      'https://api.test/api/v1/finance/invoices',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          quotationId: quo._id,
          customerId: quo.customerId._id,
          items: [{ title: 'Advance Milestone', quantity: 1, unitPrice: 100000 }],
          gstRatePercent: 18,
        }),
      },
      env,
    );
    expect(invRes.status).toBe(201);
    const inv = ((await invRes.json()) as { data: { _id: string; grandTotal: number } }).data;
    expect(inv.grandTotal).toBe(118000);

    const payRes = await app.request(
      `https://api.test/api/v1/finance/invoices/${inv._id}/payments`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 50000, method: PaymentMethod.BANK_TRANSFER, referenceNumber: 'UTR-1' }),
      },
      env,
    );
    expect(payRes.status).toBe(201);

    const invAfter = await app.request(
      `https://api.test/api/v1/finance/invoices/${inv._id}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    const invAfterJson = (await invAfter.json()) as {
      data: { status: string; paidAmount: number; balanceDue: number };
    };
    expect(invAfterJson.data.status).toBe(InvoiceStatus.PARTIALLY_PAID);
    expect(invAfterJson.data.paidAmount).toBe(50000);
    expect(invAfterJson.data.balanceDue).toBe(68000);

    // CMS Portfolio published in CRM appears in Website public endpoint
    const portRes = await app.request(
      'https://api.test/api/v1/cms/portfolio',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Secunderabad Hospital Stretcher Lift',
          category: BusinessDivision.LIFTS_ELEVATORS,
          description: '15-passenger hospital stretcher elevator commissioning.',
          location: 'Secunderabad',
          status: WebsiteContentStatus.PUBLISHED,
        }),
      },
      env,
    );
    expect(portRes.status).toBe(201);

    const pubPortRes = await app.request('https://api.test/api/v1/public/cms/portfolio', {}, env);
    expect(pubPortRes.status).toBe(200);
    const pubPortJson = (await pubPortRes.json()) as { data: Array<{ title: string }> };
    expect(pubPortJson.data.some((p) => p.title.includes('Secunderabad Hospital'))).toBe(true);

    // External webhooks fail closed (503) without secrets & /integrations requires auth (401)
    const unauthInt = await app.request('https://api.test/api/v1/integrations', {}, env);
    expect(unauthInt.status).toBe(401);

    const webhookFail = await app.request(
      'https://api.test/api/v1/webhooks/meta',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' },
      env,
    );
    expect(webhookFail.status).toBe(503);
  });

  it('Supabase Storage full suite: CRM media upload/download/delete, duplicate orphan cleanup, technician ownership isolation, customer/project attachments, and webhook signatures/idempotency', async () => {
    const pool = new InMemoryMongoPool();
    const { token: adminToken, techRoleId } = await seedAdminUser(pool);
    const env = makeEnv(pool, {
      withSupabase: true,
      extra: {
        META_APP_SECRET: 'meta-webhook-secret-xyz',
        META_WEBHOOK_VERIFY_TOKEN: 'meta-verify-token-xyz',
        GOOGLE_ADS_WEBHOOK_KEY: 'gads-secret-key-xyz',
      },
    });

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const pdfBytes = new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0x45, 0x4f, 0x46, 0x0a, 0x00, 0x00,
    ]);

    // 1. CRM Media upload -> public download -> rejectDuplicate orphan cleanup -> delete
    const mForm1 = new FormData();
    mForm1.append('folder', 'BLOGS');
    mForm1.append('title', 'Hero Lift');
    mForm1.append('file', new File([pngBytes], 'hero.png', { type: 'image/png' }));
    const mUpload1 = await app.request(
      'https://api.test/api/v1/media/upload',
      { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: mForm1 },
      env,
    );
    expect(mUpload1.status).toBe(201);
    const mJson1 = (await mUpload1.json()) as {
      data: { asset: { _id: string; storageKey: string; bucket: string }; publicUrl: string };
    };
    expect(mJson1.data.asset.bucket).toBe('lcw-public-media');

    const mPubGet = await app.request(`https://api.test${mJson1.data.publicUrl}`, {}, env);
    expect(mPubGet.status).toBe(200);

    // Duplicate upload with rejectDuplicate=true returns 409 AND leaves only 1 object in Supabase store
    const beforeDupCount = supaStore.objects.size;
    const mFormDup = new FormData();
    mFormDup.append('folder', 'BLOGS');
    mFormDup.append('rejectDuplicate', 'true');
    mFormDup.append('file', new File([pngBytes], 'hero-dup.png', { type: 'image/png' }));
    const mUploadDup = await app.request(
      'https://api.test/api/v1/media/upload',
      { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: mFormDup },
      env,
    );
    expect(mUploadDup.status).toBe(409);
    expect(supaStore.objects.size).toBe(beforeDupCount);

    const mDel = await app.request(
      `https://api.test/api/v1/media/${mJson1.data.asset._id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(mDel.status).toBe(200);
    expect(supaStore.objects.has(`lcw-public-media:${mJson1.data.asset.storageKey}`)).toBe(false);

    // 2. Technician ownership isolation: Tech A vs Tech B
    const techUserA = new ObjectId();
    const techIdA = new ObjectId();
    const techUserB = new ObjectId();
    const techIdB = new ObjectId();
    pool.collections.set('users', [
      ...(pool.collections.get('users') || []),
      {
        _id: techUserA,
        fullName: 'Tech Alpha',
        mobile: '9111111111',
        userType: UserType.TECHNICIAN,
        roleId: techRoleId,
        status: UserStatus.ACTIVE,
      },
      {
        _id: techUserB,
        fullName: 'Tech Beta',
        mobile: '9222222222',
        userType: UserType.TECHNICIAN,
        roleId: techRoleId,
        status: UserStatus.ACTIVE,
      },
    ]);
    pool.collections.set('technicians', [
      {
        _id: techIdA,
        userId: techUserA,
        technicianCode: 'LCW-TECH-0011',
        firstName: 'Tech',
        lastName: 'Alpha',
        fullName: 'Tech Alpha',
        mobile: '9111111111',
        verificationStatus: VerificationStatus.VERIFIED,
        isActive: true,
      },
      {
        _id: techIdB,
        userId: techUserB,
        technicianCode: 'LCW-TECH-0012',
        firstName: 'Tech',
        lastName: 'Beta',
        fullName: 'Tech Beta',
        mobile: '9222222222',
        verificationStatus: VerificationStatus.VERIFIED,
        isActive: true,
      },
    ]);
    const techAToken = await signJwtHs256(
      {
        sub: String(techUserA),
        userType: UserType.TECHNICIAN,
        role: UserRole.TECHNICIAN,
        permissions: [],
        technicianId: String(techIdA),
        type: 'access',
      },
      'a'.repeat(64),
      3600,
    );
    const techBToken = await signJwtHs256(
      {
        sub: String(techUserB),
        userType: UserType.TECHNICIAN,
        role: UserRole.TECHNICIAN,
        permissions: [],
        technicianId: String(techIdB),
        type: 'access',
      },
      'a'.repeat(64),
      3600,
    );

    // Tech A uploads KYC doc, profile photo, and mobile job photo
    const kycA = new FormData();
    kycA.append('documentCategory', 'IDENTITY_PROOF');
    kycA.append('documentType', 'AADHAAR');
    kycA.append('file', new File([pdfBytes], 'alpha-kyc.pdf', { type: 'application/pdf' }));
    const kycResA = await app.request(
      'https://api.test/api/v1/verification/documents',
      { method: 'POST', headers: { Authorization: `Bearer ${techAToken}` }, body: kycA },
      env,
    );
    expect(kycResA.status).toBe(201);
    const kycIdA = ((await kycResA.json()) as { data: { id: string } }).data.id;

    // Profile photo upload + replace cleans up old photo
    const photo1 = new FormData();
    photo1.append('file', new File([pngBytes], 'p1.png', { type: 'image/png' }));
    const photoRes1 = await app.request(
      'https://api.test/api/v1/verification/profile-photo',
      { method: 'POST', headers: { Authorization: `Bearer ${techAToken}` }, body: photo1 },
      env,
    );
    const photoKey1 = ((await photoRes1.json()) as { data: { storageKey: string } }).data.storageKey;

    const photo2 = new FormData();
    photo2.append('file', new File([pngBytes], 'p2.png', { type: 'image/png' }));
    await app.request(
      'https://api.test/api/v1/verification/profile-photo',
      { method: 'POST', headers: { Authorization: `Bearer ${techAToken}` }, body: photo2 },
      env,
    );
    expect(supaStore.objects.has(`lcw-private-documents:${photoKey1}`)).toBe(false);

    const jobMediaForm = new FormData();
    jobMediaForm.append('file', new File([pngBytes], 'job.png', { type: 'image/png' }));
    const jobMediaRes = await app.request(
      'https://api.test/api/v1/mobile/uploads/media',
      { method: 'POST', headers: { Authorization: `Bearer ${techAToken}` }, body: jobMediaForm },
      env,
    );
    const jobMediaKey = ((await jobMediaRes.json()) as { data: { storageKey: string } }).data.storageKey;

    // Tech A can fetch own KYC signed URL & profile photo & mobile media signed URL
    expect(
      (await app.request(
        `https://api.test/api/v1/verification/documents/${kycIdA}/signed-url`,
        { headers: { Authorization: `Bearer ${techAToken}` } },
        env,
      )).status,
    ).toBe(200);
    expect(
      (await app.request(
        `https://api.test/api/v1/verification/profile-photo/${String(techIdA)}`,
        { headers: { Authorization: `Bearer ${techAToken}` } },
        env,
      )).status,
    ).toBe(200);
    expect(
      (await app.request(
        `https://api.test/api/v1/mobile/uploads/signed-url?storageKey=${encodeURIComponent(jobMediaKey)}`,
        { headers: { Authorization: `Bearer ${techAToken}` } },
        env,
      )).status,
    ).toBe(200);

    // Tech B MUST receive 403 Forbidden for all of Tech A's private assets!
    expect(
      (await app.request(
        `https://api.test/api/v1/verification/documents/${kycIdA}/signed-url`,
        { headers: { Authorization: `Bearer ${techBToken}` } },
        env,
      )).status,
    ).toBe(403);
    expect(
      (await app.request(
        `https://api.test/api/v1/verification/profile-photo/${String(techIdA)}`,
        { headers: { Authorization: `Bearer ${techBToken}` } },
        env,
      )).status,
    ).toBe(403);
    expect(
      (await app.request(
        `https://api.test/api/v1/mobile/uploads/signed-url?storageKey=${encodeURIComponent(jobMediaKey)}`,
        { headers: { Authorization: `Bearer ${techBToken}` } },
        env,
      )).status,
    ).toBe(403);

    // 3. Customer attachment upload + signed download + Payment QR upload/delete cleanup
    const custRes = await app.request(
      'https://api.test/api/v1/customers',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Lotus Towers', primaryMobile: '9777777777' }),
      },
      env,
    );
    const custId = ((await custRes.json()) as { data: { _id: string } }).data._id;
    const custAtt = new FormData();
    custAtt.append('name', 'Site Plan');
    custAtt.append('file', new File([pdfBytes], 'plan.pdf', { type: 'application/pdf' }));
    const custAttRes = await app.request(
      `https://api.test/api/v1/customers/${custId}/attachments`,
      { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: custAtt },
      env,
    );
    expect(custAttRes.status).toBe(201);
    const attKey = (
      (await custAttRes.json()) as { data: { attachments: Array<{ storageKey: string }> } }
    ).data.attachments[0].storageKey;

    const custSigned = await app.request(
      `https://api.test/api/v1/customers/${custId}/attachments/signed-url?storageKey=${encodeURIComponent(attKey)}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(custSigned.status).toBe(200);

    // Payment QR upload + delete cleans Supabase object
    const qrForm = new FormData();
    qrForm.append('file', new File([pngBytes], 'qr.png', { type: 'image/png' }));
    const qrUp = await app.request(
      'https://api.test/api/v1/settings/payment/upi-qr',
      { method: 'POST', headers: { Authorization: `Bearer ${adminToken}` }, body: qrForm },
      env,
    );
    expect(qrUp.status).toBe(201);
    const qrGet = await app.request(
      'https://api.test/api/v1/settings/payment/upi-qr-image',
      { headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    expect(qrGet.status).toBe(200);
    const beforeQrDelCount = Array.from(supaStore.objects.keys()).filter((k) =>
      k.includes('settings/upi-qr/'),
    ).length;
    expect(beforeQrDelCount).toBe(1);
    await app.request(
      'https://api.test/api/v1/settings/payment/upi-qr',
      { method: 'DELETE', headers: { Authorization: `Bearer ${adminToken}` } },
      env,
    );
    const afterQrDelCount = Array.from(supaStore.objects.keys()).filter((k) =>
      k.includes('settings/upi-qr/'),
    ).length;
    expect(afterQrDelCount).toBe(0);

    // 4. Meta webhook HMAC-SHA256 verification + challenge + Google Ads webhook & deduplication
    const challengeRes = await app.request(
      'https://api.test/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=meta-verify-token-xyz&hub.challenge=hello-lcw',
      {},
      env,
    );
    expect(challengeRes.status).toBe(200);
    expect(await challengeRes.text()).toBe('hello-lcw');

    const badChallenge = await app.request(
      'https://api.test/api/v1/webhooks/meta?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=hello',
      {},
      env,
    );
    expect(badChallenge.status).toBe(403);

    const waBody = JSON.stringify({
      object: 'whatsapp_business_account',
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                contacts: [{ wa_id: '919876500001', profile: { name: 'Ramesh' } }],
                messages: [{ id: 'wamid-1', from: '919876500001', type: 'text', text: { body: 'Need lift quote' } }],
              },
            },
          ],
        },
      ],
    });
    const hmacKey = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('meta-webhook-secret-xyz'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const sigBuf = await crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(waBody));
    const sigHex = Array.from(new Uint8Array(sigBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const badSigMeta = await app.request(
      'https://api.test/api/v1/webhooks/meta',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': 'sha256=deadbeef' }, body: waBody },
      env,
    );
    expect(badSigMeta.status).toBe(401);

    const goodMeta1 = await app.request(
      'https://api.test/api/v1/webhooks/meta',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': `sha256=${sigHex}` }, body: waBody },
      env,
    );
    expect(goodMeta1.status).toBe(200);
    expect(((await goodMeta1.json()) as { data: { results: Array<{ status: string }> } }).data.results[0].status).toBe('PROCESSED');

    const goodMetaDup = await app.request(
      'https://api.test/api/v1/webhooks/meta',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hub-signature-256': `sha256=${sigHex}` }, body: waBody },
      env,
    );
    expect(goodMetaDup.status).toBe(200);
    expect(((await goodMetaDup.json()) as { data: { results: Array<{ status: string }> } }).data.results[0].status).toBe('DUPLICATE');

    const gadsPayload = {
      google_key: 'gads-secret-key-xyz',
      lead_id: 'glead-100',
      user_column_data: [
        { column_id: 'FULL_NAME', string_value: 'Suresh Nair' },
        { column_id: 'PHONE_NUMBER', string_value: '9876500002' },
      ],
    };
    const gads1 = await app.request(
      'https://api.test/api/v1/webhooks/google-ads',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(gadsPayload) },
      env,
    );
    expect(gads1.status).toBe(200);
    expect(((await gads1.json()) as { data: { duplicate: boolean } }).data.duplicate).toBe(false);
    const gadsDup = await app.request(
      'https://api.test/api/v1/webhooks/google-ads',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(gadsPayload) },
      env,
    );
    expect(((await gadsDup.json()) as { data: { duplicate: boolean } }).data.duplicate).toBe(true);
  });
});

