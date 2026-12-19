import {stripTypeScriptTypes} from 'node:module'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import fs from 'node:fs';
const paths = {
  sync: 'apps/technician-android/src/sync/sync-engine.ts',
  cms: 'apps/website/lib/cms-api.ts',
  crm: 'apps/crm/components/CrmShell.tsx',
  globalSearch: 'apps/crm/components/GlobalSearch.tsx',
  worker: 'apps/technician-android/android/app/src/main/java/com/liftcraftworks/technician/LcwSyncWorker.kt',
  auth: 'apps/technician-android/src/services/auth-context.tsx',
  status: 'apps/technician-android/src/screens/auth/VerificationStatusScreen.tsx',
};
const s = Object.fromEntries(Object.entries(paths).map(([key, path]) => [
  key, fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8')
]));
function load(src, names, context){
  const code=stripTypeScriptTypes(src.replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,''),{mode:'transform'});
  const sandbox=vm.createContext({...context,console,Date,Math,JSON,Promise,Set,Map,AbortController,setTimeout,clearTimeout,encodeURIComponent});
  vm.runInContext(code+'\nthis.target = {'+names.join(',')+'};',sandbox);return sandbox.target;
}
const events=[];let connected=true, calls=[], pendingNet=null;
const NetInfo={fetch:async()=>{events.push('connectivity');return pendingNet||{isConnected:connected,isInternetReachable:connected}},addEventListener:()=>{throw Error('unexpected network event subscription')}};
const statuses=[];let ops=[];const offlineDb={getSession:async()=>({verificationStatus:'VERIFIED',isActive:true}),getAllSyncOperations:async()=>ops,getPendingMediaForOperation:async()=>[],updateOperationStatus:async(...args)=>statuses.push(args),savePulledDelta:async()=>{}};
const SyncStatus={PENDING:'PENDING',FAILED:'FAILED',SYNCED:'SYNCED',UPLOADING:'UPLOADING',RETRY_REQUIRED:'RETRY_REQUIRED'};
const mobileApiFetch=async(path)=>{calls.push(path);return path==='/sync/push'?{results:[{status:'SYNCED'}]}:{serverTimestamp:'2026-12-17',jobs:[]}};
const {syncEngine}=load(s.sync,['syncEngine'],{NetInfo,offlineDb,SyncStatus,mobileApiFetch,NativeModules:{LcwWorkManager:{cancelScheduledSync:async()=>events.push('cancelled')}}});
await syncEngine.init();assert.deepEqual(events,['cancelled']);assert.equal(calls.length,0); console.log('PASS init cancels old jobs, no API/reconnect subscription');
connected=false;assert.equal((await syncEngine.syncNow()).skippedOffline,true);assert.equal(calls.length,0);console.log('PASS offline retains queue, no API call');
connected=true;ops=[{operation_id:'test',entity_type:'JOB_RESPONSE',payload_json:'{}',sync_status:'PENDING',created_at:'2026-12-17'}];ops.push({...ops[0],operation_id:'other'});await syncEngine.syncNow({pull:false,operationIds:['test']});assert.deepEqual(calls,['/sync/push']);assert.equal(statuses.filter(s=>s[0]==='other').length,0);assert.equal(statuses.at(-1)[1],'SYNCED');console.log('PASS write pushes only, no pull');
ops=[];calls=[];await syncEngine.syncNow();assert.deepEqual(calls,['/sync/pull']);console.log('PASS explicit refresh pulls data');
calls=[];ops=[{operation_id:'other',entity_type:'JOB_RESPONSE',payload_json:'{}',sync_status:'PENDING',created_at:'2026-12-17'}];await syncEngine.syncNow({scope:'notifications',push:false});assert.deepEqual(calls,['/sync/pull?scope=notifications']);ops=[];console.log('PASS selected read does not push unrelated drafts');
let release;pendingNet=new Promise(r=>release=r);calls=[];events.length=0;const first=syncEngine.syncNow();await syncEngine.syncNow();assert.equal(events.length,1);release({isConnected:true,isInternetReachable:true});await first;assert.deepEqual(calls,['/sync/pull']);console.log('PASS concurrent taps deduplicate');
let fetches=0,fail=false,publishedRows=[{id:1,title:'Original'}];const stubFetch=async()=>{fetches++;return {ok:!fail,json:async()=>({success:true,data:publishedRows})}};
const cms=load(s.cms,['getPublishedPortfolio','getPublishedTestimonials'],{window:{},resolveWebsiteApiBaseUrl:()=> 'https://test/api/v1',resolveWebsiteApiOrigin:()=> 'https://test',fetch:stubFetch});
await Promise.all([cms.getPublishedPortfolio(),cms.getPublishedPortfolio()]);assert.equal(fetches,1); publishedRows=[{id:1,title:'Updated'}]; assert.equal((await cms.getPublishedPortfolio())[0].title,'Updated');assert.equal(fetches,2); publishedRows=[];assert.equal((await cms.getPublishedPortfolio()).length,0);assert.equal(fetches,3);console.log('PASS website deduplicates concurrent reads, later requests reflect edits and deletions');
fail=true;await cms.getPublishedTestimonials();fail=false;await cms.getPublishedTestimonials();assert.equal(fetches,5);console.log('PASS CMS failed requests are not cached');
assert(!s.worker.includes('emit('));assert(!s.status.includes('useEffect('));assert(!s.auth.includes('syncEngine.syncNow'));assert(!s.crm.includes('}, [loading, user, pathname, hasPermission])'));console.log('PASS static background trigger guards');

assert(!s.globalSearch.includes('setTimeout(')); assert(s.globalSearch.includes('async function searchRecords()')); console.log('PASS CRM record search requires explicit submit');

// Regression: the previous Employees render loop was caused by an effect depending
// on a new table object whose callback reloaded that table and set secondary rows.
const employees = fs.readFileSync(new URL('../apps/crm/app/employees/page.tsx', import.meta.url), 'utf8');
assert(!employees.includes('loadData'));
assert(!/useEffect\(\s*\(\)\s*=>\s*\{\s*(?:void\s+)?(?:loadSection|refreshCurrentTab|staffTable\.reload)\(/.test(employees));
assert(employees.includes("if (inFlight.current.has(section)) return;"));
assert(employees.includes("inFlight.current.delete(section);"));
assert(employees.includes('onClick={refreshCurrentTab}'));
assert(!employees.includes('Promise.all('));
const tableSearch = fs.readFileSync(new URL('../apps/crm/components/ui/TableSearch.tsx', import.meta.url), 'utf8');
assert(!tableSearch.includes('setTimeout('));
assert(tableSearch.includes('onClick={() => onChange(draft)}'));
const documentsPage = fs.readFileSync(new URL('../apps/crm/app/documents/page.tsx', import.meta.url), 'utf8');
assert(!documentsPage.includes('[studioCustomerId, termsText,'));
assert(documentsPage.includes("enabled: tab === 'repository'")); assert(documentsPage.includes('if (uploadOpen) void loadFormOptions'));
const financePage = fs.readFileSync(new URL('../apps/crm/app/finance/page.tsx', import.meta.url), 'utf8');
assert(!/\},\s*\[\s*invCustomerId,\s*advCustomerId,\s*stmtCustomerId,/.test(financePage));
assert(financePage.includes("tabReady && canFinanceEnabled && tab === 'invoices'")); assert(!financePage.includes('void loadFinance(false)'));
console.log('PASS CRM Employees render loop removed; explicit refresh and single-flight guard; forms and search no longer trigger background reads');

// Execute the actual section loader with mock API and React-state setters (no live calls).
const loaderSource = employees.slice(employees.indexOf('async function loadSection'), employees.indexOf('  function refreshCurrentTab'));
const sectionCalls = []; const sectionStates = {}; let releaseSection; let failSection = false;
const {loadSection} = load(loaderSource, ['loadSection'], {
  loading: false, user: {id: 'test'}, canReadEmployees: true, canWrite: true,
  inFlight: {current: new Set()}, setSectionStatus: update => Object.assign(sectionStates, update(sectionStates)), setError: () => {},
  apiFetch: async path => { sectionCalls.push(path); if (failSection) throw Error('quota'); return new Promise(resolve => { releaseSection = resolve; }); },
  normalizePaginatedPayload: value => ({data: value}), setPermissionsCatalog: () => {}, setAttendanceRows: () => {}, setLeaveRows: () => {},
});
assert.equal(sectionCalls.length, 0);
const attendanceRequest = loadSection('attendance'); await loadSection('attendance');
assert.deepEqual(sectionCalls, ['/employees/attendance?limit=100']);
releaseSection([]); await attendanceRequest; assert.equal(sectionStates.attendance, 'ready');
failSection = true; await loadSection('leaves'); assert.equal(sectionStates.leaves, 'error');
failSection = false; const leavesRequest = loadSection('leaves'); releaseSection([]); await leavesRequest;
assert.deepEqual(sectionCalls, ['/employees/attendance?limit=100', '/employees/leaves?limit=100', '/employees/leaves?limit=100']);
assert.equal(sectionStates.leaves, 'ready');
console.log('PASS actual Employees section loader: no initial request, double-click dedupe, failed request requires manual retry, no unrelated endpoints');

// Dashboard must not issue any request on mount, and a manual refresh is exactly one endpoint.
const dashboardPage = fs.readFileSync(new URL('../apps/crm/app/page.tsx', import.meta.url), 'utf8');
assert.equal((dashboardPage.match(/useEffect\(/g) || []).length, 0);
assert(dashboardPage.includes("if (tile.key === 'overview')"));
assert(dashboardPage.includes("onClick={() => void refreshSection('summary')}"));
assert(dashboardPage.includes('disabled={loadingData || !canDashboard}'));
assert(!dashboardPage.includes('Online Mode • Manual refresh'));
assert(!dashboardPage.includes('Select Refresh dashboard to load live totals.'));
assert(!dashboardPage.includes('NOT LOADED'));
assert(!dashboardPage.includes('Promise.all(requests)'));
const dashLoaderSource = dashboardPage.slice(dashboardPage.indexOf('async function refreshSection'), dashboardPage.indexOf('  const detailSections'));
const dashboardCalls = [];
let resolveDash;
const {refreshSection} = load(dashLoaderSource, ['refreshSection'], {
  canDashboard: true, canEnquiries: true, canQuotations: true, canFinance: true, canTechnicians: true, canVerifyTech: true, canProjects: true, workspace: 'finance',
  loading: false, user: {id: 'mock'}, requestsInFlight: {current: new Set()}, setSectionStates: () => {}, setError: () => {},
  apiFetch: path => { dashboardCalls.push(path); return new Promise(resolve => { resolveDash = resolve; }); },
  setSummary: () => {}, setEnquiries: () => {}, setQuotations: () => {}, setFinanceExtra: () => {},
  setInvoices: () => {}, setTechnicians: () => {}, setPendingTechRequests: () => {}, setExpiringAmcs: () => {},
});
assert.equal(dashboardCalls.length, 0);
const dashboardRequest = refreshSection('summary'); await refreshSection('summary');
assert.deepEqual(dashboardCalls, ['/dashboard/summary']);
resolveDash({}); await dashboardRequest;
const financeRequest = refreshSection('finance'); resolveDash({}); await financeRequest;
assert.deepEqual(dashboardCalls, ['/dashboard/summary', '/finance/summary']);
assert(!s.globalSearch.includes('setTimeout('));
for (const name of ['customers','enquiries','quotations','projects','jobs','finance']) {
  assert(s.globalSearch.includes("scope === '" + name + "' && hasPermission("));
}
const reports = fs.readFileSync(new URL('../apps/crm/app/reports/page.tsx', import.meta.url), 'utf8');
for (const name of ['sites','technicians','jobs','materials','amc']) assert(reports.includes("enabled: tab === '" + name + "'"));
const materials = fs.readFileSync(new URL('../apps/crm/app/materials/page.tsx', import.meta.url), 'utf8');
assert(materials.includes("enabled: tab === 'requests'"));
assert(materials.includes("enabled: tab === 'transactions'"));
assert(!materials.includes('loadData();\n  }, [loadData])'));
console.log('PASS targeted dashboard one-endpoint refresh, selected-record search, department tab isolation');

// Execute the actual authenticated GET coalescer with mock sessions and transport.
const clientCode = fs.readFileSync(new URL('../apps/crm/modules/api-client.ts', import.meta.url), 'utf8');
const coalescer = clientCode.slice(clientCode.indexOf('const inFlightReads ='), clientCode.indexOf('export async function fetchPaginated'));
let clientCalls = 0, finishGet, mockToken = 'test-session';
const {apiFetch: coalescedFetch} = load(coalescer, ['apiFetch'], {
  getStoredTokens: () => ({accessToken: mockToken}),
  apiFetchOnce: async (path, options) => {
    clientCalls++;
    if (options.method === 'POST') return {ok: true};
    return new Promise(resolve => { finishGet = resolve; });
  },
});
const firstRead = coalescedFetch('/example');
const secondRead = coalescedFetch('/example');
assert.equal(clientCalls, 1);
finishGet({ok:true}); await Promise.all([firstRead, secondRead]);
const manualRead = coalescedFetch('/example'); assert.equal(clientCalls, 2);
finishGet({ok:true}); await manualRead;
await Promise.all([coalescedFetch('/example', {method:'POST'}), coalescedFetch('/example', {method:'POST'})]);
assert.equal(clientCalls, 4);
mockToken = 'another-test-session';
const newSessionRead = coalescedFetch('/example'); assert.equal(clientCalls, 5); finishGet({ok:true}); await newSessionRead;
console.log('PASS concurrent same-session GET deduplication; later manual refresh and writes remain independent');

const slipApp = fs.readFileSync(new URL('../apps/technician-android/src/screens/account/PaymentSlipsScreen.tsx', import.meta.url), 'utf8');
const slipCrm = fs.readFileSync(new URL('../apps/crm/app/finance/TechnicianPaymentSlips.tsx', import.meta.url), 'utf8');
assert(!/useEffect\s*\(|setInterval\s*\(|useFocusEffect\s*\(/.test(slipApp));
assert(!/useEffect\s*\(|setInterval\s*\(/.test(slipCrm));
assert(slipApp.includes("'/technician/payment-slips?page='") && slipApp.includes('savePdf('));
assert(slipCrm.includes('Find assigned technicians') && slipCrm.includes('Load / Refresh'));
console.log('PASS technician payment slips require explicit load, issue, refresh or download');

const departmentSource=fs.readFileSync(new URL('../backend/worker/src/lib/technician-department.ts',import.meta.url),'utf8');
const BusinessDivision={LIFTS_ELEVATORS:'LIFTS_ELEVATORS',CCTV_SECURITY:'CCTV_SECURITY',ELECTRICAL:'ELECTRICAL'};
const {registrationDivision,technicianDivisions}=load(departmentSource,['registrationDivision','technicianDivisions'],{BusinessDivision});
assert.equal(registrationDivision('CCTV & Security'),BusinessDivision.CCTV_SECURITY);assert.equal(registrationDivision('Electrical Services'),BusinessDivision.ELECTRICAL);assert.equal(registrationDivision('Other'),undefined);assert.deepEqual(Array.from(technicianDivisions({department:'Electrical Services',specializations:['LIFTS_ELEVATORS']})),['ELECTRICAL']);assert.deepEqual(Array.from(technicianDivisions({specializations:['bogus']})),[]);console.log('PASS department normalization and legacy incorrect elevator assignment repair');
const mapSource=fs.readFileSync(new URL('../backend/worker/src/lib/google-maps-url.ts',import.meta.url),'utf8');const {isGoogleMapsUrl}=load(mapSource,['isGoogleMapsUrl'],{URL});assert(isGoogleMapsUrl('https://maps.app.goo.gl/example'));assert(isGoogleMapsUrl('https://www.google.com/maps/place/example'));assert(!isGoogleMapsUrl('https://maps.app.goo.gl.evil.test/example'));assert(!isGoogleMapsUrl('javascript:alert(1)'));assert(!isGoogleMapsUrl('https://www.google.com@evil.test/maps'));console.log('PASS site map allowlist');
