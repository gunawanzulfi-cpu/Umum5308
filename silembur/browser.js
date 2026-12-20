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
  'audit.list','profile.media','document.download','document.openPdf']);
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
      const tx=db.transaction('snapshots',mode), request=work(tx.objectStore('snapshots'));
      tx.oncomplete=()=>resolve(request?.result);
      tx.onabort=tx.onerror=()=>reject(tx.error);
    });
  }catch (_) {return undefined;}
}
function persistPageReads() {
  const account=pagesReadAccount,marker=pagesSessionMarker;
  if (!account || !marker) return Promise.resolve();
  const entries=[...pagesReadCache].filter(([,entry])=>entry.ready).map(([key,entry])=>[key,entry.action,entry.data]);
  const value={release:2,marker,pending:pagesWritesPending>0,entries};
  cacheQueue=cacheQueue.then(()=>cacheStore('readwrite',store=>store.put(value,account)));
  return cacheQueue;
}
function clearSilemburPageCache() {
  const account=pagesReadAccount;
  pagesReadCache.clear();
  if (typeof ui!=='undefined') ui.initialDashboard=null;
  if (!account) return Promise.resolve();
  cacheQueue=cacheQueue.then(()=>cacheStore('readwrite',store=>store.delete(account)));
  return cacheQueue;
}
async function initializeSilemburPageCache() {
  try {for (const key of ['silembur:read-cache:v7','silembur:read-cache:v8','silembur:read-cache:v9','silembur:pdf-cache:v9']) sessionStorage.removeItem(key);}catch (_) { /* Old cache is optional. */ }
  pagesReadAccount=pagesActiveReadAccount();
  try {pagesSessionMarker=await sessionCacheMarker();}catch (_) {pagesSessionMarker=null;}
  if (!pagesReadAccount || !pagesSessionMarker) return;
  const snapshot=await cacheStore('readonly',store=>store.get(pagesReadAccount));
  if (snapshot?.release!==2 || snapshot?.marker!==pagesSessionMarker || snapshot?.pending || !Array.isArray(snapshot?.entries)) {
    await cacheStore('readwrite',store=>store.clear()); return;
  }
  for (const [key,action,data] of snapshot.entries) {
    if (cachedPageReads.has(action) && JSON.parse(key)[0]===pagesReadAccount) {
      pagesReadCache.set(key,{action,data,ready:true,promise:Promise.resolve(data)});
    }
  }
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
function pagesReadKey(account,action,payload) {
  return JSON.stringify([account,action,Object.keys(payload).sort().map(key=>[key,payload[key]])]);
}
function invalidatePageReads(action,result) {
  const affected=affectedPageReads[action];
  if (!affected) {pagesReadCache.clear();return;}
  for (const [key,entry] of pagesReadCache) {
    if (!affected.includes(entry.action)) continue;
    if (action==='report.save' && result?.reportId && ['ui.bootstrap','dashboard.get'].includes(entry.action) && entry.ready) {
      const data=entry.data, dashboard=entry.action==='ui.bootstrap'?data.dashboard:data;
      if (dashboard?.reportMonitor) {
        dashboard.reportMonitor=dashboard.reportMonitor.map(row=>row.reportId===result.reportId?{...row,hasReport:result.rows.every(line=>!!line.outcome),hasPhoto:result.photos.length>0}:row);
        dashboard.reportsDue=dashboard.reportMonitor.filter(row=>!row.hasReport||!row.hasPhoto).length;
        pagesReadCache.set(key,{action:entry.action,data,ready:true,promise:Promise.resolve(data)});
      } else pagesReadCache.delete(key);
    } else if (entry.action==='report.list' && Array.isArray(entry.data) && result?.reportId) {
      const data=entry.data.map(group=>group.reportId===result.reportId?result:group);
      pagesReadCache.set(key,{action:entry.action,data,ready:true,promise:Promise.resolve(data)});
    } else if (['report.photos','report.previewPdf'].includes(entry.action) && result?.reportId) {
      const [, ,fields]=JSON.parse(key);
      if (fields.some(([field,value])=>field==='approvalId' && value===result.approvalId) &&
          fields.some(([field,value])=>field==='employeeId' && value===result.employeeId)) pagesReadCache.delete(key);
    } else pagesReadCache.delete(key);
  }
}
function rememberReportPhotos(result,photos) {
  if (!result || !photos.length || !pagesReadAccount) return;
  const key=pagesReadKey(pagesReadAccount,'report.photos',{approvalId:result.approvalId,employeeId:result.employeeId,version:result.version});
  const data=result.photos.map(photo=>photos.find(item=>item.attachmentId===photo.attachmentId)).filter(Boolean);
  if (data.length!==result.photos.length) return;
  pagesReadCache.set(key,{action:'report.photos',data,ready:true,promise:Promise.resolve(data)});
  return persistPageReads();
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
        pagesReadCache.set(key,{action:'report.archiveFile',data,ready:true,promise:Promise.resolve(data)});
        delete result.pdf;
      }
      invalidatePageReads(request.action,result);
      return result;
    }catch(error) {
      if (['TRANSPORT','INTERNAL_ERROR','VERSION_CONFLICT'].includes(error.code)) invalidatePageReads(request.action);
      throw error;
    }finally {pagesWritesPending--;await persistPageReads();}
  }
  if (!account || pagesWritesPending) return pagesRemoteTransport(request);
  const key=pagesReadKey(account,request.action,request.payload);
  if (pagesReadCache.has(key)) return pagesReadCache.get(key).promise;
  const entry={action:request.action};
  entry.promise=pagesRemoteTransport(request).then(async data=>{
    if (account!==pagesActiveReadAccount()) throw Object.assign(new Error('Sesi Portal berubah.'),{code:'AUTH_REQUIRED'});
    if (pagesReadCache.get(key)===entry) {
      entry.data=data;entry.ready=true;
      if (request.action==='document.openPdf' && data.documentId) {
        const fileKey=pagesReadKey(account,'document.download',{documentId:data.documentId});
        pagesReadCache.set(fileKey,{action:'document.download',data,ready:true,promise:Promise.resolve(data)});
        if (data.generated) invalidatePageReads('document.generate');
      }
      await persistPageReads();
    }
    return data;
  },error=>{if (pagesReadCache.get(key)===entry) pagesReadCache.delete(key);throw error;});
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
