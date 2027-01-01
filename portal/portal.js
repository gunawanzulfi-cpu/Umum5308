/* Portal Terpadu · halaman login, pilihan aplikasi, kelola user, dan audit. */
(function () {
  'use strict';

  const settings = window.PORTAL_CONFIG || {};
  const Session = window.PortalSession.configure({ apiUrl: settings.apiUrl, loginUrl: './' });
  const ITERATIONS = settings.pbkdf2Iterations || 600000;
  const $ = id => document.getElementById(id);
  const encoder = new TextEncoder();
  const toHex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  const fromHex = hex => Uint8Array.from(hex.match(/../g), part => parseInt(part, 16));
  const ROLE_LABEL = { admin: 'Admin', kpa: 'KPA', pegawai: 'Pegawai' };
  const timeFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Makassar' });

  /** Membuat elemen DOM tanpa innerHTML agar data dari server tidak pernah dieksekusi sebagai HTML. */
  function h(tag, attributes, ...children) {
    const element = document.createElement(tag);
    Object.entries(attributes || {}).forEach(([key, value]) => {
      if (value === false || value === null || value === undefined) return;
      if (key === 'text') element.textContent = value;
      else if (key.startsWith('on')) element.addEventListener(key.slice(2), value);
      else element.setAttribute(key, value === true ? '' : value);
    });
    children.flat().forEach(child => {
      if (child !== null && child !== undefined) element.append(child.nodeType ? child : document.createTextNode(child));
    });
    return element;
  }

  function toast(message) {
    const box = $('toast');
    box.textContent = message;
    box.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { box.hidden = true; }, 4000);
  }

  async function proof(password, salt) {
    const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    return toHex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(salt),
      iterations: ITERATIONS }, key, 256));
  }

  /** Hash baru untuk disimpan: SHA-256(hex(PBKDF2)), format sama dengan panel hash SIPERBA. */
  async function newCredential(password) {
    const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
    const derived = await proof(password, salt);
    return { salt, hash: toHex(await crypto.subtle.digest('SHA-256', encoder.encode(derived))) };
  }

  // ---------- Login (PRD §6.2) ----------
  const saltCache = new Map();
  const SALT_KEY = 'portal-terpadu:salt:';
  const LOGIN_CORE_TIMEOUT_MS = 20000;

  async function requestLoginCore(action, payload) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), LOGIN_CORE_TIMEOUT_MS);
    try {
      return await Session.core(action, payload, controller.signal);
    } catch (error) {
      if (!controller.signal.aborted) throw error;
      const stage = action === 'salt' ? 'menyiapkan akun' : 'memeriksa login';
      throw new Error('CORE belum merespons saat ' + stage + '. Silakan coba masuk lagi.');
    } finally {
      clearTimeout(timeout);
    }
  }

  /** Salt tidak rahasia; disimpan di perangkat agar login berikutnya hemat satu panggilan server. */
  function fetchSalt(identifier, fresh) {
    const key = identifier.trim().toLowerCase();
    if (!key) return Promise.reject(new Error('Isi username atau email.'));
    if (fresh) saltCache.delete(key);
    if (!saltCache.has(key)) {
      let stored;
      try { if (!fresh) stored = localStorage.getItem(SALT_KEY + key); } catch (error) { /* abaikan */ }
      const readSalt = /^[a-f0-9]{32}$/i.test(stored || '')
        ? Promise.resolve({ salt: stored, recheckOnFailure: true })
        : requestLoginCore('salt', { identifier: key }).then(data => {
          if (!data || typeof data.salt !== 'string' || !/^[a-f0-9]{32}$/i.test(data.salt)) {
            throw new Error('CORE memberi respons login yang tidak dikenali.');
          }
          try { localStorage.setItem(SALT_KEY + key, data.salt); } catch (error) { /* abaikan */ }
          return { salt: data.salt, recheckOnFailure: false };
        });
      const pending = readSalt.catch(error => {
        if (saltCache.get(key) === pending) saltCache.delete(key);
        throw error;
      });
      saltCache.set(key, pending);
    }
    return saltCache.get(key);
  }

  function setLoginStatus(message, info = false) {
    const status = $('login-status');
    status.classList.toggle('info', info);
    status.textContent = message;
  }

  function showLogin(message) {
    $('app').hidden = true;
    $('login').hidden = false;
    setLoginStatus(message || '', true);
    $('identifier').focus();
  }

  async function signIn(event) {
    event.preventDefault();
    const button = $('login-button');
    if (button.disabled) return;
    const identifier = $('identifier').value.trim().toLowerCase();
    const password = $('password').value;
    const remember = $('remember').checked;
    if (!identifier || !password) { setLoginStatus('Isi username/email dan password.'); return; }
    button.disabled = true;
    button.textContent = 'Memeriksa…';
    try {
      const attempt = async salt => {
        setLoginStatus('Memeriksa password di perangkat…', true);
        const loginProof = await proof(password, salt);
        setLoginStatus('Menunggu hasil masuk dari CORE…', true);
        return requestLoginCore('login', { identifier, proof: loginProof, remember });
      };
      setLoginStatus('Menyiapkan akun melalui CORE…', true);
      const cached = await fetchSalt(identifier);
      const recheckSalt = cached.recheckOnFailure;
      cached.recheckOnFailure = true;
      let data;
      try {
        data = await attempt(cached.salt);
      } catch (error) {
        // Salt tersimpan bisa usang setelah ganti password; coba sekali dengan salt terbaru.
        if (error.code !== 'INVALID_CREDENTIALS' || !recheckSalt) throw error;
        setLoginStatus('Memeriksa ulang data akun di CORE…', true);
        const fresh = await fetchSalt(identifier, true);
        if (fresh.salt.toLowerCase() === cached.salt.toLowerCase()) throw error;
        fresh.recheckOnFailure = true;
        data = await attempt(fresh.salt);
      }
      Session.save(data);
      Session.schedule();
      if (data.mustChangePassword) { openPortal(); return; }
      goNextOrPortal();
    } catch (error) {
      setLoginStatus(error.message || 'Login gagal.');
    } finally {
      $('password').value = '';
      button.disabled = false;
      button.textContent = 'Masuk';
    }
  }

  function goNextOrPortal() {
    const next = Session.safeNext(new URLSearchParams(location.search).get('next'));
    if (next && next !== location.pathname) { location.assign(next); return; }
    history.replaceState(null, '', location.pathname);
    openPortal();
  }

  // ---------- Portal ----------
  function allowed(action) {
    const session = Session.current();
    return !!(session && session.portal && session.portal.actions.indexOf(action) >= 0);
  }

  function moduleLink(module) {
    const moduleId = String(module.id ?? module.modul_id ?? module.kode ?? '').trim().toUpperCase();
    const isSilembur = ['SILEMBUR','LMB'].includes(moduleId) || String(module.nama ?? '').trim().toUpperCase() === 'SILEMBUR';
    if (isSilembur && settings.silemburLaunchUrl) {
      try {
        const launcher = new URL(settings.silemburLaunchUrl);
        if (launcher.origin === 'https://script.google.com' &&
          /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(launcher.pathname) &&
          !launcher.username && !launcher.password && !launcher.hash) return launcher.href;
      } catch (_) { /* Follow the normal module route if the launcher has not been configured correctly. */ }
    }
    if (!module.url) return '';
    try {
      const url = new URL(module.url,location.href);
      return url.origin === location.origin ? url.pathname + url.search + url.hash : '';
    } catch (_) { return ''; }
  }

  function portalAppIcon(module) {
    const identity = [module.id, module.modul_id, module.kode, module.nama].join(' ').toLowerCase();
    const kind = identity.includes('siperba') ? 'siperba' : identity.includes('perjadin') ? 'perjadin' :
      (identity.includes('silembur') || /\blmb\b/.test(identity)) ? 'silembur' : (module.ikon || 'box');
    const shapes = {
      siperba: '<path d="m6 9 6-3 6 3v7l-6 3-6-3z" fill="#26875d"/><path d="m6 9 6 3 6-3M12 12v7" fill="none" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><circle cx="18" cy="17" r="4.2" fill="#f3c34e"/><path d="M18 15v4m-2-2h4" stroke="#173b5e" stroke-width="1.5" stroke-linecap="round"/>',
      perjadin: '<path d="M3 17c4-7 6 4 10-2s5-2 5-7" fill="none" stroke="#26875d" stroke-width="1.6" stroke-dasharray="1.2 2" stroke-linecap="round"/><path d="M7 4.5a3.1 3.1 0 0 0-3.1 3.1C3.9 10 7 13 7 13s3.1-3 3.1-5.4A3.1 3.1 0 0 0 7 4.5Z" fill="#1766a6"/><circle cx="7" cy="7.6" r="1" fill="#fff"/><path d="M17 3.3a2.6 2.6 0 0 0-2.6 2.6c0 2 2.6 4.6 2.6 4.6s2.6-2.6 2.6-4.6A2.6 2.6 0 0 0 17 3.3Z" fill="#ed8b25"/><circle cx="17" cy="5.9" r=".8" fill="#fff"/>',
      silembur: '<rect x="4" y="5" width="16" height="13" rx="2" fill="#1766a6"/><path d="M4 8.5h16M8 3.7v3m8-3v3" fill="none" stroke="#ed8b25" stroke-width="1.5" stroke-linecap="round"/><circle cx="12" cy="13" r="4" fill="#fff"/><path d="M12 10.8v2.4l1.8 1.1" fill="none" stroke="#173b5e" stroke-width="1.25" stroke-linecap="round"/>'
    };
    const icon = h('span', { class: 'app-icon icon-' + kind, 'aria-hidden': 'true' });
    if (shapes[kind]) {
      const center = {siperba: 'translate(-2 -1.5)', perjadin: 'translate(1 1)', silembur: 'translate(0 1.5)'};
      icon.innerHTML = '<svg width="56" height="56" viewBox="0 0 24 24" focusable="false" aria-hidden="true"><g transform="' +
        center[kind] + '">' + shapes[kind] + '</g></svg>';
    }
    return {kind, icon};
  }

  function renderApps(session) {
    const list = $('apps');
    list.replaceChildren(...session.modules.map(module => {
      const href = moduleLink(module);
      if (!href) {
        const appIcon = portalAppIcon(module);
        return h('div', { class: 'app-card soon', 'aria-disabled': 'true' },
          appIcon.icon,
          h('strong', { text: module.nama }));
      }
      const appIcon = portalAppIcon(module);
      return h('a', { class: 'app-card', href },
        appIcon.icon,
        h('strong', { text: module.nama }));
    }));
  }

  function openPortal() {
    const session = Session.current();
    if (!session) { showLogin(); return; }
    $('login').hidden = true;
    $('app').hidden = false;
    $('portal-name').textContent = session.portal && session.portal.nama || 'Portal Terpadu';
    $('who').textContent = session.profile.nama + ' · ' + (ROLE_LABEL[session.profile.role] || session.profile.role);
    window.PortalProfileMedia?.mount($('portal-account-menu'),$('portal-profile-avatar'));
    document.querySelectorAll('[data-requires]').forEach(tab => { tab.hidden = !allowed(tab.dataset.requires); });
    renderApps(session);
    switchView('apps');
    if (!session.mustChangePassword) Session.warm(Object.values(settings.appApis || {}));
    $('apps').hidden = !!session.mustChangePassword;
    if (session.mustChangePassword) openPasswordDialog(null, true);
  }

  function switchView(name) {
    if (name !== 'apps' && !allowed(name === 'users' ? 'kelola_user' : 'lihat_audit')) name = 'apps';
    document.querySelectorAll('.view').forEach(view => { view.hidden = view.id !== 'view-' + name; });
    document.querySelectorAll('.tab').forEach(tab => {
      if (tab.dataset.view === name) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
    if (name === 'users') loadUsers();
    if (name === 'audit') loadAudit();
  }

  function handleAuthError(error) {
    if (['AUTH_REQUIRED', 'SESSION_EXPIRED'].includes(error.code) && !Session.current()) {
      showLogin(error.message);
      return true;
    }
    return false;
  }

  // ---------- Kelola user (F-08) ----------
  const userState = { page: 1, pageSize: 25, search: '', rows: [], total: 0, editing: null };

  function skeleton(tbody, columns) {
    tbody.replaceChildren(...Array.from({ length: 3 }, () =>
      h('tr', { class: 'skeleton' }, Array.from({ length: columns }, () => h('td', null, h('span'))))));
  }

  async function loadUsers() {
    const tbody = $('user-rows');
    skeleton(tbody, 7);
    try {
      const data = await Session.callCore('admin.users', { operasi: 'list', search: userState.search,
        page: userState.page, pageSize: userState.pageSize });
      Object.assign(userState, { rows: data.rows, total: data.total });
      tbody.replaceChildren(...(data.rows.length ? data.rows.map(user => h('tr', null,
        h('td', { text: user.nama }), h('td', { text: user.username }),
        h('td', { text: ROLE_LABEL[user.role] || user.role }), h('td', { text: user.tim || '—' }),
        h('td', null, h('span', { class: 'pill ' + (user.aktif ? 'ok' : 'off'), text: user.aktif ? 'Aktif' : 'Nonaktif' })),
        h('td', { text: user.password_diatur ? 'Sudah diatur' : 'Perlu diatur' }),
        h('td', { class: 'row-actions' },
          h('button', { type: 'button', text: 'Ubah', onclick: () => openUserDialog(user) }),
          h('button', { type: 'button', text: 'Atur password', onclick: () => openPasswordDialog(user) }),
          h('button', { type: 'button', text: 'Cabut sesi', onclick: () => revoke(user) }))))
        : [h('tr', null, h('td', { colspan: '7', class: 'muted', text: 'Tidak ada user yang cocok.' }))]));
      const pages = Math.max(Math.ceil(data.total / userState.pageSize), 1);
      $('user-page').textContent = 'Halaman ' + userState.page + ' dari ' + pages + ' · ' + data.total + ' user';
      $('user-prev').disabled = userState.page <= 1;
      $('user-next').disabled = userState.page >= pages;
    } catch (error) {
      if (!handleAuthError(error)) tbody.replaceChildren(h('tr', null, h('td', { colspan: '7', class: 'error', text: error.message })));
    }
  }

  function openUserDialog(user) {
    userState.editing = user || null;
    $('user-dialog-title').textContent = user ? 'Ubah user' : 'Tambah user';
    $('f-nama').value = user ? user.nama : '';
    $('f-username').value = user ? user.username : '';
    $('f-email').value = user ? user.email : '';
    $('f-role').value = user ? user.role : 'pegawai';
    $('f-tim').value = user ? user.tim : '';
    $('f-employee').value = user ? user.employee_id : '';
    $('f-aktif').checked = user ? user.aktif : true;
    $('f-aktif-wrap').hidden = !user;
    $('user-form-status').textContent = '';
    $('user-dialog').showModal();
  }

  async function saveUser(event) {
    event.preventDefault();
    const data = { nama: $('f-nama').value, username: $('f-username').value, email: $('f-email').value,
      role: $('f-role').value, tim: $('f-tim').value, employee_id: $('f-employee').value };
    const editing = userState.editing;
    if (editing) data.aktif = $('f-aktif').checked;
    $('user-form-status').textContent = 'Menyimpan…';
    try {
      await Session.callCore('admin.users', editing
        ? { operasi: 'update', user_id: editing.user_id, diubah_pada: editing.diubah_pada, data }
        : { operasi: 'create', data });
      $('user-dialog').close();
      toast(editing ? 'Perubahan user disimpan.' : 'User ditambahkan. Atur password sementaranya.');
      loadUsers();
    } catch (error) {
      if (!handleAuthError(error)) $('user-form-status').textContent = error.message;
    }
  }

  async function revoke(user) {
    try {
      await Session.callCore('admin.users', { operasi: 'revokeSessions', user_id: user.user_id });
      toast('Semua sesi ' + user.nama + ' dicabut.');
    } catch (error) {
      if (!handleAuthError(error)) toast(error.message);
    }
  }

  // ---------- Password (F-11) ----------
  let passwordTarget = null;
  let passwordForced = false;
  function openPasswordDialog(user, forced) {
    passwordTarget = user || null;
    passwordForced = !!forced;
    $('password-dialog-title').textContent = user ? 'Atur password sementara · ' + user.nama
      : forced ? 'Buat password Anda sendiri' : 'Ganti password';
    $('password-forced-note').hidden = !forced;
    document.querySelector('#password-form [data-close]').hidden = !!forced;
    $('current-wrap').hidden = !!user;
    ['p-current', 'p-new', 'p-confirm'].forEach(id => { $(id).value = ''; });
    $('password-status').textContent = '';
    $('password-dialog').showModal();
  }

  async function savePassword(event) {
    event.preventDefault();
    const next = $('p-new').value;
    if (Array.from(next).length < 4) { $('password-status').textContent = 'Password minimal 4 karakter.'; return; }
    if (next !== $('p-confirm').value) { $('password-status').textContent = 'Konfirmasi password tidak sama.'; return; }
    if (!passwordTarget && next === $('p-current').value) {
      $('password-status').textContent = 'Password baru harus berbeda dari password lama.'; return;
    }
    $('password-status').textContent = 'Memproses…';
    try {
      const credential = await newCredential(next);
      if (passwordTarget) {
        await Session.callCore('admin.users', { operasi: 'setPassword', user_id: passwordTarget.user_id,
          salt: credential.salt, hash: credential.hash });
        toast('Password sementara diatur. Minta user menggantinya setelah masuk.');
        loadUsers();
      } else {
        const session = Session.current();
        const { salt } = await fetchSalt(session.profile.username);
        const data = await Session.callCore('changePassword', { currentProof: await proof($('p-current').value, salt),
          newSalt: credential.salt, newHash: credential.hash, remember: session.remember });
        saltCache.clear();
        localStorage.removeItem(SALT_KEY + session.profile.username);
        Session.save(data);
        Session.schedule();
        toast('Password diganti. Perangkat lain perlu masuk kembali.');
      }
      const wasForced = passwordForced;
      passwordForced = false;
      $('password-dialog').close();
      if (wasForced) goNextOrPortal();
    } catch (error) {
      if (!handleAuthError(error)) $('password-status').textContent = error.message;
    } finally {
      ['p-current', 'p-new', 'p-confirm'].forEach(id => { $(id).value = ''; });
    }
  }

  // ---------- Audit ----------
  const auditState = { page: 1, pageSize: 50 };
  async function loadAudit() {
    const tbody = $('audit-rows');
    skeleton(tbody, 6);
    try {
      const data = await Session.callCore('audit.list', auditState);
      tbody.replaceChildren(...(data.rows.length ? data.rows.map(row => h('tr', null,
        h('td', { text: row.waktu ? timeFormat.format(new Date(row.waktu)) : '' }), h('td', { text: row.user_id }),
        h('td', { text: row.modul_id }), h('td', { text: row.aksi }), h('td', { text: row.target_id }),
        h('td', { text: row.keterangan }))) : [h('tr', null, h('td', { colspan: '6', class: 'muted', text: 'Belum ada aktivitas.' }))]));
      const pages = Math.max(Math.ceil(data.total / auditState.pageSize), 1);
      $('audit-page').textContent = 'Halaman ' + auditState.page + ' dari ' + pages;
      $('audit-prev').disabled = auditState.page <= 1;
      $('audit-next').disabled = auditState.page >= pages;
    } catch (error) {
      if (!handleAuthError(error)) tbody.replaceChildren(h('tr', null, h('td', { colspan: '6', class: 'error', text: error.message })));
    }
  }

  // ---------- Event ----------
  let searchTimer = null;
  $('login-form').addEventListener('submit', signIn);
  $('identifier').addEventListener('change', () => { fetchSalt($('identifier').value).catch(() => {}); });
  $('user-form').addEventListener('submit', saveUser);
  $('password-form').addEventListener('submit', savePassword);
  $('password-dialog').addEventListener('cancel', event => { if (passwordForced) event.preventDefault(); });
  $('user-add').addEventListener('click', () => openUserDialog(null));
  $('open-password').addEventListener('click', () => openPasswordDialog(null));
  $('user-search').addEventListener('input', event => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { userState.search = event.target.value; userState.page = 1; loadUsers(); }, 300);
  });
  $('user-prev').addEventListener('click', () => { userState.page--; loadUsers(); });
  $('user-next').addEventListener('click', () => { userState.page++; loadUsers(); });
  $('audit-prev').addEventListener('click', () => { auditState.page--; loadAudit(); });
  $('audit-next').addEventListener('click', () => { auditState.page++; loadAudit(); });
  document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => switchView(tab.dataset.view)));
  document.querySelectorAll('[data-close]').forEach(button =>
    button.addEventListener('click', () => button.closest('dialog').close()));
  $('logout').addEventListener('click', async () => { await Session.logout(false).catch(() => {}); showLogin('Anda sudah keluar.'); });
  $('logout-all').addEventListener('click', async () => {
    await Session.logout(true).catch(() => {});
    showLogin('Anda sudah keluar dari semua perangkat.');
  });
  Session.onChange(session => { if (!session) showLogin('Sesi berakhir. Silakan masuk kembali.'); });

  // Hangatkan Apps Script sejak halaman dibuka (PRD §6.2 butir 1).
  Session.core('ping').catch(() => {});
  if (Session.current()) { Session.schedule(); openPortal(); } else { showLogin(); }
})();
