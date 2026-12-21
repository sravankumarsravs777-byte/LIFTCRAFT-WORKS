import { EJSON, ObjectId } from 'bson';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {},
}));

import {
  BusinessDivision,
  GstSupplyType,
  QuotationItemType,
  QuotationStatus,
  UserRole,
  UserStatus,
  UserType,
} from '@lcw/shared';
import { createApp } from '../src';
import { signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

type Doc = Record<string, unknown>;

function readPath(obj: unknown, path: string): unknown {
  const parts = path.split('.');
  let cur: unknown = obj;
  for (const part of parts) {
    if (cur === null || cur === undefined) return undefined;
    if (Array.isArray(cur)) {
      return cur.map((item) =>
        readPath(item, parts.slice(parts.indexOf(part)).join('.')),
      );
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
    return (
      new Date(left as Date).getTime() === new Date(right as Date).getTime()
    );
  }
  return left === right;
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
    if (expected && typeof expected === 'object' && !(expected instanceof ObjectId)) {
      const op = expected as Record<string, unknown>;
      if ('$in' in op) {
        return (op.$in as unknown[]).some((item) => sameValue(actual, item));
      }
      if ('$ne' in op) {
        return !sameValue(actual, op.$ne);
      }
      if ('$exists' in op) {
        return Boolean(op.$exists) ? actual !== undefined : actual === undefined;
      }
      if ('$regex' in op) {
        return new RegExp(
          String(op.$regex),
          typeof op.$options === 'string' ? op.$options : '',
        ).test(String(actual ?? ''));
      }
    }
    return sameValue(actual, expected);
  });
}

class QuotationTestMongoPool {
  readonly collections = new Map<string, Doc[]>();
  readonly counters = new Map<string, number>();

  constructor(initial: Record<string, Doc[]> = {}) {
    for (const [k, v] of Object.entries(initial)) {
      this.collections.set(k, v);
    }
  }

  checkRateLimit = vi.fn().mockResolvedValue({
    allowed: true,
    remaining: 99,
    resetAt: Date.now() + 60_000,
  });

  ensureTechnicianOnboardingIndexes = vi.fn().mockResolvedValue(undefined);

  find = vi.fn(async (collection: string, filterJson?: string) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    const rows = (this.collections.get(collection) || []).filter((d) =>
      matches(d, filter),
    );
    return EJSON.stringify(rows);
  });

  findOne = vi.fn(async (collection: string, filterJson: string) => {
    const filter = EJSON.parse(filterJson) as Doc;
    const row = (this.collections.get(collection) || []).find((d) =>
      matches(d, filter),
    );
    return row ? EJSON.stringify(row) : null;
  });

  count = vi.fn(async (collection: string, filterJson?: string) => {
    const filter = filterJson ? (EJSON.parse(filterJson) as Doc) : {};
    return (this.collections.get(collection) || []).filter((d) =>
      matches(d, filter),
    ).length;
  });

  insertOne = vi.fn(async (collection: string, docJson: string) => {
    const doc = EJSON.parse(docJson) as Doc;
    const insertedId = (doc._id as ObjectId) || new ObjectId();
    doc._id = insertedId;
    const list = this.collections.get(collection) || [];
    list.push(doc);
    this.collections.set(collection, list);
    return EJSON.stringify({ insertedId, acknowledged: true });
  });

  updateOne = vi.fn(
    async (
      collection: string,
      filterJson: string,
      updateJson: string,
      upsert: boolean | { upsert?: boolean } = false,
    ) => {
      const isUpsert =
        typeof upsert === 'boolean' ? upsert : Boolean(upsert?.upsert);
      const filter = EJSON.parse(filterJson) as Doc;
      const update = EJSON.parse(updateJson) as Doc;
      const list = this.collections.get(collection) || [];
      let doc = list.find((d) => matches(d, filter));
      if (!doc && !isUpsert) return { matchedCount: 0, modifiedCount: 0 };
      if (!doc) {
        doc = { _id: new ObjectId() };
        list.push(doc);
        this.collections.set(collection, list);
      }
      if (update.$set) Object.assign(doc, update.$set as Doc);
      return { matchedCount: 1, modifiedCount: 1 };
    },
  );

  findOneAndUpdate = vi.fn(
    async (collection: string, filterJson: string, updateJson: string) => {
      const filter = EJSON.parse(filterJson) as Doc;
      const update = EJSON.parse(updateJson) as Doc;
      const list = this.collections.get(collection) || [];
      const doc = list.find((d) => matches(d, filter));
      if (!doc) return null;
      if (update.$set) Object.assign(doc, update.$set as Doc);
      return EJSON.stringify(doc);
    },
  );

  updateMany = vi.fn(async () => ({ matchedCount: 0, modifiedCount: 0 }));
  deleteOne = vi.fn(async () => ({ deletedCount: 0 }));

  nextCode = vi.fn(async (key: string, prefix: string) => {
    const next = (this.counters.get(key) || 0) + 1;
    this.counters.set(key, next);
    return `${prefix}-${String(next).padStart(4, '0')}`;
  });
}

function makeEnv(pool: QuotationTestMongoPool): WorkerEnv {
  return {
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://test',
    MONGODB_DB_NAME: 'lcw_staging',
    JWT_ACCESS_SECRET: 'a'.repeat(64),
    JWT_REFRESH_SECRET: 'b'.repeat(64),
    KYC_ENCRYPTION_KEY: 'c'.repeat(64),
    CORS_ORIGINS: 'https://staging.lcw-crm.pages.dev',
    MONGO_POOL: {
      idFromName: vi.fn(() => 'pool'),
      get: vi.fn(() => pool),
    } as unknown as WorkerEnv['MONGO_POOL'],
  };
}

async function seedActors(pool: QuotationTestMongoPool) {
  const adminRoleId = new ObjectId();
  const viewerRoleId = new ObjectId();
  const adminId = new ObjectId();
  const restrictedId = new ObjectId();
  const customerId = new ObjectId();

  pool.collections.set('roles', [
    { _id: adminRoleId, name: UserRole.SUPER_ADMIN, permissionKeys: ['*'] },
    { _id: viewerRoleId, name: UserRole.EMPLOYEE, permissionKeys: ['leads.read'] },
  ]);
  pool.collections.set('users', [
    {
      _id: adminId,
      fullName: 'Sales Admin',
      mobile: '9876500001',
      email: 'sales@liftcraftworks.in',
      userType: UserType.CRM_STAFF,
      status: UserStatus.ACTIVE,
      roleId: adminRoleId,
      permissionOverrides: [],
      tokenVersion: 1,
    },
    {
      _id: restrictedId,
      fullName: 'Restricted User',
      mobile: '9876500002',
      email: 'restricted@liftcraftworks.in',
      userType: UserType.CRM_STAFF,
      status: UserStatus.ACTIVE,
      roleId: viewerRoleId,
      permissionOverrides: [],
      tokenVersion: 1,
    },
  ]);
  pool.collections.set('customers', [
    {
      _id: customerId,
      customerCode: 'LCW-CUST-0001',
      name: 'Ramesh Kumar',
      companyName: 'Sri Sai Developers Pvt Ltd',
      primaryMobile: '9876543210',
      email: 'ramesh.kumar@email.com',
      billingAddress: 'H.No. 12-3-45, SR Nagar, Hyderabad - 500038, Telangana',
      gstNumber: '36AABCS1234F1Z5',
    },
  ]);
  pool.collections.set('payment_settings', [
    {
      settingKey: 'payment_settings',
      companyLegalName: 'LIFTCRAFTWORKS ELEVATOR SOLUTIONS PVT LTD',
      companyAddress: 'Hyderabad, Telangana, India',
      companyEmail: 'contact@liftcraftworks.in',
      companyPhone: '+91 90000 12345',
      companyWebsite: 'www.liftcraftworks.in',
      companyGstin: '36AABCL9999K1Z2',
      authorizedSignatoryName: 'Rohan Sharma',
      authorizedSignatoryDesignation: 'Director - Commercial',
      quotationTerms: [
        'Civil shaft, pit and 3-phase power provision in customer scope.',
        'Final dimensions subject to approved GA drawing.',
      ],
    },
  ]);

  const adminToken = await signJwtHs256(
    {
      sub: String(adminId),
      userType: UserType.CRM_STAFF,
      roleName: UserRole.SUPER_ADMIN,
      permissionKeys: ['*'],
      tokenVersion: 1,
    },
    'a'.repeat(64),
    3600,
  );
  const restrictedToken = await signJwtHs256(
    {
      sub: String(restrictedId),
      userType: UserType.CRM_STAFF,
      roleName: UserRole.EMPLOYEE,
      permissionKeys: ['leads.read'],
      tokenVersion: 1,
    },
    'a'.repeat(64),
    3600,
  );

  return { adminToken, restrictedToken, customerId: String(customerId) };
}

function extractWorkerPdfText(pdfBytes: Uint8Array): string {
  const raw = Buffer.from(pdfBytes).toString('latin1');
  const strings: string[] = [];
  const regex = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(raw)) !== null) {
    strings.push(
      m[1]
        .replace(/\\\(/g, '(')
        .replace(/\\\)/g, ')')
        .replace(/\\\\/g, '\\'),
    );
  }
  return `${raw}\n${strings.join('\n')}`;
}

describe('@lcw/worker Quotation PDF preview, save, issue & security suite', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('previews draft PDFs without writing to MongoDB or consuming numbers, supports G+3 6-person SS304, custom milestones & excludes internal notes', async () => {
    const pool = new QuotationTestMongoPool();
    const { adminToken, customerId } = await seedActors(pool);
    const app = createApp();
    const env = makeEnv(pool);

    const longDesc =
      'Supply, Erection, Calibration & Third-Party Load Testing of MRL Gearless Passenger Elevator with SS 304 Hairline Cabin Finish, Mirror Back Panel, Granite Flooring, ARD, Infrared Curtain and VVVF Drive across ' +
      'multiple stops and high-traffic commercial floors with comprehensive 12-month factory warranty coverage.';

    const res = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          title: 'Supply & Installation of Passenger Elevator for G+3 Building',
          projectLocation: 'Hyderabad, Telangana',
          division: BusinessDivision.LIFTS_ELEVATORS,
          supplyType: GstSupplyType.INTRA_STATE,
          discountPercent: 10,
          gstRatePercent: 18,
          otherCharges: 15000,
          applyRoundOff: true,
          notes: 'SECRET_INTERNAL_MARGIN_NOTE_DO_NOT_LEAK_TO_CUSTOMER',
          items: [
            {
              itemType: QuotationItemType.MATERIAL,
              description: longDesc,
              hsnSac: '84281011',
              quantity: 1,
              unit: 'Unit',
              unitPrice: 750000,
            },
            {
              itemType: QuotationItemType.SERVICE,
              description: 'Elevator Installation & Commissioning',
              hsnSac: '995469',
              quantity: 1,
              unit: 'Job',
              unitPrice: 75000,
            },
            {
              itemType: QuotationItemType.ADDITIONAL,
              description: 'Site Transportation & Rigging',
              hsnSac: '996511',
              quantity: 1,
              unit: 'Lot',
              unitPrice: 25000,
            },
          ],
          elevatorSpecs: {
            elevatorType: 'Passenger Elevator',
            buildingConfiguration: 'G + 3',
            numberOfFloors: 4,
            numberOfStops: 4,
            numberOfOpenings: 4,
            capacity: '6 Persons / 408 kg',
            persons: 6,
            ratedLoad: '408 kg',
            speed: '1.0 m/s',
            driveSystem: 'Gearless Traction',
            machineRoomType: 'MRL - Machine Room Less',
            doorType: 'Automatic Center Opening',
            cabinMaterial: 'Stainless Steel (SS 304)',
            cabinFinish: 'Hairline Finish with Mirror Back Panel',
            flooring: 'Granite',
            powerSupply: '3 Phase, 415 V, 50 Hz',
            controller: 'Microprocessor Based (VVVF)',
          },
          paymentMilestones: [
            { label: 'Booking Token', percentage: 25, description: 'On PO' },
            { label: 'Ready Dispatch', percentage: 50, description: 'Before dispatch' },
            { label: 'Final Handover', percentage: 25, description: 'Post testing' },
          ],
          warranty: { period: '12 Months from commissioning' },
          amc: { optional: true, annualCharges: 36000 },
          deliverySchedule: {
            estimatedDelivery: '4 - 6 Weeks',
            installationDuration: '1 - 2 Weeks',
          },
        }),
      }),
      env,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('inline');

    const bytes = new Uint8Array(await res.arrayBuffer());
    const text = extractWorkerPdfText(bytes);
    expect(text.startsWith('%PDF-')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 595 842]');
    expect(text).toContain('LIFTCRAFTWORKS');
    expect(text).toContain('Ramesh Kumar');
    expect(text).toContain('G + 3');
    expect(text).toContain('6 Persons');
    expect(text).toContain('SS 304');
    // Verify custom milestones (not hardcoded 30/40/20/10)
    expect(text).toContain('Booking Token');
    expect(text).toContain('25%');
    // Subtotal: 850,000; 10% Discount: 85,000; Other Charges: 15,000 -> Taxable: 780,000; GST 18%: 140,400 (CGST 70,200 + SGST 70,200) -> Grand Total: 920,400
    expect(text).toContain('70,200.00');
    expect(text).toContain('9,20,400.00');
    expect(text).toContain('Page 1 of');
    // Security requirement: internal notes MUST NEVER appear in customer PDF
    expect(text).not.toContain('SECRET_INTERNAL_MARGIN_NOTE_DO_NOT_LEAK_TO_CUSTOMER');
    // Draft preview MUST NOT write to MongoDB or consume QUO sequence
    expect(pool.insertOne).not.toHaveBeenCalled();
    expect(pool.nextCode).not.toHaveBeenCalled();
  });

  it('saves draft without consuming quotation number, generates multi-page IGST PDF with repeating headers, issues LCW-QUO code and supports download/preview', async () => {
    const pool = new QuotationTestMongoPool();
    const { adminToken, customerId } = await seedActors(pool);
    const app = createApp();
    const env = makeEnv(pool);

    const manyItems = Array.from({ length: 24 }, (_, idx) => ({
      itemType: idx % 2 === 0 ? QuotationItemType.MATERIAL : QuotationItemType.SERVICE,
      description: `Elevator Subsystem Component #${idx + 1} - Heavy duty traction guide rail & landing door assembly specification line item`,
      hsnSac: '84281011',
      quantity: 2,
      unit: 'Set',
      unitPrice: 12500,
    }));

    const createRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          title: 'Multi-Unit Commercial Elevator Package',
          division: BusinessDivision.LIFTS_ELEVATORS,
          supplyType: GstSupplyType.INTER_STATE,
          gstRatePercent: 18,
          issueImmediately: false,
          notes: 'CONFIDENTIAL_COST_PRICE_INTERNAL_ONLY',
          items: manyItems,
        }),
      }),
      env,
    );

    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as {
      data: { _id: string; quotationCode: string; status: string; isDraft: boolean };
    };
    expect(createdJson.data.status).toBe(QuotationStatus.DRAFT);
    expect(createdJson.data.isDraft).toBe(true);
    expect(createdJson.data.quotationCode).toMatch(/^DRAFT-/);
    expect(pool.nextCode).not.toHaveBeenCalled();

    const qId = createdJson.data._id;

    // Preview saved draft PDF (?inline=true)
    const draftPdfRes = await app.fetch(
      new Request(`https://api.liftcraftworks.in/api/v1/quotations/${qId}/pdf?inline=true`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(draftPdfRes.status).toBe(200);
    expect(draftPdfRes.headers.get('content-disposition')).toContain('inline');
    const draftText = extractWorkerPdfText(new Uint8Array(await draftPdfRes.arrayBuffer()));
    expect(draftText).toContain('Page 2 of');
    expect(draftText).toContain('IGST @ 18%');
    expect(draftText).not.toContain('CONFIDENTIAL_COST_PRICE_INTERNAL_ONLY');

    // Issue quotation -> assigns real LCW-QUO-... code
    const sendRes = await app.fetch(
      new Request(`https://api.liftcraftworks.in/api/v1/quotations/${qId}/send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(sendRes.status).toBe(201);
    const sentJson = (await sendRes.json()) as {
      data: { quotationCode: string; status: string };
    };
    expect(sentJson.data.quotationCode).toMatch(/^LCW-QUO-/);
    expect(sentJson.data.status).toBe(QuotationStatus.SENT);

    // Download issued quotation PDF (attachment)
    const issuedPdfRes = await app.fetch(
      new Request(`https://api.liftcraftworks.in/api/v1/quotations/${qId}/pdf`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
      env,
    );
    expect(issuedPdfRes.status).toBe(200);
    expect(issuedPdfRes.headers.get('content-disposition')).toContain('attachment');
    const issuedText = extractWorkerPdfText(new Uint8Array(await issuedPdfRes.arrayBuffer()));
    expect(issuedText).toContain(sentJson.data.quotationCode);
    expect(issuedText).not.toContain('CONFIDENTIAL_COST_PRICE_INTERNAL_ONLY');
  });

  it('rejects unauthorized requests (401/403), missing customer (400), and invalid payloads (400)', async () => {
    const pool = new QuotationTestMongoPool();
    const { adminToken, restrictedToken, customerId } = await seedActors(pool);
    const app = createApp();
    const env = makeEnv(pool);

    // 401 unauthorized
    const unauthRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
      env,
    );
    expect(unauthRes.status).toBe(401);

    // 403 missing quotations.read / quotations.write
    const forbiddenRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${restrictedToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Test',
          items: [{ description: 'Item', quantity: 1, unitPrice: 100 }],
        }),
      }),
      env,
    );
    expect(forbiddenRes.status).toBe(403);

    // 400 invalid payload (empty items & discount > 100)
    const badPayloadRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          title: 'Bad',
          discountPercent: 150,
          items: [],
        }),
      }),
      env,
    );
    expect(badPayloadRes.status).toBe(400);

    // 400 missing customer altogether on save
    const missingCustomerRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Missing Customer Quote',
          items: [{ description: 'Lift', quantity: 1, unitPrice: 500000 }],
        }),
      }),
      env,
    );
    expect(missingCustomerRes.status).toBe(400);

    // 404 nonexistent customerId on save
    const unknownCustomerRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId: new ObjectId().toString(),
          title: 'Unknown Customer Quote',
          items: [{ description: 'Lift', quantity: 1, unitPrice: 500000 }],
        }),
      }),
      env,
    );
    expect(unknownCustomerRes.status).toBe(404);
  });

  it('previews CCTV_SECURITY and ELECTRICAL quotation PDFs with department specs and pricing', async () => {
    const pool = new QuotationTestMongoPool();
    const { adminToken, customerId } = await seedActors(pool);
    const app = createApp();
    const env = makeEnv(pool);

    const cctvRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          division: BusinessDivision.CCTV_SECURITY,
          title: '16-Channel 4K IP Surveillance Package',
          supplyType: GstSupplyType.INTRA_STATE,
          cctvSpecs: {
            systemType: 'IP Surveillance',
            cameraTechnology: 'IP PoE',
            cameraQuantity: '16 Cameras (10 Dome / 6 Bullet)',
            cameraResolution: '4K (8MP) ColorVu',
            dvrNvr: '16-Ch 2-Bay 4K PoE NVR',
            hardDisk: '8 TB Surveillance HDD',
            networkCable: 'Cat6 Shielded Armoured',
            powerSupply: '1 KVA Online UPS',
            remoteViewing: 'Enabled (P2P Cloud + Static IP)',
            retentionRequirement: '30 Days',
          },
          items: [
            {
              itemType: QuotationItemType.EQUIPMENT,
              description: '8MP IP Dome & Bullet Cameras (16 Nos) + 16-Ch PoE NVR',
              quantity: 1,
              unitPrice: 125000,
            },
          ],
        }),
      }),
      env,
    );
    expect(cctvRes.status).toBe(200);
    const cctvBytes = new Uint8Array(await cctvRes.arrayBuffer());
    const cctvText = extractWorkerPdfText(cctvBytes);
    expect(cctvText).toContain('CCTV');
    expect(cctvText).toContain('16-Ch 2-Bay 4K PoE NVR');
    expect(cctvText).toContain('8 TB Surveillance HDD');

    const elecRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations/preview-pdf', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          division: BusinessDivision.ELECTRICAL,
          title: '250 KVA Commercial LT Panel & Distribution Upgrade',
          supplyType: GstSupplyType.INTRA_STATE,
          electricalSpecs: {
            workCategory: 'LT Panel & Commercial Power Distribution',
            supplyType: '3-Phase',
            supplyVoltage: '415V 50Hz',
            connectedLoad: '180 KW',
            distributionPanel: 'CPRI Approved 400A MCCB Main LT Panel',
            cableMaterial: 'XLPE Armoured Aluminium 3.5 Core',
            earthingSystem: '4x Chemical Copper Pipe Earthing (< 1 Ohm)',
            rccbRcbo: '100mA / 30mA Industrial RCBO + SPD Type 1+2',
            generatorConnection: 'Yes - Auto Mains Failure (AMF)',
          },
          items: [
            {
              itemType: QuotationItemType.EQUIPMENT,
              description: 'Main LT Distribution Panel & Busbar Chamber',
              quantity: 1,
              unitPrice: 240000,
            },
          ],
        }),
      }),
      env,
    );
    expect(elecRes.status).toBe(200);
    const elecBytes = new Uint8Array(await elecRes.arrayBuffer());
    const elecText = extractWorkerPdfText(elecBytes);
    expect(elecText).toContain('ELECTRICAL');
    expect(elecText).toContain('CPRI Approved 400A MCCB Main LT Panel');
    expect(elecText).toContain('180 KW');
  });

  it('enforces department data isolation on quotations for restricted division staff', async () => {
    const pool = new QuotationTestMongoPool();
    const { customerId } = await seedActors(pool);
    const cctvRoleId = new ObjectId();
    const cctvStaffId = new ObjectId();
    const roles = pool.collections.get('roles') || [];
    roles.push({
      _id: cctvRoleId,
      name: UserRole.EMPLOYEE,
      permissionKeys: ['quotations.read', 'quotations.create'],
    });
    const users = pool.collections.get('users') || [];
    users.push({
      _id: cctvStaffId,
      fullName: 'CCTV Dept Lead',
      mobile: '9876500099',
      email: 'cctv.lead@liftcraftworks.in',
      userType: UserType.CRM_STAFF,
      status: UserStatus.ACTIVE,
      roleId: cctvRoleId,
      department: 'CCTV & Security',
      allowedDepartments: ['CCTV_SECURITY'],
      permissionOverrides: [],
      tokenVersion: 1,
    });
    pool.collections.set('quotations', [
      {
        _id: new ObjectId(),
        quotationNumber: 'LCW-QT-2026-0001',
        customerId: new ObjectId(customerId),
        division: BusinessDivision.LIFTS_ELEVATORS,
        title: 'Lift Quote',
        status: QuotationStatus.SENT,
        grandTotal: 900000,
        createdAt: new Date(),
      },
      {
        _id: new ObjectId(),
        quotationNumber: 'LCW-QT-2026-0002',
        customerId: new ObjectId(customerId),
        division: BusinessDivision.CCTV_SECURITY,
        title: 'CCTV Quote',
        status: QuotationStatus.SENT,
        grandTotal: 150000,
        createdAt: new Date(),
      },
    ]);

    const cctvToken = await signJwtHs256(
      {
        sub: String(cctvStaffId),
        userType: UserType.CRM_STAFF,
        roleName: UserRole.EMPLOYEE,
        permissionKeys: ['quotations.read', 'quotations.create'],
        tokenVersion: 1,
      },
      'a'.repeat(64),
      3600,
    );

    const app = createApp();
    const env = makeEnv(pool);

    const listRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations', {
        headers: { Authorization: `Bearer ${cctvToken}` },
      }),
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { data: { items: Array<{ division: string }> } };
    expect(listBody.data.items).toHaveLength(1);
    expect(listBody.data.items[0]?.division).toBe(BusinessDivision.CCTV_SECURITY);

    const crossListRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations?division=ELECTRICAL', {
        headers: { Authorization: `Bearer ${cctvToken}` },
      }),
      env,
    );
    expect(crossListRes.status).toBe(403);

    const crossCreateRes = await app.fetch(
      new Request('https://api.liftcraftworks.in/api/v1/quotations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cctvToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          customerId,
          division: BusinessDivision.ELECTRICAL,
          title: 'Unauthorized Electrical Quote',
          items: [{ description: 'Cable', quantity: 1, unitPrice: 10000 }],
        }),
      }),
      env,
    );
    expect(crossCreateRes.status).toBe(403);
  });
});
