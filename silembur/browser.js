'use strict';

const pagesSession = window.PortalSession?.configure({
  apiUrl: window.PORTAL_CONFIG?.apiUrl,
  loginUrl: '../portal/'
});
const pagesPortalUrl = new URL('../portal/',location.href).href;
const pagesApiPattern = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

async function pagesRemoteTransport(request) {
  if (request.action === 'auth.logout') {
    await pagesSession.logout(false);
    location.replace(pagesPortalUrl);
    return {revoked:true};
  }
  if (request.action === 'profile.media') {
    const url = window.PORTAL_CONFIG?.appApis?.PERJADIN;
    if (!pagesApiPattern.test(url || '')) return {enabled:false};
    return pagesSession.callApp(url,'profile.get',request.payload);
  }
  const url = window.SILEMBUR_CONFIG?.apiUrl;
  if (!pagesApiPattern.test(url || '')) {
    throw Object.assign(new Error('URL Apps Script SILEMBUR belum diisi.'),{code:'CONFIG_INCOMPLETE'});
  }
  let result;
  try {
    result = await pagesSession.callApp(url,'silembur.rpc',{request});
  } catch (error) {
    // A POST may have reached the server before the connection failed. Preserve the retry key.
    if (['NETWORK','BAD_RESPONSE'].includes(error.code)) error.code = 'TRANSPORT';
    throw error;
  }
  if (result?.requestId === request.requestId) {
    ui.rpcBackendTimings.set(request.requestId,{serverMs:Number.isFinite(result.serverMs) ? result.serverMs : null,cacheHit:false});
  }
  if (result?.ok) return result.data;
  throw Object.assign(new Error(result?.error?.message || 'Respons API SILEMBUR tidak valid.'),
    result?.error || {code:'TRANSPORT'});
}

const pagesReadCache = new Map();
const cachedPageReads = new Set(['ui.bootstrap','submission.list','submission.get','submission.form','master.employeeOptions',
  'report.list','report.photos','report.previewPdf','report.archiveFile','document.list','master.list','dashboard.get','budget.summary','calendar.list',
  'profile.media','document.download','document.openPdf']);
const uncachedPageReads = new Set(['ui.navigationSnapshot','notification.read','ui.context','ui.navigation','auth.me','document.preview','attachment.download']);
const submissionReads = ['ui.bootstrap','dashboard.get','submission.list','submission.get','submission.form'];
const reportReads = ['ui.bootstrap','dashboard.get','report.list','report.photos','report.previewPdf'];
const affectedPageReads = {
  'submission.saveDraft':submissionReads, 'submission.sendDraft':submissionReads,'submission.submit':submissionReads,
  'submission.adjust':[...submissionReads,'budget.summary','document.list','document.openPdf','document.download',...reportReads],
  'submission.lock':submissionReads,
  'approval.finalize':[...submissionReads,'budget.summary','document.list',...reportReads],
  'budget.update':['ui.bootstrap','dashboard.get','budget.summary'],
  'report.save':reportReads,'report.send':reportReads,'report.return':reportReads,
  'attachment.upload':reportReads,'document.generate':['document.list'],'master.activate':['master.list','master.employeeOptions','ui.bootstrap','dashboard.get']
};
let pagesReadAccount=null, pagesSessionMarker=null, pagesWritesPending=0, cacheDatabasePromise, cacheQueue=Promise.resolve();
const pagesReadIndex=new Map();
const cacheMetaKey='silembur:v3:metadata';
const reportPreviewFormat=3;
const sharedSpklFormat=1;
const sharedSpklCacheActions=new Set(['document.list','document.openPdf','document.download']);
const diskKey=key=>'silembur:v3:entry:'+key;
function pagesActiveReadAccount() {
  const session=pagesSession?.current();
  if (!session?.accessToken || session.mustChangePassword || !session.profile?.username) return null;
  return JSON.stringify([session.profile.username,session.profile.role ?? null,session.modules ?? null]);
}
async function sessionCacheMarker(session=pagesSession?.current()) {
  if (!session?.refreshToken) return null;
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(session.refreshToken));
  return [...new Uint8Array(bytes)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
function cacheDatabase() {
  if (!cacheDatabasePromise) cacheDatabasePromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open('silembur-cache-v11',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('snapshots');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(new Error('Cache sedang digunakan.'));
  });
  return cacheDatabasePromise;
}
async function cacheStore(mode,work) {
  try {
    const db=await cacheDatabase();
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('snapshots',mode),request=work(tx.objectStore('snapshots'));
      tx.oncomplete=()=>resolve(request?.result);
      tx.onabort=tx.onerror=()=>reject(tx.error);
    });
  }catch (_) {return undefined;}
}
function pagesReadKey(account,action,payload) {
  return JSON.stringify([account,action,Object.keys(payload).sort().map(key=>[key,payload[key]])]);
}
function makeMemoryEntry(action,data,stale=false) {
  return {action,data,stale,ready:true,promise:Promise.resolve(data)};
}
function setPageEntry(key,action,data,stale=false,readVersion) {
  if (action==='report.photos') readVersion=photoReadVersion(data);
  pagesReadIndex.set(key,{action,stale,...(readVersion ? {readVersion} : {}),...(action==='document.openPdf'&&data?.documentId?{documentId:data.documentId}:{})});
  pagesReadCache.set(key,makeMemoryEntry(action,data,stale));
}
function erasePageEntry(key) {
  pagesReadIndex.delete(key);pagesReadCache.delete(key);
}
// Store only changed entries. The metadata contains small keys and a write-in-progress
// marker, so a large PDF is never serialized again when another menu is saved.
function persistPageReads(changed=[],removed=[],navigationState) {
  if (!pagesReadAccount || !pagesSessionMarker) return Promise.resolve();
  const meta={release:3,reportPreviewFormat,sharedSpklFormat,account:pagesReadAccount,marker:pagesSessionMarker,pending:pagesWritesPending>0,index:[...pagesReadIndex]};
  const values=changed.map(key=>[key,pagesReadCache.get(key)]).filter(([,entry])=>entry?.ready)
    .map(([key,entry])=>[diskKey(key),entry.data]);
  const deletes=removed.map(diskKey);
  cacheQueue=cacheQueue.then(async()=>{
    const saved=await cacheStore('readwrite',store=>{
      for(const key of deletes)store.delete(key);
      for(const [key,data] of values)store.put(data,key);
      if (navigationState===null) store.delete(savedNavigationKey);
      else if (navigationState) store.put(navigationState,savedNavigationKey);
      return store.put(meta,cacheMetaKey);
    });
    if(saved===undefined)await cacheStore('readwrite',store=>store.clear());
  });
  return cacheQueue;
}
function clearSilemburPageCache() {
  resetNavigationSnapshot();
  pagesReadCache.clear();pagesReadIndex.clear();
  if (typeof ui!=='undefined') ui.initialDashboard=null;
  cacheQueue=cacheQueue.then(()=>cacheStore('readwrite',store=>store.clear()));
  return cacheQueue;
}
async function loadDiskEntry(key) {
  const info=pagesReadIndex.get(key);
  if(!info)return null;
  const data=await cacheStore('readonly',store=>store.get(diskKey(key)));
  if(data===undefined || pagesReadIndex.get(key)!==info)return null;
  const entry=makeMemoryEntry(info.action,data,info.stale);
  pagesReadCache.set(key,entry);
  return entry;
}
async function initializeSilemburPageCache() {
  try {for (const key of ['silembur:read-cache:v7','silembur:read-cache:v8','silembur:read-cache:v9','silembur:pdf-cache:v9']) sessionStorage.removeItem(key);}catch (_) { /* Old cache is optional. */ }
  pagesReadAccount=pagesActiveReadAccount();
  try {pagesSessionMarker=await sessionCacheMarker();}catch (_) {pagesSessionMarker=null;}
  if (!pagesReadAccount || !pagesSessionMarker) return;
  let meta=await cacheStore('readonly',store=>store.get(cacheMetaKey));
  if(!meta) {
    // One-time migration of the previous combined snapshot. Keep immutable PDFs
    // and menu data, but regenerate saved report previews with the current layout.
    const legacy=await cacheStore('readonly',store=>store.get(pagesReadAccount));
    if(legacy?.release===2&&legacy.marker===pagesSessionMarker&&!legacy.pending&&Array.isArray(legacy.entries)){
      const entries=legacy.entries.filter(([key,action])=>cachedPageReads.has(action)&&action!=='report.previewPdf'&&!sharedSpklCacheActions.has(action)&&JSON.parse(key)[0]===pagesReadAccount);
      for(const [key,action] of entries)pagesReadIndex.set(key,{action,stale:false});
      meta={release:3,reportPreviewFormat,sharedSpklFormat,account:pagesReadAccount,marker:pagesSessionMarker,pending:false,index:[...pagesReadIndex]};
      await cacheStore('readwrite',store=>{
        for(const [key,,data] of entries)store.put(data,diskKey(key));
        store.delete(pagesReadAccount);return store.put(meta,cacheMetaKey);
      });
    }
  }
  if (meta?.release!==3 || meta.account!==pagesReadAccount || meta.marker!==pagesSessionMarker || meta.pending || !Array.isArray(meta.index)) {
    pagesReadIndex.clear();await cacheStore('readwrite',store=>store.clear());return;
  }
  const obsolete=[];
  for (const [key,info] of meta.index) {
    if(cachedPageReads.has(info.action)&&JSON.parse(key)[0]===pagesReadAccount&&
      (info.action!=='report.previewPdf'||meta.reportPreviewFormat===reportPreviewFormat)&&
      (!sharedSpklCacheActions.has(info.action)||meta.sharedSpklFormat===sharedSpklFormat))pagesReadIndex.set(key,info);
    else obsolete.push(key);
  }
  if(obsolete.length||meta.reportPreviewFormat!==reportPreviewFormat||meta.sharedSpklFormat!==sharedSpklFormat)await persistPageReads([],obsolete);

}
async function observePageReadAccount(account,session=pagesSession?.current()) {
  if (pagesReadAccount!==account) {
    await clearSilemburPageCache();
    pagesReadAccount=account;
    try {pagesSessionMarker=await sessionCacheMarker(session);}catch (_) {pagesSessionMarker=null;}
    return;
  }
  const previous=pagesSessionMarker;
  try {pagesSessionMarker=await sessionCacheMarker(session);}catch (_) {pagesSessionMarker=null;}
  if (previous!==pagesSessionMarker) await persistPageReads();
}
function patchSubmissionItems(items,result,forDashboard=false,role=null) {
  const row=result.submission;
  if(!row)return null;
  const list=items.filter(item=>item.submissionId!==row.submissionId);
  if(!forDashboard||role==='PEGAWAI'||row.status!=='DRAFT') {
    const {executionMonths,...dto}=row;
    list.push(forDashboard?{...dto,months:executionMonths}:{...dto,executionMonths});
  }
  return list.sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||''))||String(a.submissionId).localeCompare(String(b.submissionId)));
}
async function invalidatePageReads(action,result) {
  const reportDecision=['report.send','report.return'].includes(action);
  const affected=reportDecision ? [...reportReads,'submission.form','submission.get'] : affectedPageReads[action];
  const changed=[],removed=[];
  const changedSubmission=result?.submissionId || result?.submission?.submissionId ||
    (reportDecision ? versionedPageReads?.approvals.get(result?.approvalId) : undefined);
  const submissionChange=['submission.saveDraft','submission.sendDraft','submission.submit'].includes(action);
  const reportChange=['report.save','report.send','report.return'].includes(action);
  for(const [key,info] of [...pagesReadIndex]) {
    if(affected&&!affected.includes(info.action))continue;
    if (changedSubmission && submissionRead(info.action) &&
      new Map(JSON.parse(key)[2]).get('submissionId')!==changedSubmission) continue;
    if (changedSubmission && ['document.openPdf','document.download'].includes(info.action)) {
      const id=info.documentId || new Map(JSON.parse(key)[2]).get('documentId');
      const owner=versionedPageReads?.documents.get(id);
      if (owner && owner!==changedSubmission) continue;
    }
    const isDashboard=info.action==='ui.bootstrap';
    const canPatchSubmission=submissionChange&&result?.submission&&['submission.list','ui.bootstrap'].includes(info.action);
    const canPatchReport=reportChange&&result?.reportId&&['report.list','ui.bootstrap'].includes(info.action);
    if(['report.photos','report.previewPdf'].includes(info.action)&&result?.reportId) {
      const fields=new Map(JSON.parse(key)[2]);
      if(fields.get('approvalId')!==result.approvalId||fields.get('employeeId')!==result.employeeId)continue;
    }
    const patchable=isDashboard||canPatchSubmission||canPatchReport;
    const entry=patchable?(pagesReadCache.get(key)?.ready?pagesReadCache.get(key):await loadDiskEntry(key)):null;
    if(entry?.ready) {
      let data=entry.data,stale=entry.stale,patched=false;
      if(isDashboard&&data?.dashboard) {
        const dashboard=data.dashboard;
        if(canPatchSubmission&&dashboard.scope?.requests) {
          dashboard.scope.requests=patchSubmissionItems(dashboard.scope.requests,result,true,data.identity?.role);
          patched=true;
        }
        if(canPatchReport&&Array.isArray(dashboard.reportMonitor)) {
          dashboard.reportMonitor=dashboard.reportMonitor.map(row=>row.reportId===result.reportId?{
            ...row,hasReport:result.rows.every(line=>!!line.outcome),hasPhoto:result.photos.length>0,
            sent:result.status==='SUBMITTED'}:row);
          dashboard.reportsDue=dashboard.reportMonitor.filter(row=>!row.hasReport||!row.hasPhoto).length;
          dashboard.reportCounts={submitted:dashboard.reportMonitor.filter(row=>row.sent).length,remaining:dashboard.reportMonitor.filter(row=>!row.sent).length};
          // Final send/return may change money calculations. Show the cached
          // dashboard immediately and refresh that dashboard once on entry.
          stale=stale||action!=='report.save';
          patched=true;
        }
        if(!patched)stale=true;
        setPageEntry(key,info.action,data,stale);changed.push(key);continue;
      }
      if(canPatchSubmission&&info.action==='submission.list'&&Array.isArray(data?.items)) {
        const items=patchSubmissionItems(data.items,result);
        setPageEntry(key,info.action,{...data,items,total:items.length});changed.push(key);continue;
      }
      if(canPatchReport&&info.action==='report.list'&&Array.isArray(data)) {
        setPageEntry(key,info.action,data.map(group=>group.reportId===result.reportId?result:group));changed.push(key);continue;
      }
    }
    if(navigationReady && navigationMenuAction(info.action) && info.action!=='master.list') continue;
    erasePageEntry(key);removed.push(key);
  }
  // Drop in-flight entries affected by a write as well; old read results may
  // finish later but cannot overwrite the new cache.
  for(const [key,entry] of pagesReadCache)if(!entry.ready&&(!affected||affected.includes(entry.action)))pagesReadCache.delete(key);
  await persistPageReads(changed,removed);
}
function rememberReportPhotos(result,photos) {
  if (!result || !photos.length || !pagesReadAccount) return;
  const key=pagesReadKey(pagesReadAccount,'report.photos',{approvalId:result.approvalId,employeeId:result.employeeId,version:result.version});
  const data=result.photos.map(photo=>photos.find(item=>item.attachmentId===photo.attachmentId)).filter(Boolean);
  if (data.length!==result.photos.length) return;
  setPageEntry(key,'report.photos',data);
  return persistPageReads([key]);
}
function cachedReportPhotos(group) {
  const key=pagesReadKey(pagesReadAccount,'report.photos',{approvalId:group.approvalId,employeeId:group.employeeId,version:group.version});
  return pagesReadCache.get(key)?.data || [];
}
async function pagesTransport(request) {
  const account=pagesActiveReadAccount();
  if (account!==pagesReadAccount) await observePageReadAccount(account);
  if(request.action==='report.previewPdf' && request.payload.draft) return pagesRemoteTransport(request);
  if (!cachedPageReads.has(request.action)) {
    if (uncachedPageReads.has(request.action)) return pagesRemoteTransport(request);
    pagesWritesPending++;
    await persistPageReads();
    try {
      const result=await pagesRemoteTransport(request);
      if (account!==pagesActiveReadAccount()) throw Object.assign(new Error('Sesi Portal berubah.'),{code:'AUTH_REQUIRED'});
      if (result?.pdf && result.archive?.attachmentId) {
        const key=pagesReadKey(account,'report.archiveFile',{attachmentId:result.archive.attachmentId});
        const data=result.pdf;
        setPageEntry(key,'report.archiveFile',data);
        await persistPageReads([key]);
        delete result.pdf;
      }
      await invalidatePageReads(request.action,result);
      markNavigationWrite(request.action,result);
      return result;
    }catch(error) {
      if (['TRANSPORT','INTERNAL_ERROR','VERSION_CONFLICT'].includes(error.code)) await invalidatePageReads(request.action);
      throw error;
    }finally {pagesWritesPending--;await persistPageReads();flushNavigationRefresh();}
  }
  if (!account) return pagesRemoteTransport(request);
  const key=pagesReadKey(account,request.action,request.payload);
  const existing=pagesReadCache.get(key);
  if(pagesWritesPending && !(existing?.ready && navigationMenuAction(request.action))) return pagesRemoteTransport(request);
  if(existing){
    return existing.promise;
  }
  const readVersion=submissionRead(request.action) ? versionedPageReads?.submissions.get(request.payload.submissionId)
    : request.action==='report.photos' ? versionedPageReads?.photos.get(key) : undefined;
  const entry={action:request.action,readVersion};
  entry.promise=(async()=>{
    const disk=await loadDiskEntry(key);
    if(disk){
      return disk.data;
    }
    if(request.action==='document.download'){
      const source=[...pagesReadIndex].find(([,info])=>info.action==='document.openPdf'&&info.documentId===request.payload.documentId);
      if(source){
        const cached=pagesReadCache.get(source[0])||await loadDiskEntry(source[0]);
        if(cached){pagesReadCache.delete(key);return cached.promise;}
      }
    }
    const data=await pagesRemoteTransport(request);
    if(account!==pagesActiveReadAccount())throw Object.assign(new Error('Sesi Portal berubah.'),{code:'AUTH_REQUIRED'});
    if(pagesReadCache.get(key)===entry){
      setPageEntry(key,request.action,data,false,readVersion);
      const changed=[key];
      if(request.action==='document.openPdf'&&data.documentId){
        const fileKey=pagesReadKey(account,'document.download',{documentId:data.documentId});
        const wasStored=pagesReadIndex.has(fileKey);erasePageEntry(fileKey);
        if(wasStored)await persistPageReads([], [fileKey]);
        if(data.generated){await invalidatePageReads('document.generate');markNavigationWrite('document.openPdf',data);flushNavigationRefresh();}
      }
      await persistPageReads(changed);
    }
    return data;
  })().catch(error=>{if(pagesReadCache.get(key)===entry)pagesReadCache.delete(key);throw error;});
  pagesReadCache.set(key,entry);
  return entry.promise;
}



const savedNavigationKey='silembur:v3:navigation-return';
let savedNavigationState=null;

function rememberNavigationSnapshot(snapshot,account) {
  savedNavigationState={format:2,account,marker:pagesSessionMarker,
    notifications:navigationNotices,
    errors:navigationErrors,submissionDetails:snapshot.submissionDetails || {},
    submissionVersions:snapshot.submissionVersions || {}};
}

function invalidateNavigationReturn() {
  savedNavigationState=null;
  persistPageReads([],[],null).catch(()=>{});
}

async function restoreNavigationForReturn() {
  const account=pagesReadAccount,marker=pagesSessionMarker;
  const token=pagesSession.current()?.refreshToken;
  const sameSession=()=>account===pagesActiveReadAccount() && account===pagesReadAccount &&
    marker===pagesSessionMarker && token===pagesSession.current()?.refreshToken;
  if (!account || !marker || !token || !sameSession()) return false;

  const keys=[...pagesReadIndex].filter(([,entry])=>navigationMenuAction(entry.action) && entry.action!=='master.list' && !entry.stale).map(([key])=>key);
  const records=await cacheStore('readonly',store=>{
    const reads=[cacheMetaKey,savedNavigationKey,...keys.map(diskKey)].map(key=>store.get(key));
    return {get result(){return reads.map(request=>request.result);}};
  });
  const [meta,saved,...values]=records || [];
  if (!sameSession() || meta?.release!==3 || meta.pending || meta.account!==account || meta.marker!==marker ||
    saved?.format!==2 || saved.account!==account || saved.marker!==marker) return false;

  const menus=new Map(keys.map((key,index)=>[key,values[index]]));
  const read=(action,payload={})=>menus.get(pagesReadKey(account,action,payload));
  const dashboard=read('ui.bootstrap'),submissions=read('submission.list',{all:true}),documents=read('document.list',{type:'SPKL'});
  const reports=read('report.list'),employeeOptions=read('master.employeeOptions');

  if (!dashboard?.identity || !Array.isArray(submissions?.items) || !Array.isArray(documents) ||
    (dashboard.identity.role!=='KPA' && (!Array.isArray(reports) || !Array.isArray(employeeOptions)))) return false;

  installNavigationSnapshot({dashboard,submissions,documents,reports,employeeOptions,
    notifications:saved.notifications,errors:saved.errors,submissionDetails:saved.submissionDetails,
    submissionVersions:saved.submissionVersions},account,{restored:true});
  return true;
}

async function startPortalNavigation() {
  const type=performance.getEntriesByType('navigation')[0]?.type;
  if (await restoreNavigationForReturn()) return type==='reload' ? 'reload' : 'cache';
  showDashboardStartup(pagesSession.current()?.profile);
  await loadFreshNavigationSnapshot();
  return 'server';
}

async function bootstrapPages() {
  ui.portalLoginUrl = pagesPortalUrl;
  if (!pagesSession) {
    loginScreen('Berkas sesi Portal tidak tersedia. Buka SILEMBUR dari repo Umum5308.',pagesPortalUrl);
    return;
  }
  if (!pagesSession.requireLogin()) return;
  if (pagesSession.current()?.mustChangePassword) {
    location.replace(pagesPortalUrl);
    return;
  }
  await initializeSilemburPageCache();
  const pagesAccount = pagesSession.current()?.profile?.username;
  window.addEventListener('pagehide',event=>{
    if (event.persisted && ui.identity) app.hidden=true;
  });
  window.addEventListener('pageshow',async event=>{
    if (!event.persisted || !ui.identity || !pagesSession.requireLogin()) return;
    const session=pagesSession.current();
    const account=pagesActiveReadAccount();
    const marker=await sessionCacheMarker(session).catch(()=>null);
    if (!account || account!==pagesReadAccount || !marker || marker!==pagesSessionMarker ||
      session?.refreshToken!==pagesSession.current()?.refreshToken || account!==pagesActiveReadAccount()) {
      location.reload();
      return;
    }
    app.hidden=false;
  });
  pagesSession.onChange(session => {
    observePageReadAccount(pagesActiveReadAccount(),session);
    if (!session || session.mustChangePassword || session.profile?.username !== pagesAccount) {
      clearSession();
      location.replace(pagesPortalUrl);
    }
  });
  try {
    await observePageReadAccount(pagesActiveReadAccount());
    const source=await startPortalNavigation();
    await go('dashboard',{},{animateKpis:source==='server' && performance.getEntriesByType('navigation')[0]?.type!=='reload'});
    if (source==='reload') {
      navigationReloadNeeded=true;
      navigationRefreshNeeded=true;
      flushNavigationRefresh();
    } else if (source==='server') prepareMasterAfterDashboard();
  } catch (error) {
    clearSession();
    loginScreen(error.message,pagesPortalUrl);
  }
}

/* Snapshot navigasi: satu baca awal; baca berikutnya hanya setelah mutasi atau Refresh. */
const navigationActions = new Set(['ui.bootstrap','submission.list','report.list','document.list','master.employeeOptions','master.list']);
const navigationWrites = new Set(['submission.saveDraft','submission.sendDraft','submission.submit','submission.adjust','submission.lock',
  'approval.finalize','report.save','report.send','report.return','budget.update','attachment.upload','document.generate','master.activate','master.import']);
let navigationReady = false, navigationAccount = null, navigationEpoch = 0;
let navigationReloadNeeded = false, navigationRefreshNeeded = false, navigationRefreshRunning = null, navigationManual = false;
let navigationNotices = {items:[],unread:0,through:null};
let navigationReadThrough = null;
let navigationErrors = {}, navigationViewUpdate = null;

function resetNavigationSnapshot() {
  clearLocalWarmData();
  savedNavigationState=null;
  versionedPageReads=null;
  navigationReady=false; navigationAccount=null; navigationEpoch++;
  navigationReloadNeeded=false; navigationRefreshNeeded=false; navigationReadThrough=null;
  navigationNotices={items:[],unread:0,through:null};
  navigationErrors={};navigationViewUpdate=null;
}

function navigationMenuAction(action) { return navigationActions.has(action); }
function navigationCached(action,payload={}) {
  if (!navigationReady || navigationAccount!==pagesActiveReadAccount()) return null;
  const entry=pagesReadCache.get(pagesReadKey(navigationAccount,action,payload));
  return entry?.ready ? entry.data : null;
}

function navigationInstantRoute(route,params={}) {
  if (!navigationReady || navigationAccount!==pagesActiveReadAccount()) return false;
  if (route==='master') {
    const category=ui.filters.get('master')?.category || 'employees';
    const key=pagesReadKey(navigationAccount,'master.list',{category,query:''});
    return !!pagesReadCache.get(key)?.ready || pagesReadIndex.get(key)?.stale===false;
  }
  return !params.id && ['dashboard','history','records','personal','report','reportArchive','spkl','profile','request'].includes(route);
}

function navigationPageError(route,params={}) {
  if(params.id)return null;
  const section={history:'submissions',records:'submissions',personal:'submissions',report:'reports',reportArchive:'reports',
    spkl:'documents',request:'employeeOptions'}[route];
  if(route==='master')return navigationErrors['master:'+(ui.filters.get('master')?.category||'employees')];
  return navigationErrors[section];
}

let versionedPageReads=null;

function photoReadVersion(photos) {
  return Array.isArray(photos) && photos.every(photo=>photo.attachmentId)
    ? JSON.stringify(photos.map(photo=>photo.attachmentId).sort()) : undefined;
}

function snapshotReadVersions(snapshot,account) {
  const documents=new Map(), approvals=new Map(), archives=new Set(), photos=new Map();
  for (const row of snapshot.documents || []) {
    approvals.set(row.approvalId,row.submissionId);
    if (row.documentId) documents.set(row.documentId,row.submissionId);
    for (const artifact of row.artifacts || []) documents.set(artifact.documentId,row.submissionId);
  }
  for (const group of snapshot.reports || []) {
    if (group.archive?.attachmentId) archives.add(group.archive.attachmentId);
    const key=pagesReadKey(account,'report.photos',{approvalId:group.approvalId,employeeId:group.employeeId,version:group.version});
    photos.set(key,photoReadVersion(group.photos));
  }
  const submissions=new Map(Object.entries(snapshot.submissionVersions || {}));
  return {documents,approvals,archives,photos,submissions};
}

function submissionRead(action) {
  return action==='submission.form' || action==='submission.get';
}

function reconcileSupplementalPageReads(snapshot,account,{restored,renew}) {
  const versions=snapshotReadVersions(snapshot,account);
  versionedPageReads=versions;
  if (restored) return [];
  const removed=[];
  for (const [key,entry] of new Map([...pagesReadCache,...pagesReadIndex])) {
    const {action}=entry;
    const fields=()=>new Map(JSON.parse(key)[2]);
    let keep;
    if (submissionRead(action)) {
      keep=!!entry.readVersion && entry.readVersion===versions.submissions.get(fields().get('submissionId'));
    } else if (action==='document.download') {
      keep=versions.documents.has(fields().get('documentId'));
    } else if (action==='document.openPdf') {
      keep=versions.documents.has(entry.documentId);
    } else if (action==='report.archiveFile') {
      keep=versions.archives.has(fields().get('attachmentId'));
    } else if (action==='report.photos') {
      keep=!!entry.readVersion && entry.readVersion===versions.photos.get(key);
    } else {
      keep=!renew || (navigationMenuAction(action) && action!=='master.list');
    }
    if (keep) continue;
    erasePageEntry(key);
    removed.push(key);
  }
  return removed;
}

function installNavigationSnapshot(snapshot,account,{restored=false,renew=false}={}) {
  if (!snapshot?.dashboard?.identity || !account || account!==pagesActiveReadAccount() || account!==pagesReadAccount)
    throw Object.assign(new Error('Snapshot menu atau sesi tidak valid.'),{code:'AUTH_REQUIRED'});
  const removed=reconcileSupplementalPageReads(snapshot,account,{restored,renew});
  const entries=[['ui.bootstrap',{},snapshot.dashboard],['submission.list',{all:true},snapshot.submissions],
    ['document.list',{type:'SPKL'},snapshot.documents]];
  if (snapshot.dashboard.identity.role!=='KPA') entries.push(['report.list',{},snapshot.reports],['master.employeeOptions',{},snapshot.employeeOptions]);
  for (const [category,data] of Object.entries(snapshot.masters || {})) entries.push(['master.list',{category,query:''},data]);
  const changed=[];
  for (const [action,payload,data] of entries) {
    const key=pagesReadKey(account,action,payload);
    setPageEntry(key,action,data);changed.push(key);
  }
  navigationReady=true;navigationAccount=account;
  installSubmissionDetails(snapshot);
  navigationErrors=snapshot.errors || {};
  navigationNotices=snapshot.notifications || {items:[],unread:0,through:null};
  if(navigationReadThrough && navigationNotices.through && navigationNotices.through<=navigationReadThrough) {
    navigationNotices={...navigationNotices,unread:0,items:navigationNotices.items.map(item=>({...item,baru:false}))};
  }
  ui.initialDashboard=null;ui.identity=snapshot.dashboard.identity;ui.budgetEditor=snapshot.dashboard.budgetEditor;
  rememberNavigationSnapshot(snapshot,account);
  if (!restored) persistPageReads(changed,removed,savedNavigationState).catch(()=>{});
  if(typeof renderSilemburNotices==='function')renderSilemburNotices();
}

async function loadFreshNavigationSnapshot() {
  const account=pagesActiveReadAccount();
  const before=navigationEpoch;
  const snapshot=await rpcCall('ui.navigationSnapshot',{compact:true});
  if(account!==pagesActiveReadAccount() || before!==navigationEpoch) throw Object.assign(new Error('Data atau sesi berubah. Coba Refresh lagi.'),{code:'VERSION_CONFLICT'});
  // Refresh/reload harus memakai data server, termasuk detail dan dokumen yang mungkin sudah berubah.
  if(account!==pagesActiveReadAccount())throw Object.assign(new Error('Sesi Portal berubah.'),{code:'AUTH_REQUIRED'});
  installNavigationSnapshot(snapshot,account,{renew:true});
  return snapshot;
}

async function refreshNavigationManually() {
  navigationManual=true;
  navigationEpoch++;
  navigationRefreshNeeded=false;
  try {
    if(navigationRefreshRunning) await navigationRefreshRunning;
    const snapshot=await loadFreshNavigationSnapshot();
    navigationReloadNeeded=false;
    return snapshot;
  } finally {
    navigationManual=false;
    flushNavigationRefresh();
  }
}

function markNavigationWrite(action,result) {
  if(!navigationWrites.has(action) && !(action==='document.openPdf' && result?.generated)) return;
  navigationEpoch++;navigationRefreshNeeded=true;
  localDetailSnapshot.clear();
  invalidateNavigationReturn();
}

function flushNavigationRefresh() {
  if(!navigationReady || !navigationRefreshNeeded || navigationRefreshRunning || navigationManual || pagesWritesPending) return;
  navigationRefreshNeeded=false;
  const epoch=navigationEpoch, account=pagesActiveReadAccount();
  const running=Promise.resolve().then(async()=>{
    const snapshot=await rpcCall('ui.navigationSnapshot',{compact:true});
    if(account!==pagesActiveReadAccount() || account!==navigationAccount) return;
    if(epoch!==navigationEpoch || pagesWritesPending) {
      if(!navigationManual)navigationRefreshNeeded=true;
      return;
    }
    installNavigationSnapshot(snapshot,account,{renew:navigationReloadNeeded});
    navigationReloadNeeded=false;
    navigationViewUpdate={sequence:ui.sequence,route:ui.route};
    await renderPendingNavigationSnapshot();
  }).catch(error=>{
    if(account===pagesActiveReadAccount() && ui.identity) showNotice('Data terakhir masih tersedia. Gunakan Refresh jika pembaruan belum tampil.');
  }).finally(()=>{
    if(navigationRefreshRunning===running)navigationRefreshRunning=null;
    if(navigationRefreshNeeded)flushNavigationRefresh();
  });
  navigationRefreshRunning=running;
}

async function renderPendingNavigationSnapshot() {
  const pending=navigationViewUpdate;
  if(!pending || !ui.identity)return;
  if(ui.sequence!==pending.sequence || ui.route!==pending.route || ui.params?.id ||
    !['dashboard','history','records','personal','report','reportArchive','spkl','master'].includes(ui.route)) {
    navigationViewUpdate=null;return;
  }
  if(ui.draftGuard?.form.isConnected || document.querySelector('dialog[open]') ||
    document.activeElement?.matches('#page input,#page textarea,#page select'))return;
  navigationViewUpdate=null;
  await go(ui.route,ui.params,{keepScroll:true,preserveContent:true,silent:true});
}

document.addEventListener('close',()=>{queueMicrotask(()=>renderPendingNavigationSnapshot().catch(()=>{}));},true);

async function markSilemburNoticesRead() {
  const feed=navigationNotices;
  if(!feed.unread || !feed.through) return;
  const account=pagesActiveReadAccount();
  const before=navigationReadThrough;
  navigationReadThrough=feed.through;
  navigationNotices={...feed,unread:0,items:feed.items.map(item=>({...item,baru:false}))};
  renderSilemburNotices();
  try {
    await rpcCall('notification.read',{through:feed.through});
    if (savedNavigationState?.account===account && savedNavigationState.marker===pagesSessionMarker && navigationNotices.through===feed.through) {
      savedNavigationState={...savedNavigationState,notifications:navigationNotices};
      persistPageReads([],[],savedNavigationState).catch(()=>{});
    }
  }
  catch(error){
    if(account===pagesActiveReadAccount() && navigationReadThrough===feed.through) {
      navigationReadThrough=before;
      if(navigationNotices.through===feed.through)navigationNotices=feed;
      renderSilemburNotices();
      showNotice('Status notifikasi belum tersimpan. Buka notifikasi untuk mencoba lagi.');
    }
  }
}
