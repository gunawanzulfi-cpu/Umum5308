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
const uncachedPageReads = new Set(['ui.context','ui.navigation','auth.me','document.preview','attachment.download']);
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
const pagesReadIndex=new Map(), dashboardRefreshes=new Map();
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
function setPageEntry(key,action,data,stale=false) {
  pagesReadIndex.set(key,{action,stale,...(action==='document.openPdf'&&data?.documentId?{documentId:data.documentId}:{})});
  pagesReadCache.set(key,makeMemoryEntry(action,data,stale));
}
function erasePageEntry(key) {
  pagesReadIndex.delete(key);pagesReadCache.delete(key);
}
// Store only changed entries. The metadata contains small keys and a write-in-progress
// marker, so a large PDF is never serialized again when another menu is saved.
function persistPageReads(changed=[],removed=[]) {
  if (!pagesReadAccount || !pagesSessionMarker) return Promise.resolve();
  const meta={release:3,reportPreviewFormat,sharedSpklFormat,account:pagesReadAccount,marker:pagesSessionMarker,pending:pagesWritesPending>0,index:[...pagesReadIndex]};
  const values=changed.map(key=>[key,pagesReadCache.get(key)]).filter(([,entry])=>entry?.ready)
    .map(([key,entry])=>[diskKey(key),entry.data]);
  const deletes=removed.map(diskKey);
  cacheQueue=cacheQueue.then(async()=>{
    const saved=await cacheStore('readwrite',store=>{
      for(const key of deletes)store.delete(key);
      for(const [key,data] of values)store.put(data,key);
      return store.put(meta,cacheMetaKey);
    });
    if(saved===undefined)await cacheStore('readwrite',store=>store.clear());
  });
  return cacheQueue;
}
function clearSilemburPageCache() {
  pagesReadCache.clear();pagesReadIndex.clear();dashboardRefreshes.clear();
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
  // A cold browser needs just one small dashboard entry. Load the other menus
  // and document bytes on demand from their independent records.
  await loadDiskEntry(pagesReadKey(pagesReadAccount,'ui.bootstrap',{}));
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
  const affected=affectedPageReads[action],changed=[],removed=[];
  const submissionChange=['submission.saveDraft','submission.sendDraft','submission.submit'].includes(action);
  const reportChange=['report.save','report.send','report.return'].includes(action);
  for(const [key,info] of [...pagesReadIndex]) {
    if(affected&&!affected.includes(info.action))continue;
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
function refreshStaleDashboard(request,key,entry) {
  if(dashboardRefreshes.has(key)||typeof ui==='undefined')return;
  const account=pagesReadAccount;
  const pending=new Promise(resolve=>setTimeout(resolve,0)).then(async()=>{
    const data=await pagesRemoteTransport(request);
    if(account!==pagesReadAccount||pagesReadCache.get(key)!==entry||pagesWritesPending)return;
    setPageEntry(key,request.action,data);
    await persistPageReads([key]);
    if(ui.route==='dashboard'&&ui.identity&&!document.querySelector('dialog[open]')){
      ui.initialDashboard=data;await go('dashboard',ui.params||{},{keepScroll:true,preserveContent:true});
    }
  }).catch(()=>{}).finally(()=>dashboardRefreshes.delete(key));
  dashboardRefreshes.set(key,pending);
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
      return result;
    }catch(error) {
      if (['TRANSPORT','INTERNAL_ERROR','VERSION_CONFLICT'].includes(error.code)) await invalidatePageReads(request.action);
      throw error;
    }finally {pagesWritesPending--;await persistPageReads();}
  }
  if (!account || pagesWritesPending) return pagesRemoteTransport(request);
  const key=pagesReadKey(account,request.action,request.payload);
  const existing=pagesReadCache.get(key);
  if(existing){
    if(existing.stale&&request.action==='ui.bootstrap')refreshStaleDashboard(request,key,existing);
    return existing.promise;
  }
  const entry={action:request.action};
  entry.promise=(async()=>{
    const disk=await loadDiskEntry(key);
    if(disk){
      if(disk.stale&&request.action==='ui.bootstrap')refreshStaleDashboard(request,key,disk);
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
      setPageEntry(key,request.action,data);
      const changed=[key];
      if(request.action==='document.openPdf'&&data.documentId){
        const fileKey=pagesReadKey(account,'document.download',{documentId:data.documentId});
        const wasStored=pagesReadIndex.has(fileKey);erasePageEntry(fileKey);
        if(wasStored)await persistPageReads([], [fileKey]);
        if(data.generated)await invalidatePageReads('document.generate');
      }
      await persistPageReads(changed);
    }
    return data;
  })().catch(error=>{if(pagesReadCache.get(key)===entry)pagesReadCache.delete(key);throw error;});
  pagesReadCache.set(key,entry);
  return entry.promise;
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
  window.addEventListener?.('pageshow',event => {
    if (!event.persisted || !ui.identity) return;
    if (!pagesSession.requireLogin()) return;
    if (pagesSession.current()?.profile?.username !== pagesAccount || pagesSession.current()?.mustChangePassword) {
      clearSession(); location.replace(pagesPortalUrl); return;
    }
    observePageReadAccount(pagesActiveReadAccount());
  });
  pagesSession.onChange(session => {
    observePageReadAccount(pagesActiveReadAccount(),session);
    if (!session || session.mustChangePassword || session.profile?.username !== pagesAccount) {
      clearSession();
      location.replace(pagesPortalUrl);
    }
  });
  try {
    ui.initialDashboard = await rpcCall('ui.bootstrap');
    ui.identity = ui.initialDashboard.identity;
    await observePageReadAccount(pagesActiveReadAccount());
    await go('dashboard');
  } catch (error) {
    clearSession();
    loginScreen(error.message,pagesPortalUrl);
  }
}
