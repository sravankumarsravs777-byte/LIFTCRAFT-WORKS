import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import { EJSON, ObjectId } from 'bson';
import { BlogCategory, BusinessDivision, TestimonialCategory, UserRole, UserStatus, UserType, WebsiteContentStatus as Status } from '@lcw/shared';
import { cmsAdminRoutes } from '../src/routes/cms-admin';
import { publicCmsRoutes } from '../src/routes/public-cms';
import { COLLECTIONS } from '../src/lib/db';
import { signJwtHs256 } from '../src/lib/crypto';
import type { AppVariables, WorkerEnv } from '../src/types';

type Doc = Record<string, any>;
const equal = (a: unknown, b: unknown) => a instanceof ObjectId || b instanceof ObjectId
  ? String(a) === String(b) : a === b;
function matches(doc: Doc, filter: Doc): boolean {
  return Object.entries(filter).every(([key, value]) => {
    if (key === '$or') return value.some((item: Doc) => matches(doc, item));
    if (key === '$and') return value.every((item: Doc) => matches(doc, item));
    if (value && typeof value === 'object' && !(value instanceof ObjectId)) {
      if ('$ne' in value) return !equal(doc[key], value.$ne);
      if ('$lte' in value) return doc[key] != null && doc[key] <= value.$lte;
    }
    return equal(doc[key], value);
  });
}

// Auth middleware, WorkerDb serialization, admin handlers and public handlers are real.
// Only the Durable Object's MongoDB RPC boundary is replaced by an isolated in-memory store.
async function fixture() {
  const userId = new ObjectId(), roleId = new ObjectId();
  const rows = new Map<string, Doc[]>([
    [COLLECTIONS.USERS, [{_id:userId,roleId,fullName:'CMS regression',mobile:'0000000000',userType:UserType.CRM_STAFF,status:UserStatus.ACTIVE}]],
    [COLLECTIONS.ROLES, [{_id:roleId,name:UserRole.SUPER_ADMIN,permissionKeys:[]}]],
  ]);
  const list = (name: string) => {if (!rows.has(name)) rows.set(name, []); return rows.get(name)!;};
  const project = (doc: Doc, options?: Doc) => options?.projection
    ? Object.fromEntries(Object.entries(doc).filter(([key]) => key === '_id' || options.projection[key] === 1)) : doc;
  const pool = {
    findOne: async (name:string, filter:string, options?:Doc) => {
      const doc = list(name).find(d => matches(d,EJSON.parse(filter)));
      return doc ? EJSON.stringify(project(doc, options)) : null;
    },
    find: async (name:string, filter:string, options?:Doc) =>
      EJSON.stringify(list(name).filter(d=>matches(d,EJSON.parse(filter))).slice(0,options?.limit ?? undefined).map(d=>project(d,options))),
    insertOne: async (name:string, data:string) => {
      const id = new ObjectId(); list(name).push({ ...EJSON.parse(data),_id:id }); return EJSON.stringify({insertedId:id,acknowledged:true});
    },
    findOneAndUpdate: async (name:string, filter:string, update:string) => {
      const row=list(name).find(d=>matches(d,EJSON.parse(filter))); if(!row) return null;
      const changes=EJSON.parse(update); Object.assign(row,changes.$set || {});
      for (const [key, value] of Object.entries(changes.$inc || {})) row[key]=(row[key] || 0)+Number(value);
      return EJSON.stringify(row);
    },
    deleteOne: async (name:string,filter:string) => {
      const arr=list(name), idx=arr.findIndex(d=>matches(d,EJSON.parse(filter)));
      if(idx<0)return {deletedCount:0};arr.splice(idx,1);return {deletedCount:1};
    },
    nextCode: async (_key:string,prefix:string)=>prefix+'QA-001',
  };
  const secret='cms-regression-only-secret-not-a-real-credential';
  const env={JWT_ACCESS_SECRET:secret,MONGO_POOL:{idFromName:()=> 'mock',get:()=>pool}} as unknown as WorkerEnv;
  const app=new Hono<{Bindings:WorkerEnv;Variables:AppVariables}>();
  app.route('/cms',cmsAdminRoutes);app.route('/public/cms',publicCmsRoutes);
  const token=await signJwtHs256({sub:String(userId),userType:UserType.CRM_STAFF},secret,300);
  async function request(path:string, method='GET', body?:Doc, auth=true) {
    const response=await app.fetch(new Request('https://test.example'+path,{method,headers:{...(auth?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})}),env);
    return {status:response.status,cache:response.headers.get('cache-control'),json:await response.json() as any};
  }
  return {admin:(path:string,method='GET',body?:Doc)=>request('/cms'+path,method,body),pub:(path:string)=>request('/public/cms'+path,'GET',undefined,false),request};
}

describe('CMS admin-to-public publication lifecycle',()=>{
  it('page draft → published → update image and text → unpublish → republish → delete',async()=>{
    const {admin,pub}=await fixture();
    const section={key:'hero',type:'HERO',heading:'Before',mediaUrl:'/images/first.jpg'};
    const created=await admin('/pages','POST',{slug:'qa-test-page',title:'Test',sections:[section],status:Status.DRAFT});
    expect(created.status).toBe(201);const id=created.json.data._id;
    expect((await pub('/pages/qa-test-page')).status).toBe(404);
    expect((await admin('/pages/'+id,'PATCH',{status:Status.PUBLISHED})).status).toBe(200);
    expect((await pub('/pages/qa-test-page')).json.data.sections[0].heading).toBe('Before');
    expect((await admin('/pages/'+id,'PATCH',{sections:[{...section,heading:'After',mediaUrl:'/images/second.jpg'}]})).status).toBe(200);
    const updated=await pub('/pages/qa-test-page');
    expect(updated.cache).toBe('no-store');expect(updated.json.data.sections[0]).toMatchObject({heading:'After',mediaUrl:'/images/second.jpg'});
    expect((await admin('/pages/'+id+'/publish-status','POST',{status:Status.UNPUBLISHED})).status).toBe(201);
    expect((await pub('/pages/qa-test-page')).status).toBe(404);
    await admin('/pages/'+id+'/publish-status','POST',{status:Status.PUBLISHED});
    expect((await admin('/pages/'+id,'DELETE')).status).toBe(200);
    expect((await pub('/pages/qa-test-page')).status).toBe(404);
  });
  it('portfolio changes and removed media are visible on the very next read',async()=>{
    const {admin,pub}=await fixture();
    const created=await admin('/portfolio','POST',{title:'QA project',description:'Test project',location:'Test',category:Object.values(BusinessDivision)[0],status:Status.PUBLISHED,coverImageUrl:'/images/first.jpg',videoItems:[{url:'https://youtu.be/dQw4w9WgXcQ',caption:'Test'}]});
    expect(created.status).toBe(201);const id=created.json.data._id;
    expect((await pub('/portfolio')).json.data[0].title).toBe('QA project');
    expect((await admin('/portfolio/'+id,'PATCH',{title:'Revised project',coverImageUrl:'/images/second.jpg',videoItems:[]})).status).toBe(200);
    expect((await pub('/portfolio')).json.data[0]).toMatchObject({title:'Revised project',coverImageUrl:'/images/second.jpg',videoItems:[]});
    expect((await admin('/portfolio/'+id,'DELETE')).status).toBe(200);
    expect((await pub('/portfolio')).json.data).toEqual([]);
  });
  it('testimonials respect consent and disappear upon removal',async()=>{
    const {admin,pub}=await fixture();
    const created=await admin('/testimonials','POST',{category:Object.values(TestimonialCategory)[0],customerDisplayName:'QA fixture',serviceCategory:'Test',quote:'Before',consentApproved:false,status:Status.PUBLISHED});
    expect(created.status).toBe(201);const id=created.json.data._id;
    expect((await pub('/testimonials')).json.data).toEqual([]);
    expect((await admin('/testimonials/'+id+'/approve','POST',{consentApproved:true,publish:true})).status).toBe(201);
    expect((await pub('/testimonials')).json.data[0].quote).toBe('Before');
    expect((await admin('/testimonials/'+id,'PATCH',{quote:'After'})).status).toBe(200);
    expect((await pub('/testimonials')).json.data[0].quote).toBe('After');
    expect((await admin('/testimonials/'+id,'DELETE')).status).toBe(200);
    expect((await pub('/testimonials')).json.data).toEqual([]);
  });
  it('blog list and detail both reflect article edits and deletion',async()=>{
    const {admin,pub}=await fixture();
    const created=await admin('/blog','POST',{slug:'qa-article',title:'Before',category:Object.values(BlogCategory)[0],excerpt:'Test',contentHtml:'<p>Before</p>',status:Status.PUBLISHED});
    expect(created.status).toBe(201);const id=created.json.data._id;
    expect((await pub('/blog')).json.data[0].title).toBe('Before');
    expect((await pub('/blog/qa-article')).json.data.post.contentHtml).toContain('Before');
    expect((await admin('/blog/'+id,'PATCH',{title:'After',contentHtml:'<p>After</p>'})).status).toBe(200);
    expect((await pub('/blog')).json.data[0].title).toBe('After');
    expect((await pub('/blog/qa-article')).json.data.post.contentHtml).toContain('After');
    expect((await admin('/blog/'+id,'DELETE')).status).toBe(200);
    expect((await pub('/blog')).json.data).toEqual([]);
    expect((await pub('/blog/qa-article')).status).toBe(404);
  });
});
