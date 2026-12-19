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
  'calendar.list','payment.list','report.queue','audit.list'
]);
const navigationPageReads = new Set([
  'ui.bootstrap','submission.list','master.employeeOptions','report.mine','report.archiveList','document.list'
]);
const uncachedPageReads = new Set([
  'ui.context','ui.navigation','auth.me','budget.editContext','approval.preview','profile.media',
  'document.preview','document.download','attachment.download','report.archiveFile','payment.preview'
]);
let pagesWritesPending = 0;
let pagesWarmup = null;
let pagesReadToken = null;
const submissionReads = ['ui.bootstrap','dashboard.get','submission.list','submission.get','submission.form'];
const affectedPageReads = {
  'submission.saveDraft':submissionReads,
  'submission.sendDraft':submissionReads,
  'submission.submit':submissionReads,
  'submission.adjust':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
  'submission.lock':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
  'review.start':submissionReads,
  'review.returnForRevision':submissionReads,
  'review.finalize':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
  'approval.finalize':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
  'approval.correct':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
  'approval.cancel':[...submissionReads,'budget.summary','calendar.list','document.list','report.mine','report.archiveList'],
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

function silemburPageCacheTtl(action) {
  return 60000;
}

function invalidatePageReads(action) {
  const affected = affectedPageReads[action];
  if (pagesWarmup) for (const read of affected || navigationPageReads) pagesWarmup.invalidated.add(read);
  if (!affected) { pagesReadCache.clear(); return; }
  for (const [key,entry] of pagesReadCache) {
    if (affected.includes(entry.action)) pagesReadCache.delete(key);
  }
}

function pagesActiveReadToken() {
  const session = pagesSession?.current();
  return session?.accessToken && session.accessExpiresAt > Date.now() && !session.mustChangePassword
    ? session.accessToken : null;
}

function observePageReadToken(token) {
  if (pagesReadToken === token) return;
  pagesReadCache.clear();
  pagesReadToken = token;
}

function pagesReadKey(token, action, payload) {
  const fields = Object.keys(payload).sort().map(field => [field,payload[field]]);
  return JSON.stringify([token,action,fields]);
}

function rememberPageRead(key, entry) {
  if (!pagesReadCache.has(key) && pagesReadCache.size >= 24) pagesReadCache.delete(pagesReadCache.keys().next().value);
  pagesReadCache.set(key,entry);
}

function clearSilemburPageCache(route, params = {}) {
  const routeReads = {
    dashboard:['ui.bootstrap','dashboard.get','budget.summary'],
    request:params.id ? ['submission.form','submission.get'] : ['master.employeeOptions'],
    history:['submission.list','submission.get','submission.form'],
    records:['submission.list','submission.get','submission.form'],
    personal:['submission.list','submission.get','submission.form'],
    verification:['submission.list','submission.get','submission.form'],
    approval:['submission.list','submission.get','submission.form'],
    decisions:['submission.list','submission.get','submission.form'],
    calendar:['calendar.list'], budget:['budget.summary'],
    payment:['payment.list'], spkl:['document.list'], attendance:['document.list'],
    report:['report.mine'], reportArchive:['report.archiveList'], reportQueue:['report.queue'],
    master:['master.list'], accounts:['master.list'], audit:['audit.list'],
    profile:['profile.media']
  }[route] || [];
  for (const [key,entry] of pagesReadCache) {
    if (routeReads.includes(entry.action)) pagesReadCache.delete(key);
  }
  if (pagesWarmup) for (const action of routeReads) pagesWarmup.invalidated.add(action);
}

async function warmSilemburPages() {
  const token = pagesActiveReadToken();
  if (!ui.identity || document.hidden || !token || pagesWritesPending || pagesWarmup) return;
  observePageReadToken(token);
  const scope = {invalidated:new Set()};
  pagesWarmup = scope;
  try {
    const reads = await rpcCall('ui.navigation',{period:boardMonth()});
    if (!Array.isArray(reads) || scope !== pagesWarmup || token !== pagesActiveReadToken() || pagesWritesPending) return;
    const now = Date.now();
    for (const {action,payload,data} of reads) {
      if (!navigationPageReads.has(action) || scope.invalidated.has(action)) continue;
      const key = pagesReadKey(token,action,payload);
      if (pagesReadCache.get(key)?.until > now) continue;
      rememberPageRead(key,{action,until:now+silemburPageCacheTtl(action),promise:Promise.resolve(data)});
    }
  } catch (_) {
    // Older deployments and connection failures use the usual page requests.
  } finally {
    if (pagesWarmup === scope) pagesWarmup = null;
  }
}

async function pagesTransport(request) {
  if (!cachedPageReads.has(request.action)) {
    if (uncachedPageReads.has(request.action)) return pagesRemoteTransport(request);
    // Mutations invalidate scoped reads. Unknown actions remain conservative.
    pagesWritesPending++;
    invalidatePageReads(request.action);
    try { return await pagesRemoteTransport(request); }
    finally { pagesWritesPending--; invalidatePageReads(request.action); }
  }

  const token = pagesActiveReadToken();
  const now = Date.now();
  if (!token) {
    pagesReadCache.clear();
    pagesReadToken = null;
    return pagesRemoteTransport(request);
  }
  observePageReadToken(token);
  if (pagesWritesPending) return pagesRemoteTransport(request);
  const key = pagesReadKey(token,request.action,request.payload);
  const existing = pagesReadCache.get(key);
  if (existing?.until > now) {
    if (typeof ui !== 'undefined' && typeof ui.rpcBackendTimings?.set === 'function') {
      ui.rpcBackendTimings.set(request.requestId,{serverMs:null,cacheHit:true});
    }
    return existing.promise;
  }
  const entry = {until:Infinity,action:request.action};
  entry.promise = pagesRemoteTransport(request).then(data => {
    entry.until = Date.now() + silemburPageCacheTtl(request.action);
    return data;
  },error => {
    if (pagesReadCache.get(key) === entry) pagesReadCache.delete(key);
    throw error;
  });
  rememberPageRead(key,entry);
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
  const pagesAccount = pagesSession.current()?.profile?.username;
  pagesSession.onChange(session => {
    pagesReadCache.clear();
    pagesWarmup = null;
    if (!session || session.profile?.username !== pagesAccount) {
      clearSession();
      location.replace(pagesPortalUrl);
    }
  });
  try {
    ui.initialDashboard = await rpcCall('ui.bootstrap');
    ui.identity = ui.initialDashboard.identity;
    await go('dashboard');
    setTimeout(warmSilemburPages,250);
  } catch (error) {
    clearSession();
    loginScreen(error.message,pagesPortalUrl);
  }
}
