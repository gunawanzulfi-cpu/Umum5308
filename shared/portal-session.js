/*
 * Portal Terpadu · sesi bersama untuk halaman portal dan ketiga aplikasi.
 * Semua aplikasi berada di satu origin GitHub Pages sehingga token dibaca dari penyimpanan yang sama.
 * "Ingat saya" → localStorage (bertahan hingga refresh token habis); tanpa centang → sessionStorage
 * (hilang saat tab ditutup). Tidak ada skrip pihak ketiga dan tidak ada innerHTML dari data server.
 */
(function (global) {
  'use strict';

  const KEY = 'portal-terpadu:sesi:v1';
  const LOGOUT_KEY = 'portal-terpadu:keluar:v1';
  const CACHE_PREFIX = 'portal-terpadu:cache:v1:';
  const REFRESH_MARGIN_MS = 5 * 60 * 1000;
  const REFRESH_RETRY_MS = 30000;
  const REFRESH_TIMEOUT_MS = 15000;
  const config = { apiUrl: '', loginUrl: '../portal/' };
  let refreshing = null;
  let timer = null;

  function configure(options) {
    Object.assign(config, options || {});
    return api;
  }

  function read(storage, key = KEY) {
    try { return JSON.parse(storage.getItem(key) || 'null'); } catch (error) { return null; }
  }

  function storedSession() {
    return read(localStorage) || read(sessionStorage);
  }

  function current() {
    const session = storedSession();
    if (!session || !(session.refreshExpiresAt > Date.now())) return null;
    const logout = read(localStorage, LOGOUT_KEY);
    if (logout?.account === accountId(session) && signedInAt(session) <= logout.at) return null;
    return session;
  }

  function save(data, previous) {
    const now = Date.now();
    const logout = read(localStorage, LOGOUT_KEY);
    const loginTime = logout?.account === accountId(data) ? Math.max(now, logout.at + 1) : now;
    const session = {
      accessToken: data.accessToken, accessExpiresAt: data.accessExpiresAt,
      refreshToken: data.refreshToken, refreshExpiresAt: data.refreshExpiresAt, remember: data.remember === true, mustChangePassword: data.mustChangePassword === true,
      profile: data.profile, portal: data.portal, modules: data.modules, savedAt: now,
      signedInAt: previous ? signedInAt(previous) : loginTime
    };
    const storage = session.remember ? localStorage : sessionStorage;
    const other = session.remember ? sessionStorage : localStorage;
    storage.setItem(KEY, JSON.stringify(session));
    other.removeItem(KEY);
    return session;
  }

  function clear(silent) {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!silent && timer) { clearTimeout(timer); timer = null; }
  }

  function accountId(session) {
    return String(session?.profile?.user_id || session?.profile?.username || '');
  }

  function signedInAt(session) {
    return Number(session?.signedInAt ?? session?.savedAt ?? 0);
  }

  function sameLogin(a, b) {
    return Boolean(accountId(a) && accountId(a) === accountId(b) && signedInAt(a) === signedInAt(b));
  }

  function sameAuthorization(a, b) {
    return sameLogin(a, b) && a.profile.role === b.profile.role && a.mustChangePassword === b.mustChangePassword;
  }

  function sameCredentials(a, b) {
    return sameLogin(a, b) && a.accessToken === b.accessToken && a.refreshToken === b.refreshToken;
  }

  function cachePrefix(session) {
    const id = accountId(session);
    return id ? CACHE_PREFIX + encodeURIComponent(id) + ':' : '';
  }

  function accountCacheKey(namespace, session = current()) {
    const prefix = cachePrefix(session);
    return prefix ? prefix + encodeURIComponent(session.profile.role || '') + ':' + namespace : '';
  }

  function clearAccountCache(session, stores = [localStorage, sessionStorage]) {
    const prefix = cachePrefix(session);
    if (!prefix) return;
    const legacy = 'perjadin.portal.dashboard.v2:' + accountId(session) + ':';
    for (const storage of stores) {
      try {
        for (let index = storage.length - 1; index >= 0; index--) {
          const key = storage.key(index);
          if (key && (key.startsWith(prefix) || key.startsWith(legacy))) storage.removeItem(key);
        }
      } catch (_) {}
    }
  }

  async function post(url, body, signal) {
    if (!url || /GANTI_/.test(url)) throw Object.assign(new Error('URL API belum diatur.'), { code: 'CONFIG_INCOMPLETE' });
    let response;
    try {
      response = await fetch(url, {
        method: 'POST', credentials: 'omit', redirect: 'follow', signal,
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body)
      });
    } catch (error) {
      if (signal && signal.aborted) throw error;
      throw Object.assign(new Error('Tidak dapat terhubung ke server. Periksa koneksi internet.'), { code: 'NETWORK' });
    }
    let envelope;
    try {
      envelope = await response.json();
    } catch (error) {
      if (signal && signal.aborted) throw error;
      envelope = null;
    }
    if (!envelope || typeof envelope.ok !== 'boolean') {
      throw Object.assign(new Error('Server memberi respons yang tidak dikenali.'), { code: 'BAD_RESPONSE' });
    }
    if (envelope.ok) return envelope.data;
    if (!envelope.error && (envelope.code || envelope.message)) {
      // Format lama {ok,code,message}: backend aplikasi belum diperbarui ke versi Portal.
      throw Object.assign(new Error('Server aplikasi ini belum memakai versi Portal (' + (envelope.code || 'format lama') +
        '). Pasang berkas Apps Script versi Portal lalu deploy versi baru.'), { code: 'BACKEND_LAMA' });
    }
    const error = new Error(envelope.error && envelope.error.message || 'Permintaan gagal.');
    error.code = envelope.error && envelope.error.code;
    throw error;
  }

  const core = (action, body, signal) => post(config.apiUrl, Object.assign({ action }, body || {}), signal);

  const authFailed = error => error.code === 'AUTH_REQUIRED' || error.code === 'SESSION_EXPIRED';
  const retryable = error => error.code === 'NETWORK' || error.code === 'BAD_RESPONSE';
  const expired = () => Object.assign(new Error('Sesi berakhir. Silakan masuk kembali.'), { code: 'AUTH_REQUIRED' });
  const changed = () => Object.assign(new Error('Sesi Portal berubah. Silakan ulangi tindakan.'), { code: 'SESSION_CHANGED' });

  function withSessionLock(session, task) {
    const locks = global.navigator?.locks;
    return session.remember && locks ? locks.request(KEY + ':refresh', task) : task();
  }

  async function timedSessionRequest(action, body) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);
    try {
      return await core(action, body, controller.signal);
    } catch (error) {
      if (controller.signal.aborted) {
        throw Object.assign(new Error('Permintaan sesi sedang tertunda. Coba lagi.'), { code: 'NETWORK' });
      }
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function refreshInPlace(session) {
    const active = storedSession();
    if (!sameLogin(session, active)) throw changed();
    if (!current()) throw expired();
    if (!sameCredentials(session, active)) return active;
    try {
      const data = await timedSessionRequest('refresh', { refreshToken: active.refreshToken });
      const latest = storedSession();
      if (!sameLogin(active, latest)) throw changed();
      const logout = read(localStorage, LOGOUT_KEY);
      if (logout?.account === accountId(latest) && signedInAt(latest) <= logout.at) throw changed();
      if (!sameCredentials(active, latest)) {
        if (!current()) throw expired();
        return latest;
      }
      if (!data?.accessToken || !(data.accessExpiresAt > Date.now())) {
        throw Object.assign(new Error('Respons perpanjangan sesi tidak lengkap.'), { code: 'BAD_RESPONSE' });
      }
      const saved = save({ ...active, ...data, remember: active.remember }, active);
      notify(saved, 'refresh');
      return saved;
    } catch (error) {
      const latest = storedSession();
      if (!sameLogin(active, latest)) throw changed();
      if (!sameCredentials(active, latest) && current()) return latest;
      if (authFailed(error) && sameCredentials(active, latest)) {
        clear();
        notify(null, 'expired');
      }
      throw error;
    }
  }

  async function refresh() {
    const session = current();
    if (!session) throw expired();
    if (sameLogin(session, refreshing?.session)) return refreshing.promise;
    const request = {session, promise: null};
    request.promise = withSessionLock(session, () => refreshInPlace(session)).then(latest => {
      schedule();
      return latest;
    }).finally(() => {
      if (refreshing === request) refreshing = null;
    });
    refreshing = request;
    return request.promise;
  }

  async function accessToken() {
    const session = current();
    if (!session) throw expired();
    if (session.accessExpiresAt - Date.now() > REFRESH_MARGIN_MS) return session.accessToken;
    try {
      return (await refresh()).accessToken;
    } catch (error) {
      const latest = current();
      if (retryable(error) && sameAuthorization(latest, session) && latest.accessExpiresAt > Date.now()) {
        schedule(REFRESH_RETRY_MS);
        return latest.accessToken;
      }
      throw error;
    }
  }

  /** Perpanjangan di latar belakang sekitar 5 menit sebelum token akses habis (PRD §6.3). */
  function schedule(retryDelay) {
    if (timer) clearTimeout(timer);
    timer = null;
    const session = current();
    if (!session) return;
    const wait = retryDelay ?? Math.max(session.accessExpiresAt - Date.now() - REFRESH_MARGIN_MS, 5000);
    timer = setTimeout(async () => {
      timer = null;
      if (!current()) { notify(null, 'expired'); return; }
      try { await refresh(); }
      catch (error) { if (current() && retryable(error)) schedule(REFRESH_RETRY_MS); }
    }, wait);
  }

  const listeners = [];
  function onChange(listener) { listeners.push(listener); }
  function notify(session, reason) { listeners.forEach(listener => { try { listener(session, reason); } catch (error) { /* abaikan */ } }); }

  global.addEventListener('storage', event => {
    if (event.key === LOGOUT_KEY) {
      const notice = read(localStorage, LOGOUT_KEY);
      const session = storedSession();
      if (session && notice?.account === accountId(session) && signedInAt(session) <= notice.at) {
        clear();
        clearAccountCache(session, [sessionStorage]);
        notify(null, 'logout');
      }
    } else if (event.key === KEY) {
      schedule();
      const session = current();
      notify(session, session ? 'storage' : 'expired');
    }
  });
  global.addEventListener('online', () => { if (current()) schedule(); });
  global.document?.addEventListener('visibilitychange', () => {
    if (global.document.visibilityState === 'visible' && current()) schedule();
  });

  function loginUrlWithNext() {
    const url = new URL(config.loginUrl, global.location.href);
    url.searchParams.set('next', global.location.pathname + global.location.search + global.location.hash);
    return url.toString();
  }

  /** Untuk halaman aplikasi: kirim ke login portal tanpa kehilangan halaman tujuan (PRD §8.6). */
  function requireLogin() {
    const session = current();
    if (!session) { global.location.replace(loginUrlWithNext()); return null; }
    schedule();
    return session;
  }

  /** Hanya tujuan pada origin yang sama yang diterima, untuk mencegah open redirect. */
  function safeNext(value) {
    if (!value) return '';
    try {
      const url = new URL(value, global.location.href);
      return url.origin === global.location.origin ? url.pathname + url.search + url.hash : '';
    } catch (error) {
      return '';
    }
  }

  /** Coba ulang sekali dengan token terbaru jika backend menolak autentikasi. */
  async function authorizedRequest(request, redirectOnExpiry) {
    const owner = storedSession();
    let attempted;
    const send = token => {
      if (!sameAuthorization(owner, current())) throw changed();
      attempted = token;
      return request(token);
    };
    try {
      return await send(await accessToken());
    } catch (error) {
      if (!authFailed(error)) throw error;
      const latest = current();
      if (latest && !sameAuthorization(owner, latest)) throw changed();
      try {
        const renewed = latest && attempted && latest.accessToken !== attempted ? latest : await refresh();
        return await send(renewed.accessToken);
      } catch (retryError) {
        if (authFailed(retryError)) {
          const active = storedSession();
          if (active && (!sameAuthorization(owner, active) || (attempted && active.accessToken !== attempted))) throw changed();
          clear();
          notify(null, 'expired');
          if (redirectOnExpiry) global.location.replace(loginUrlWithNext());
        }
        throw retryError;
      }
    }
  }

  function callApp(appApiUrl, action, body) {
    return authorizedRequest(token => post(appApiUrl, Object.assign({ action, token }, body || {})), true);
  }

  /** Membangunkan backend aplikasi di latar belakang (paling sering tiap 5 menit) agar membuka menu lebih cepat. */
  function warm(urls) {
    const key = 'portal-terpadu:warm';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 5 * 60 * 1000) return;
    sessionStorage.setItem(key, String(Date.now()));
    (urls || []).filter(Boolean).forEach(url => {
      fetch(url, { method: 'GET', mode: 'no-cors', credentials: 'omit', cache: 'no-store' }).catch(() => {});
    });
  }

  function callCore(action, body) {
    return authorizedRequest(token => core(action, Object.assign({ token }, body || {})), false);
  }

  async function logout(everywhere) {
    const owner = storedSession();
    if (!owner) { clear(); notify(null, 'logout'); return; }
    const signedOutAt = Date.now();
    return withSessionLock(owner, async () => {
      const active = storedSession();
      if (active && !sameLogin(owner, active)) return;
      try {
        if (active && everywhere) {
          const valid = active.accessExpiresAt > Date.now() ? active : await refreshInPlace(active);
          await timedSessionRequest('logoutAll', { token: valid.accessToken });
        } else if (active) await timedSessionRequest('logout', { token: active.accessToken, refreshToken: active.refreshToken });
      } finally {
        const latest = storedSession();
        if (!latest || sameLogin(owner, latest)) {
          try { localStorage.setItem(LOGOUT_KEY, JSON.stringify({ account: accountId(owner), at: signedOutAt })); } catch (_) {}
          clear();
          clearAccountCache(owner);
          notify(null, 'logout');
        }
      }
    });
  }

  const api = {
    configure, current, save, clear, core, callCore, callApp, refresh, accessToken, schedule, requireLogin,
    safeNext, logout, onChange, warm, accountCacheKey
  };
  global.PortalSession = api;
})(window);
