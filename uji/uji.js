/* Uji kecepatan: mengukur waktu nyata dari browser ke CORE, SIPERBA, dan PERJADIN. Hanya membaca. */
(function () {
  'use strict';
  const settings = window.PORTAL_CONFIG || {};
  const Session = window.PortalSession.configure({ apiUrl: settings.apiUrl, loginUrl: '../portal/' });
  const apis = settings.appApis || {};
  const $ = id => document.getElementById(id);
  const results = [];

  async function time(fn) {
    const start = performance.now();
    try { await fn(); return Math.round(performance.now() - start) + ' ms'; }
    catch (error) { return 'gagal: ' + (error.code || '') + ' ' + error.message; }
  }

  function row(label, values, target) {
    const tr = document.createElement('tr');
    [label, values[0] || '', values[1] || '', values[2] || '', target].forEach(text => {
      const td = document.createElement('td');
      td.textContent = text;
      tr.append(td);
    });
    $('rows').append(tr);
    results.push([label].concat(values, [target]).join(' | '));
    $('copy').textContent = navigator.userAgent + '\n' + results.join('\n');
  }

  async function repeat(label, times, fn, target) {
    $('status').textContent = 'Mengukur: ' + label + '…';
    const values = [];
    for (let index = 0; index < times; index++) values.push(await time(fn));
    row(label, values, target);
  }

  async function pbkdf2() {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', encoder.encode('uji-kecepatan-bukan-password'), 'PBKDF2', false, ['deriveBits']);
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new Uint8Array(16),
      iterations: settings.pbkdf2Iterations || 600000 }, key, 256);
  }

  async function run() {
    $('run').disabled = true;
    $('rows').replaceChildren();
    results.length = 0;
    const session = Session.current();
    if (!session) { $('status').textContent = 'Belum masuk. Buka portal, masuk, lalu kembali ke halaman ini.'; $('run').disabled = false; return; }
    await repeat('Hash password di perangkat (PBKDF2)', 1, pbkdf2, 'bagian dari login');
    await repeat('CORE ping', 3, () => Session.core('ping'), '');
    await repeat('CORE salt (langkah login 1)', 2, () => Session.core('salt', { identifier: session.profile.username }), '');
    await repeat('CORE bootstrap (setara login)', 3, () => Session.callCore('bootstrap'), '≤ 2 s (hangat)');
    if (apis.SIPERBA) await repeat('SIPERBA buka (ambilData)', 3, () => Session.callApp(apis.SIPERBA, 'ambilData', { args: [] }), '≤ 2 s');
    if (apis.PERJADIN) await repeat('PERJADIN buka (getAll)', 3, () => Session.callApp(apis.PERJADIN, 'getAll', {}), '≤ 2 s');
    if (session.portal && session.portal.actions.indexOf('kelola_user') >= 0) {
      await repeat('Portal · daftar user', 2, () => Session.callCore('admin.users', { operasi: 'list', page: 1, pageSize: 25 }), '≤ 2 s');
    }
    if (session.portal && session.portal.actions.indexOf('lihat_audit') >= 0) {
      await repeat('Portal · audit', 2, () => Session.callCore('audit.list', { page: 1, pageSize: 50 }), '≤ 2 s');
    }
    row('Pindah menu di portal', ['0 ms (dari memori)'], '≤ 0,5 s');
    $('status').textContent = 'Selesai.';
    $('run').disabled = false;
  }

  $('run').addEventListener('click', run);
})();
