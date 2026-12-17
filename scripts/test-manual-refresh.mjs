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
connected=true;ops=[{operation_id:'test',entity_type:'JOB_RESPONSE',payload_json:'{}',sync_status:'PENDING',created_at:'2026-12-17'}];await syncEngine.syncNow({pull:false});assert.deepEqual(calls,['/sync/push']);assert.equal(statuses.at(-1)[1],'SYNCED');console.log('PASS write pushes only, no pull');
ops=[];calls=[];await syncEngine.syncNow();assert.deepEqual(calls,['/sync/pull']);console.log('PASS explicit refresh pulls data');
let release;pendingNet=new Promise(r=>release=r);calls=[];events.length=0;const first=syncEngine.syncNow();await syncEngine.syncNow();assert.equal(events.length,1);release({isConnected:true,isInternetReachable:true});await first;assert.deepEqual(calls,['/sync/pull']);console.log('PASS concurrent taps deduplicate');
let fetches=0,fail=false;const stubFetch=async()=>{fetches++;return {ok:!fail,json:async()=>({success:true,data:[{id:1}]})}};
const cms=load(s.cms,['getPublishedPortfolio','getPublishedTestimonials'],{window:{},resolveWebsiteApiBaseUrl:()=> 'https://test/api/v1',resolveWebsiteApiOrigin:()=> 'https://test',fetch:stubFetch});
await Promise.all([cms.getPublishedPortfolio(),cms.getPublishedPortfolio()]);assert.equal(fetches,1);await cms.getPublishedPortfolio();assert.equal(fetches,1);console.log('PASS website concurrent/double navigation cache');
fail=true;await cms.getPublishedTestimonials();fail=false;await cms.getPublishedTestimonials();assert.equal(fetches,3);console.log('PASS CMS failed requests are not cached');
assert(!s.worker.includes('emit('));assert(!s.status.includes('useEffect('));assert(!s.auth.includes('syncEngine.syncNow'));assert(!s.crm.includes('}, [loading, user, pathname, hasPermission])'));console.log('PASS static background trigger guards');

assert(!s.globalSearch.includes('setTimeout(')); assert(s.globalSearch.includes('async function searchRecords()')); console.log('PASS CRM record search requires explicit submit');
