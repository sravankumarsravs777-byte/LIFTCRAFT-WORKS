import { describe, expect, it, vi } from 'vitest';
import { EJSON, ObjectId } from 'bson';
vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
import { createApp } from '../src';
import { signJwtHs256 } from '../src/lib/crypto';
import type { WorkerEnv } from '../src/types';

const oid = (n: number) => new ObjectId(n.toString(16).padStart(24, '0'));
type Doc = Record<string, any>;

function fixture() {
  const user1 = oid(1), user2 = oid(2), admin = oid(3), unauthorized = oid(4);
  const tech1 = oid(11), tech2 = oid(12), role = oid(13), noRole = oid(14);
  const project = oid(20), job = oid(21), assignment = oid(22), rejected = oid(23);
  const docs: Record<string, Doc[]> = {
    users: [
      { _id: user1, fullName: 'Tech One', userType: 'TECHNICIAN', status: 'ACTIVE', mobile: '9000000001' },
      { _id: user2, fullName: 'Tech Two', userType: 'TECHNICIAN', status: 'ACTIVE', mobile: '9000000002' },
      { _id: admin, fullName: 'Finance Admin', userType: 'CRM_STAFF', status: 'ACTIVE', roleId: role },
      { _id: unauthorized, fullName: 'Other CRM staff', userType: 'CRM_STAFF', status: 'ACTIVE', roleId: noRole },
    ],
    roles: [{ _id: role, name: 'ADMIN', permissionKeys: ['finance.read','finance.write'] }, { _id: noRole, name: 'EMPLOYEE', permissionKeys: [] }],
    technicians: [{ _id: tech1, userId: user1, technicianCode: 'T-001', firstName: 'Tech', lastName: 'One', verificationStatus: 'VERIFIED', isActive: true }, { _id: tech2, userId: user2, technicianCode: 'T-002', firstName: 'Tech', lastName: 'Two', verificationStatus: 'VERIFIED', isActive: true }],
    projects: [{ _id: project, projectCode: 'LCW-PRJ-0001', title: 'Example project' }],
    jobs: [{ _id: job, projectId: project, jobCode: 'LCW-JOB-0001', title: 'Example job' }],
    assignments: [{ _id: assignment, jobId: job, technicianId: tech1, status: 'ACCEPTED' }, { _id: rejected, jobId: job, technicianId: tech2, status: 'REJECTED' }],
    technicianPaymentSlips: [],
  };
  function match(row: Doc, filter: Doc): boolean {
    return Object.entries(filter).every(([k, v]) => {
      if (k === '$or') return v.some((f: Doc) => match(row, f));
      if (v && typeof v === 'object' && '$in' in v) return v.$in.some((i: unknown) => String(i) === String(row[k]));
      if (v && typeof v === 'object' && '$regex' in v) return new RegExp(v.$regex, v.$options).test(String(row[k]));
      return String(row[k]) === String(v);
    });
  }
  const get = (collection: string, raw: string) => (docs[collection] || []).filter(row => match(row, EJSON.parse(raw)));
  const pool = {
    findOne: vi.fn(async (collection: string, raw: string) => { const row = get(collection, raw)[0]; return row ? EJSON.stringify(row) : null; }),
    find: vi.fn(async (collection: string, raw: string, opts?: { skip?: number; limit?: number }) => EJSON.stringify(get(collection, raw).slice(opts?.skip || 0, opts?.limit === undefined ? undefined : (opts?.skip || 0) + opts.limit))),
    count: vi.fn(async (collection: string, raw: string) => get(collection, raw).length),
    insertOne: vi.fn(async (collection: string, raw: string) => {
      const row = EJSON.parse(raw);
      if ((docs[collection] || []).some(d => String(d._id) === String(row._id))) throw Error('duplicate');
      (docs[collection] ||= []).push(row);
      return EJSON.stringify({ insertedId: row._id, acknowledged: true });
    }),
    findOneAndUpdate: vi.fn(async (collection: string, raw: string, update: string) => {
      const row = get(collection, raw)[0]; if (!row) return null;
      Object.assign(row, EJSON.parse(update).$set);
      return EJSON.stringify(row);
    }),
  };
  const secret = 'a'.repeat(64);
  const env = { NODE_ENV: 'staging', MONGODB_URI: 'mongodb+srv://example.invalid/lcw_staging', JWT_ACCESS_SECRET: secret, JWT_REFRESH_SECRET: 'b'.repeat(64), KYC_ENCRYPTION_KEY: 'c'.repeat(64), MONGO_POOL: { idFromName: () => 'test', get: () => pool } } as unknown as WorkerEnv;
  const app = createApp();
  async function request(path: string, who?: ObjectId, method = 'GET', body?: unknown) {
    const token = who ? await signJwtHs256({ sub: String(who) }, secret, 600) : '';
    return app.fetch(new Request('https://example.invalid/api/v1' + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
  }
  return { docs, request, user1, user2, admin, unauthorized, assignment, rejected };
}

describe('technician project payment slips', () => {
  it('requires finance permissions, actual eligible assignment, exact cents, and idempotent issuance', async () => {
    const f = fixture();
    const base = '/finance/technician-payment-slips';
    const payload = { requestId: 'e2eeaca3-b99a-4cd8-9ef1-a5975e5ccaaa', assignmentId: String(f.assignment), amount: '1800.25', paymentType: 'MILESTONE', method: 'UPI', paidOn: '2025-12-01' };
    expect((await f.request(base, undefined, 'POST', payload)).status).toBe(401);
    expect((await f.request(base, f.user1, 'POST', payload)).status).toBe(403);
    expect((await f.request(base, f.unauthorized, 'POST', payload)).status).toBe(403);
    expect((await f.request(base, f.admin, 'POST', { ...payload, amount: '-1' })).status).toBe(400);
    expect((await f.request(base, f.admin, 'POST', { ...payload, assignmentId: String(f.rejected) })).status).toBe(400);
    const lookup = await f.request(base + '/assignments?projectCode=LCW-PRJ-0001', f.admin);
    expect(lookup.status).toBe(200);
    expect((await lookup.json() as any).data.assignments).toHaveLength(1);
    const issued = await f.request(base, f.admin, 'POST', payload);
    expect(issued.status).toBe(201);
    const slip = (await issued.json() as any).data;
    expect(slip.amountPaise).toBe(180025);
    expect(slip.technicianCode).toBe('T-001');
    expect((await f.request(base, f.admin, 'POST', payload)).status).toBe(200);
    expect(f.docs.technicianPaymentSlips).toHaveLength(1);
    expect((await f.request(base, f.admin, 'POST', { ...payload, amount: '20' })).status).toBe(409);
    expect(f.docs.technicianPaymentSlips).toHaveLength(1);
  });

  it('isolates slips by technician account, serves private authentic PDF and blocks voided downloads', async () => {
    const f = fixture();
    const base = '/finance/technician-payment-slips';
    const created = await f.request(base, f.admin, 'POST', { requestId: '045c58ba-5d54-41ac-9e73-ca963a880025', assignmentId: String(f.assignment), amount: '500.00', paymentType: 'ADVANCE', method: 'CASH', paidOn: '2025-12-01' });
    expect(created.status).toBe(201);
    const slip = (await created.json() as any).data;
    const mobile = '/technician/payment-slips';
    const own = await f.request(mobile, f.user1);
    expect(own.status).toBe(200);
    expect(own.headers.get('cache-control')).toContain('no-store');
    expect((await own.json() as any).data.items).toHaveLength(1);
    expect((await (await f.request(mobile, f.user2)).json() as any).data.items).toHaveLength(0);
    expect((await f.request(mobile + '/' + slip._id + '/download', f.user2)).status).toBe(404);
    const pdf = await f.request(mobile + '/' + slip._id + '/download', f.user1);
    expect(pdf.status).toBe(200);
    const data = (await pdf.json() as any).data;
    expect(atob(data.base64)).toContain('%PDF-1.4');
    expect(atob(data.base64)).toContain('INR 500.00');
    const crmPdf = await f.request(base + '/' + slip._id + '/pdf', f.admin);
    expect(crmPdf.headers.get('content-type')).toContain('application/pdf');
    expect(await crmPdf.text()).toContain('%PDF-1.4');
    expect((await f.request(base + '/' + slip._id + '/void', f.user1, 'POST', { reason: 'Wrong record' })).status).toBe(403);
    expect((await f.request(base + '/' + slip._id + '/void', f.admin, 'POST', { reason: 'Correction required' })).status).toBe(200);
    expect((await f.request(mobile + '/' + slip._id + '/download', f.user1)).status).toBe(404);
    expect((await (await f.request(mobile, f.user1)).json() as any).data.items[0].status).toBe('VOIDED');
  });
});
