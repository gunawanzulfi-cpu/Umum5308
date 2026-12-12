/*
 * Portal Terpadu · sesi bersama untuk halaman portal dan ketiga aplikasi.
 * Semua aplikasi berada di satu origin GitHub Pages sehingga token dibaca dari penyimpanan yang sama.
 * "Ingat saya" → localStorage (bertahan hingga refresh token habis); tanpa centang → sessionStorage
 * (hilang saat tab ditutup). Tidak ada skrip pihak ketiga dan tidak ada innerHTML dari data server.
 */
(function (global) {
  'use strict';

  const KEY = 'portal-terpadu:sesi:v1';
  const REFRESH_MARGIN_MS = 5 * 60 * 1000;
  const config = { apiUrl: '', loginUrl: '../portal/' };
  let refreshing = null;
  let timer = null;

  function configure(options) {
    Object.assign(config, options || {});
    return api;
  }

  function read(storage) {
    try { return JSON.parse(storage.getItem(KEY) || 'null'); } catch (error) { return null; }
  }

  function current() {
    const session = read(localStorage) || read(sessionStorage);
    if (!session || !(session.refreshExpiresAt > Date.now())) return null;
    return session;
  }

  function save(data) {
    const session = {
      accessToken: data.accessToken, accessExpiresAt: data.accessExpiresAt,
      refreshToken: data.refreshToken, refreshExpiresAt: data.refreshExpiresAt, remember: data.remember === true, mustChangePassword: data.mustChangePassword === true,
      profile: data.profile, portal: data.portal, modules: data.modules, savedAt: Date.now()
    };
    clear(true);
    (session.remember ? localStorage : sessionStorage).setItem(KEY, JSON.stringify(session));
    return session;
  }

  function clear(silent) {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    if (!silent && timer) { clearTimeout(timer); timer = null; }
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

  async function refresh() {
    const session = current();
    if (!session) throw Object.assign(new Error('Sesi berakhir. Silakan masuk kembali.'), { code: 'AUTH_REQUIRED' });
    if (!refreshing) {
      refreshing = core('refresh', { refreshToken: session.refreshToken })
        .then(data => { const saved = save(data); schedule(); notify(saved); return saved; })
        .catch(error => {
          if (['AUTH_REQUIRED', 'SESSION_EXPIRED'].indexOf(error.code) >= 0) clear();
          throw error;
        })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  async function accessToken() {
    const session = current();
    if (!session) throw Object.assign(new Error('Sesi berakhir. Silakan masuk kembali.'), { code: 'AUTH_REQUIRED' });
    if (session.accessExpiresAt - Date.now() > REFRESH_MARGIN_MS) return session.accessToken;
    return (await refresh()).accessToken;
  }

  /** Perpanjangan di latar belakang sekitar 5 menit sebelum token akses habis (PRD §6.3). */
  function schedule() {
    if (timer) clearTimeout(timer);
    const session = current();
    if (!session) return;
    const wait = Math.max(session.accessExpiresAt - Date.now() - REFRESH_MARGIN_MS, 5000);
    timer = setTimeout(() => { refresh().catch(() => {}); }, wait);
  }

  const listeners = [];
  function onChange(listener) { listeners.push(listener); }
  function notify(session) { listeners.forEach(listener => { try { listener(session); } catch (error) { /* abaikan */ } }); }

  global.addEventListener('storage', event => {
    if (event.key === KEY) { schedule(); notify(current()); }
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

  /** Memanggil backend aplikasi dengan token di body. Coba perpanjang sekali bila token ditolak. */
  async function callApp(appApiUrl, action, body) {
    const send = async () => post(appApiUrl, Object.assign({ action, token: await accessToken() }, body || {}));
    try {
      return await send();
    } catch (error) {
      if (['AUTH_REQUIRED', 'SESSION_EXPIRED'].indexOf(error.code) < 0) throw error;
      try { await refresh(); return await send(); } catch (retryError) {
        if (['AUTH_REQUIRED', 'SESSION_EXPIRED'].indexOf(retryError.code) >= 0) {
          clear();
          global.location.replace(loginUrlWithNext());
        }
        throw retryError;
      }
    }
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

  async function callCore(action, body) {
    return core(action, Object.assign({ token: await accessToken() }, body || {}));
  }

  async function logout(everywhere) {
    const session = current();
    try {
      if (session && everywhere) await callCore('logoutAll');
      else if (session) await core('logout', { token: session.accessToken, refreshToken: session.refreshToken });
    } finally {
      clear();
      notify(null);
    }
  }

  const api = {
    configure, current, save, clear, core, callCore, callApp, refresh, accessToken, schedule, requireLogin,
    safeNext, logout, onChange, warm
  };
  global.PortalSession = api;
})(window);
