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
const cachedPageReads = new Set([
  'ui.bootstrap','submission.list','submission.get','submission.form','master.employeeOptions',
  'report.mine','report.archiveList','document.list','master.list','dashboard.get','budget.summary',
  'calendar.list','payment.list','report.queue','audit.list','profile.media','document.download','document.openPdf','report.archiveFile'
]);
const uncachedPageReads = new Set([
  'ui.context','ui.navigation','auth.me','budget.editContext','approval.preview',
  'document.preview','attachment.download','payment.preview'
]);
const pageCacheStorageKey = 'silembur:read-cache:v9';
const memoryOnlyReads = new Set(['profile.media','document.download','document.openPdf','report.archiveFile']);
const pdfCacheStorageKey = 'silembur:pdf-cache:v9';
const persistentPdfReads = new Set(['document.download','document.openPdf','report.archiveFile']);
let pagesWritesPending = 0;
let pagesReadAccount = null;
const submissionReads = ['ui.bootstrap','dashboard.get','submission.list','submission.get','submission.form'];
const affectedPageReads = {
  'submission.saveDraft':submissionReads,
  'submission.sendDraft':submissionReads,
  'submission.submit':submissionReads,
  'submission.adjust':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'submission.lock':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'review.start':submissionReads,
  'review.returnForRevision':submissionReads,
  'review.finalize':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'approval.finalize':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'approval.correct':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'approval.cancel':[...submissionReads,'budget.summary','calendar.list','document.list','document.download','document.openPdf','report.mine','report.archiveList'],
  'budget.update':['ui.bootstrap','dashboard.get','budget.summary'],
  'report.save':['ui.bootstrap','dashboard.get','report.mine','report.archiveList','report.queue'],
  'report.send':['ui.bootstrap','dashboard.get','report.mine','report.archiveList','report.queue'],
  'report.submit':['ui.bootstrap','dashboard.get','report.mine','report.archiveList','report.queue'],
  'report.review':['ui.bootstrap','dashboard.get','report.mine','report.archiveList','report.queue'],
  'attachment.upload':['report.mine','report.archiveList','report.queue'],
  'document.generate':['document.list'],
  'payment.finalizeBatch':['payment.list','payment.preview'],
  'master.activate':['master.list','master.employeeOptions','ui.bootstrap','dashboard.get','calendar.list']
};

function invalidatePageReads(action) {
  const affected = affectedPageReads[action];
  if (!affected) { pagesReadCache.clear(); return; }
  for (const [key,entry] of pagesReadCache) {
    if (affected.includes(entry.action) || (entry.action === 'document.openPdf' && /^(report\.|attachment\.)/.test(action) && entry.documentType === 'LAPORAN_INDIVIDU')) pagesReadCache.delete(key);
  }
}

function eraseStoredPageReads() {
  try { sessionStorage.removeItem(pageCacheStorageKey); sessionStorage.removeItem(pdfCacheStorageKey); } catch (_) { /* Storage is optional. */ }
}

function persistPdfReads() {
  if (!pagesReadAccount) return;
  // Persist recent PDF bytes independently of the dashboard snapshot. A tab's
  // sessionStorage survives reload, and its contents disappear with the tab.
  const files = new Map(), entries = [];
  let size = 0;
  for (const [key,entry] of [...pagesReadCache].reverse()) {
    if (!entry.ready || !persistentPdfReads.has(entry.action) || entry.data?.mimeType !== 'application/pdf' || !entry.data.base64) continue;
    const fileKey = entry.data.documentId || key;
    const bytes = entry.data.base64;
    if (!files.has(fileKey)) {
      if (size + bytes.length > 2500000) continue;
      size += bytes.length;
      files.set(fileKey,bytes);
    }
    const {base64,...metadata} = entry.data;
    entries.push([key,entry.action,fileKey,metadata]);
  }
  // If browser storage is already occupied, retain the newest subset.
  while (entries.length) {
    const used = new Set(entries.map(entry=>entry[2]));
    try {
      sessionStorage.setItem(pdfCacheStorageKey,JSON.stringify({account:pagesReadAccount,pending:pagesWritesPending>0,
        entries,files:[...files].filter(([key])=>used.has(key))}));
      return;
    } catch (_) {entries.pop();}
  }
  try {sessionStorage.removeItem(pdfCacheStorageKey);} catch (_) {}
}

function restorePdfReads() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(pdfCacheStorageKey) || 'null');
    if (stored?.account !== pagesReadAccount || stored.pending || !Array.isArray(stored.entries) || !Array.isArray(stored.files)) {
      sessionStorage.removeItem(pdfCacheStorageKey);return;
    }
    const files = new Map(stored.files);
    for (const [key,action,fileKey,metadata] of stored.entries) {
      if (!persistentPdfReads.has(action) || JSON.parse(key)[0] !== pagesReadAccount || !files.has(fileKey)) continue;
      const data={...metadata,base64:files.get(fileKey)};
      if(data.mimeType !== 'application/pdf') continue;
      pagesReadCache.set(key,{action,documentType:data.type,data,ready:true,promise:Promise.resolve(data)});
    }
  } catch (_) {try {sessionStorage.removeItem(pdfCacheStorageKey);} catch (_) {}}
}

function persistPageReads() {
  if (!pagesReadAccount) { eraseStoredPageReads(); return; }
  const entries = [];
  for (const [key,entry] of pagesReadCache) {
    if (entry.ready && !memoryOnlyReads.has(entry.action)) entries.push([key,entry.action,entry.data]);
  }
  try { sessionStorage.removeItem(pdfCacheStorageKey); sessionStorage.setItem(pageCacheStorageKey,JSON.stringify({account:pagesReadAccount,pending:pagesWritesPending>0,entries})); }
  catch (_) { eraseStoredPageReads(); }
  persistPdfReads();
}

function initializeSilemburPageCache() {
  try { sessionStorage.removeItem('silembur:read-cache:v7'); sessionStorage.removeItem('silembur:read-cache:v8'); } catch (_) { /* Storage is optional. */ }
  pagesReadAccount = pagesActiveReadAccount();
  pagesReadCache.clear();
  // A new navigation from Portal must fetch current data. Only a reload restores this tab's snapshot.
  const reload = typeof performance !== 'undefined' && performance.getEntriesByType?.('navigation')?.[0]?.type === 'reload';
  if (!reload || !pagesReadAccount) { eraseStoredPageReads(); return; }
  try {
    const snapshot = JSON.parse(sessionStorage.getItem(pageCacheStorageKey) || 'null');
    if (snapshot?.account !== pagesReadAccount || snapshot.pending || !Array.isArray(snapshot.entries)) {
      eraseStoredPageReads(); return;
    }
    for (const [key,action,data] of snapshot.entries) {
      if (typeof key !== 'string' || !cachedPageReads.has(action) || memoryOnlyReads.has(action)) continue;
      if (JSON.parse(key)[0] !== pagesReadAccount) continue;
      pagesReadCache.set(key,{action,data,ready:true,promise:Promise.resolve(data)});
    }
    restorePdfReads();
  } catch (_) { pagesReadCache.clear(); eraseStoredPageReads(); }
}

function pagesActiveReadAccount() {
  const session = pagesSession?.current();
  if (!session?.accessToken || session.mustChangePassword || !session.profile?.username) return null;
  // Access-token rotation is part of the same account's active Portal session.
  return JSON.stringify([session.profile.username,session.profile.role ?? null]);
}

function observePageReadAccount(account) {
  if (pagesReadAccount === account) return;
  pagesReadCache.clear();
  eraseStoredPageReads();
  pagesReadAccount = account;
}

function pagesReadKey(account, action, payload) {
  const fields = Object.keys(payload).sort().map(field => [field,payload[field]]);
  return JSON.stringify([account,action,fields]);
}

function clearSilemburPageCache() {
  pagesReadCache.clear();
  eraseStoredPageReads();
  if (typeof ui !== 'undefined') ui.initialDashboard = null;
}

async function pagesTransport(request) {
  if (!cachedPageReads.has(request.action)) {
    if (uncachedPageReads.has(request.action)) return pagesRemoteTransport(request);
    // Confirmed writes invalidate the relevant stored reads.
    pagesWritesPending++;
    persistPageReads();
    try {
      const data = await pagesRemoteTransport(request);
      invalidatePageReads(request.action);
      return data;
    } catch (error) {
      // A disconnected request may have completed on the server.
      if (['TRANSPORT','INTERNAL_ERROR'].includes(error.code)) invalidatePageReads(request.action);
      throw error;
    } finally { pagesWritesPending--; persistPageReads(); }
  }

  const account = pagesActiveReadAccount();
  observePageReadAccount(account);
  if (!account) return pagesRemoteTransport(request);
  if (pagesWritesPending) return pagesRemoteTransport(request);
  const key = pagesReadKey(account,request.action,request.payload);
  const existing = pagesReadCache.get(key);
  if (existing) {
    if (typeof ui !== 'undefined' && typeof ui.rpcBackendTimings?.set === 'function') {
      ui.rpcBackendTimings.set(request.requestId,{serverMs:null,cacheHit:true});
    }
    return existing.promise;
  }
  const entry = {action:request.action,documentType:request.payload.type};
  entry.promise = pagesRemoteTransport(request).then(data => {
    if (pagesReadCache.get(key) === entry) {
      entry.data = data;
      entry.ready = true;
      if (request.action === 'document.openPdf' && data.documentId) {
        const downloadKey = pagesReadKey(account,'document.download',{documentId:data.documentId});
        pagesReadCache.set(downloadKey,{action:'document.download',data,ready:true,promise:Promise.resolve(data)});
        if (data.generated) {
          invalidatePageReads('document.generate');
          persistPageReads();
        }
      }
      if (!memoryOnlyReads.has(entry.action) || persistentPdfReads.has(entry.action)) persistPageReads();
    }
    return data;
  },error => {
    if (pagesReadCache.get(key) === entry) pagesReadCache.delete(key);
    throw error;
  });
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
  initializeSilemburPageCache();
  const pagesAccount = pagesSession.current()?.profile?.username;
  window.addEventListener?.('pageshow',event => {
    if (!event.persisted || !ui.identity) return;
    if (!pagesSession.requireLogin()) return;
    if (pagesSession.current()?.profile?.username !== pagesAccount || pagesSession.current()?.mustChangePassword) {
      clearSession(); location.replace(pagesPortalUrl); return;
    }
    clearSilemburPageCache();
    go('dashboard',{}, {preserveContent:true});
  });
  pagesSession.onChange(session => {
    observePageReadAccount(pagesActiveReadAccount());
    if (!session || session.mustChangePassword || session.profile?.username !== pagesAccount) {
      clearSession();
      location.replace(pagesPortalUrl);
    }
  });
  try {
    ui.initialDashboard = await rpcCall('ui.bootstrap');
    ui.identity = ui.initialDashboard.identity;
    await go('dashboard');
  } catch (error) {
    clearSession();
    loginScreen(error.message,pagesPortalUrl);
  }
}
