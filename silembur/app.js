'use strict';
const app = document.querySelector('#app');
const ui = {token: null, identity: null, route: '', params: {}, filters: new Map(), sequence: 0, pendingWrites: new Map()};
const money = new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0});
const dates = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Makassar'});
const number = new Intl.NumberFormat('id-ID');
const statusNames = {DRAFT:'Draf', SUBMITTED:'Terkirim', ADMIN_REVIEW:'Dalam verifikasi', KPA_REVIEW:'Menunggu KPA',
  REVISION_REQUIRED:'Perlu revisi', APPROVED:'Disetujui', PARTIALLY_APPROVED:'Disetujui sebagian', REJECTED:'Ditolak',
  INCOMPLETE:'Belum lengkap', VERIFIED:'Terverifikasi', PENDING:'Menunggu keputusan', FINAL:'Final', ACTIVE:'Aktif',
  READY_FOR_BATCH:'Siap nominatif', INCLUDED_IN_BATCH:'Dalam nominatif', ISSUED:'Terbit', VOID:'Batal'};
const statusTones = {APPROVED:'success', PARTIALLY_APPROVED:'success', VERIFIED:'success', READY_FOR_BATCH:'success',
  KPA_REVIEW:'warning', ADMIN_REVIEW:'warning', REVISION_REQUIRED:'warning', PENDING:'warning', REJECTED:'danger'};
const titles = {dashboard:'Dashboard', request:'Pengajuan Lembur', history:'Riwayat Pengajuan', personal:'Lembur Saya',
  calendar:'Kalender Lembur', report:'Laporan Individu', reportArchive:'Laporan Terkirim', profile:'Profil', verification:'Verifikasi Admin',
  approval:'Persetujuan KPA', decisions:'Riwayat Keputusan', budget:'Monitoring Anggaran', payment:'Rekap Pembayaran',
  spkl:'SPKL', attendance:'Daftar Hadir', reportQueue:'Laporan Pegawai', master:'Master Data', accounts:'Akun', audit:'Audit', records:'Data Lembur'};
const personalRoutes = ['request','history','personal','calendar','report','reportArchive','profile'];
const roleRoutes = {PEGAWAI:['spkl'], ADMIN:['verification','records','spkl','attendance','reportQueue','budget','payment','master','accounts','audit'],
  KPA:['approval','decisions','spkl','budget','payment','audit']};
const navIcons = {dashboard:'grid', request:'plus', history:'clock', personal:'calendar', calendar:'calendar', report:'file',
  verification:'inbox', approval:'shield', decisions:'clock', budget:'wallet', payment:'layers', master:'users',
  accounts:'users', audit:'file', spkl:'file', attendance:'check', reportQueue:'file', reportArchive:'inbox', profile:'users', records:'layers'};
const paths = {grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  plus:'M12 5v14M5 12h14', clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2',
  calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4', file:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8',
  shield:'M12 22c5-2 8-6 8-10V6l-8-3-8 3v6c0 4 3 8 8 10Zm-3-10 2 2 4-4',
  inbox:'M4 4h16l2 10v6H2v-6zM2 14h6l2 2h4l2-2h6', wallet:'M3 7h17v13H3zM3 7l15-4v4m-3 6h5',
  layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5', users:'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-14a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 4v2',
  menu:'M4 6h16M4 12h16M4 18h16', x:'m6 6 12 12M6 18 18 6', check:'m5 12 4 4 10-10', arrow:'M4 12h16m-7-7 7 7-7 7',
  info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-8h.01', logout:'M10 4H4v16h6m3-4 4-4-4-4m-5 4h12'};

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] ?? paths.info}"/></svg>`;
}
function esc(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
function amount(value) { return Number.isSafeInteger(value) ? money.format(value) : '—'; }
function dateLabel(value) { const time = Date.parse(value); return Number.isFinite(time) ? dates.format(time) : '—'; }
function badge(value) { return `<span class="status ${statusTones[value] || 'neutral'}">${esc(statusNames[value] ?? value)}</span>`; }
function option(value, label, current) { return `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`; }
function routeButton(route, label, style = '', id) { return `<button type="button" class="button ${style}" data-route="${route}"${id ? ` data-id="${esc(id)}"` : ''}>${label}</button>`; }
function field(label, body) { return `<label class="field"><span>${label}</span>${body}</label>`; }
function input(name, value = '', attributes = '') { return `<input name="${name}" value="${esc(value)}" ${attributes}>`; }
function section(title, body, actions = '') { return `<section class="panel"><header class="panel-head"><h2>${title}</h2>${actions}</header><div class="panel-body">${body}</div></section>`; }
function heading(title, subtitle = '', actions = '') { return `<header class="page-head overview-head"><div><h1 tabindex="-1">${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${actions ? `<div class="header-actions">${actions}</div>` : ''}</header>`; }
function blank(title, description = '') { return `<div class="empty">${icon('inbox',29)}<h2>${title}</h2>${description ? `<p class="muted">${description}</p>` : ''}</div>`; }
function unavailable(message) { return `<aside class="callout warning" role="note">${icon('info')} ${message}</aside>`; }
function table(headers, rows, label, emptyText = 'Belum ada data') { return rows.length ? `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)}"><table>
  <thead><tr>${headers.map(value => `<th scope="col">${esc(value)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(cell => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : blank(esc(emptyText)); }
function formValues(form) { return Object.fromEntries(new FormData(form)); }
function filters(route, defaults) { if (!ui.filters.has(route)) ui.filters.set(route, {...defaults}); return ui.filters.get(route); }
function teamName(id) { return ui.identity?.teams?.find(row => row.id === id)?.name ?? id ?? '—'; }
function boardMonth() {
  const context = ui.identity;
  return context.today.startsWith(`${context.fiscalYear}-`) ? context.today.slice(0,7) : `${context.fiscalYear}-01`;
}
function showNotice(message) {
  const node = document.querySelector('#notice');
  node.textContent = message;
  node.hidden = false;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => { node.hidden = true; }, 4400);
}
function errorHtml(error) {
  const details = error.fieldErrors && typeof error.fieldErrors === 'object' ? Object.values(error.fieldErrors) : [];
  return `<div class="callout error-callout" role="alert"><strong>${esc(error.message || 'Permintaan gagal diproses.')}</strong>${details.length ?
    `<ul>${details.map(value => `<li>${esc(value)}</li>`).join('')}</ul>` : ''}${error.code === 'VERSION_CONFLICT' ? '<p>Muat ulang data sebelum menyimpan kembali.</p>' : ''}</div>`;
}
const transport = pagesTransport;
function rpcId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function rpcCall(action, payload = {}, version) {
  const request = {action, payload, requestId: rpcId()};
  if (ui.token) request.token = ui.token;
  let write;
  if (version !== undefined || action === 'attachment.upload') {
    write = JSON.stringify([action, version, payload]);
    if (!ui.pendingWrites.has(write)) ui.pendingWrites.set(write, rpcId());
    if (version !== undefined) request.expectedVersion = version;
    request.idempotencyKey = ui.pendingWrites.get(write);
  }
  try {
    const result = await transport(request);
    if (write) ui.pendingWrites.delete(write);
    return result;
  } catch (error) {
    if (write && !['TRANSPORT','INTERNAL_ERROR','BUSY_RETRY','DOCUMENT_PENDING','QUOTA_LIMIT'].includes(error.code)) ui.pendingWrites.delete(write);
    if (ui.identity && error.code === 'AUTH_REQUIRED') { clearSession(); loginScreen('Sesi berakhir. Silakan masuk kembali.'); }
    throw error;
  }
}
function clearSession() {
  ui.token = null; ui.identity = null; ui.filters.clear(); ui.pendingWrites.clear(); ui.sequence++;
  try { sessionStorage.removeItem('portal5308.lmb.session'); } catch (_) {}
  document.body.classList.remove('nav-open');
}
async function whileBusy(form, task) {
  if (form.getAttribute('aria-busy') === 'true') return;
  const controls = [...form.querySelectorAll('button, input, select, textarea')].filter(node => !node.disabled);
  const feedback = form.querySelector('[data-feedback]');
  if (feedback) feedback.innerHTML = '<p class="muted" role="status">Memproses…</p>';
  form.setAttribute('aria-busy','true'); controls.forEach(node => { node.disabled = true; });
  try { await task(); if (feedback) feedback.innerHTML = ''; }
  catch (error) { if (feedback) { feedback.innerHTML = errorHtml(error); feedback.focus(); } else showNotice(error.message); }
  finally { form.removeAttribute('aria-busy'); controls.forEach(node => { node.disabled = false; }); }
}
function confirmation(title, text, label, tone = 'primary') {
  const modal = document.querySelector('#confirm-dialog');
  modal.innerHTML = `<form method="dialog"><h2 id="confirm-title">${esc(title)}</h2><p>${esc(text)}</p>
    <div class="header-actions"><button class="button" value="cancel" autofocus>Batal</button><button class="button ${tone === 'danger' ? 'danger draft-delete-confirm' : 'primary'}" value="yes">${esc(label)}</button></div></form>`;
  modal.returnValue = '';
  return new Promise(resolve => {
    modal.addEventListener('close', () => resolve(modal.returnValue === 'yes'), {once:true});
    modal.showModal();
  });
}
function brand() { return `<span class="brand"><span class="brand-mark" aria-hidden="true"><img src="logo-bps.png" alt=""></span>
  <span><strong class="brand-name">SILEMBUR</strong><span class="brand-label">BPS Kabupaten Lembata</span></span></span>`; }

function navigateTop(url) {
  if (window.top && window.top !== window.self) {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_top';
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    return;
  }
  location.assign(url);
}
function loginScreen(message = '', loginUrl = ui.portalLoginUrl || '') {
  app.innerHTML = `<main class="login-shell" data-view="login"><section class="login-art" aria-label="SILEMBUR"><div class="login-brand">${brand()}</div>
    <div class="login-copy"><h1>Pengelolaan lembur<br>BPS Kabupaten Lembata</h1><p>Pengajuan, persetujuan, dan pertanggungjawaban lembur dalam satu sistem.</p></div>
    <div class="login-preview"><span class="tile">${icon('file')}</span><h2>Alur kerja lembur</h2><div class="login-steps"><span>${icon('file',15)} Pengajuan</span><span>${icon('check',15)} Verifikasi Admin</span><span>${icon('shield',15)} Keputusan KPA</span></div></div></section>
    <section class="login-main"><div></div><div class="login-form-panel"><div class="compact-brand">${brand()}</div><h2>Masuk melalui Portal 5308</h2>
    <p class="muted">Gunakan satu akun Portal 5308 untuk membuka SILEMBUR.</p>
    <div data-feedback tabindex="-1">${message ? errorHtml({message}) : ''}</div>
    ${loginUrl ? `<a class="button primary" href="${esc(loginUrl)}" target="_top" rel="noopener">Buka Portal 5308 ${icon('arrow')}</a>` : '<p class="callout warning">Tautan login portal belum dikonfigurasi.</p>'}</div>
    <footer class="login-footer">BPS Kabupaten Lembata</footer></section></main>`;
}
function roleTitle() { return ui.identity.role === 'PEGAWAI' ? 'Pegawai' : ui.identity.role === 'ADMIN' ? 'Admin' : 'KPA'; }
function navRows(routes, active) {
  return routes.map(id => `<button class="nav-link" type="button" data-route="${id}"${id === active ? ' aria-current="page"' : ''}>${icon(navIcons[id])}<span>${titles[id]}</span></button>`).join('');
}
function shell(route) {
  const role = ui.identity.role;
  const initials = (ui.identity.name ?? role).split(' ').slice(0,2).map(part => part[0]).join('');
  const appLabels = { SPB: 'SIPERBA', PDJ: 'PERJADIN' };
  const allowedApps = Array.isArray(ui.identity?.allowedApps)
    ? ui.identity.allowedApps.filter(code => code && code !== 'LMB' && appLabels[code])
    : [];
  const switcherRows = [
    ui.portalLoginUrl ? `<a class="nav-link" style="text-decoration:none" href="${esc(ui.portalLoginUrl)}" target="_top" rel="noopener">${icon('grid')}<span>Kembali ke Portal</span></a>` : '',
    ...allowedApps.map(code => `<button class="nav-link" type="button" data-switch-app="${esc(code)}">${icon('arrow')}<span>${esc(appLabels[code])}</span></button>`)
  ].filter(Boolean).join('');
  app.innerHTML = `<a class="skip" href="#page">Lewati ke konten</a><div class="shell"><aside class="sidebar" id="sidebar" aria-label="Navigasi utama">
    <button type="button" class="sidebar-brand" data-route="dashboard">${brand()}</button><span class="brand-accent"></span>
    <button type="button" class="button quiet icon-button close-nav" aria-label="Tutup navigasi">${icon('x')}</button>
    <nav><div class="nav-group"><span class="nav-label">Ruang kerja ${roleTitle()}</span>${navRows(['dashboard', ...roleRoutes[role]], route)}</div>
    <div class="nav-group"><span class="nav-label">Pribadi</span>${navRows(personalRoutes,route)}</div>
    ${switcherRows ? `<div class="nav-group"><span class="nav-label">Portal 5308</span>${switcherRows}</div>` : ''}</nav>
    <div class="sidebar-foot"><small>TA ${esc(ui.identity.fiscalYear)} · WITA</small><button type="button" class="nav-link" data-logout>${icon('logout')} Keluar</button></div></aside>
    <button class="drawer-scrim" type="button" tabindex="-1" aria-label="Tutup navigasi" hidden></button><div class="workspace"><header class="topbar">
    <button type="button" class="button quiet icon-button menu-trigger" aria-controls="sidebar" aria-expanded="false" aria-label="Buka navigasi">${icon('menu')}</button>
    <div class="breadcrumb"><span>SILEMBUR</span><span>${titles[route]}</span></div><div class="profile"><span class="avatar" aria-hidden="true">${esc(initials)}</span>
    <div><strong>${esc(ui.identity.name ?? roleTitle())}</strong><small>${roleTitle()}</small></div></div></header>
    <main class="screen" data-view="${route}" id="page" tabindex="-1"></main></div></div>`;
  app.querySelector('.sidebar').inert = mobile.matches;
  app.querySelector('.skip').addEventListener('click', event => { event.preventDefault(); app.querySelector('main').focus(); });
  app.querySelector('.menu-trigger').addEventListener('click', () => drawer(true));
  app.querySelector('.close-nav').addEventListener('click', () => drawer(false));
  app.querySelector('.drawer-scrim').addEventListener('click', () => drawer(false));
  for (const button of app.querySelectorAll('[data-switch-app]')) {
    button.addEventListener('click', async () => {
      const targetModule = button.dataset.switchApp;
      button.disabled = true;
      try {
        const result = await rpcCall('sso.switch', { module: targetModule });
        const target = new URL(result.redirectUrl);
        if (target.protocol !== 'https:' || target.hostname !== 'script.google.com' ||
            !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(target.pathname) ||
            !target.searchParams.has('sso_code') || !target.searchParams.has('state')) {
          throw new Error('Alamat aplikasi tujuan tidak valid.');
        }
        navigateTop(target.href);
      } catch (error) {
        showNotice(error.message || 'Gagal berpindah aplikasi.');
        button.disabled = false;
      }
    });
  }
  const logout = app.querySelector('[data-logout]');
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try {
      await rpcCall('auth.logout');
      clearSession();
      try { sessionStorage.removeItem('portal5308.lmb.session'); } catch (_) {}
      loginScreen('Anda telah keluar dari SILEMBUR.', ui.portalLoginUrl);
    }
    catch (error) { showNotice(error.message); }
    finally { logout.disabled = false; }
  });
}
const mobile = matchMedia('(max-width: 800px)');
function drawer(open) {
  const sidebar = app.querySelector('.sidebar');
  if (!sidebar) return;
  const trigger = app.querySelector('.menu-trigger');
  sidebar.classList.toggle('is-open', open);
  sidebar.inert = mobile.matches && !open;
  document.body.classList.toggle('nav-open', open);
  app.querySelector('.workspace').inert = open;
  app.querySelector('.drawer-scrim').hidden = !open;
  trigger.setAttribute('aria-expanded', String(open));
  (open ? app.querySelector('.close-nav') : trigger).focus({preventScroll:true});
}
mobile.addEventListener('change', () => { if (app.querySelector('.sidebar')) drawer(false); });
document.addEventListener('keydown', event => {
  if (!document.body.classList.contains('nav-open')) return;
  if (event.key === 'Escape') drawer(false);
  if (event.key !== 'Tab') return;
  const buttons = [...app.querySelectorAll('.sidebar button:not([disabled])')];
  if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1).focus(); }
  if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0].focus(); }
});
app.addEventListener('click', event => {
  const action = event.target.closest('[data-route]');
  if (action) go(action.dataset.route, action.dataset.id ? {id:action.dataset.id} : {});
});

async function go(route, params = {}, options = {}) {
  if (!ui.identity) return;
  if (!['dashboard', ...personalRoutes, ...roleRoutes[ui.identity.role]].includes(route)) route = 'dashboard';
  const epoch = ++ui.sequence;
  const rebuild = route !== ui.route || !app.querySelector('#page');
  ui.route = route; ui.params = params;
  if (rebuild) shell(route);
  else if (document.body.classList.contains('nav-open')) drawer(false);
  const root = app.querySelector('#page');
  root.setAttribute('aria-busy','true');
  root.innerHTML = `${heading(titles[route])}<section class="panel loading-block" role="status"><p>Memuat data…</p><span class="skeleton"></span><span class="skeleton" style="width:70%"></span></section>`;
  if (!options.keepScroll) scrollTo(0,0);
  try {
    const page = await pages[route](params);
    if (epoch !== ui.sequence) return;
    root.innerHTML = `${page.html}<footer class="screen-footer"><span>BPS Kabupaten Lembata</span><span>Waktu Indonesia Tengah</span></footer>`;
    page.bind?.(root);
    document.querySelector('#live').textContent = `${titles[route]} dimuat`;
  } catch (error) {
    if (epoch !== ui.sequence) return;
    root.innerHTML = `${heading(titles[route])}${errorHtml(error)}<p class="retry-row"><button type="button" class="button" data-retry>Coba lagi</button></p>`;
    root.querySelector('[data-retry]').addEventListener('click', () => go(route, params));
  } finally {
    if (epoch === ui.sequence) { root.removeAttribute('aria-busy'); if (!options.keepScroll) root.querySelector('h1')?.focus({preventScroll:true}); }
  }
}

function bindFilter(root, route, params = {}) {
  root.querySelector('[data-filter]')?.addEventListener('submit', event => {
    event.preventDefault();
    Object.assign(ui.filters.get(route), formValues(event.currentTarget), {page:1});
    go(route, params, {keepScroll:true});
  });
}
function filterForm(body, action = '') { return `<form class="controls ui-filter" data-filter>${body}<button class="button" type="submit">Terapkan</button>${action ? `<div class="portal-filter-action">${action}</div>` : ''}</form>`; }
function monthField(value, required = true) { return field('Bulan pelaksanaan', input('period', value, `type="month"${required ? ' required' : ''}`)); }
function metricUi(label, value, iconName, tone = '', note = '') {
  return `<article class="metric summary-metric"><div class="metric-label"><span>${label}</span><span class="tile ${tone}">${icon(iconName)}</span></div>
    <strong class="metric-amount">${value}</strong>${note ? `<small>${note}</small>` : ''}</article>`;
}
function queueTable(items, route, description = 'Belum ada pengajuan') {
  return table(['Pengajuan','Tim','Diperbarui','Status','Aksi'], items.map(row => [
    `<strong>${esc(row.judul)}</strong><small class="table-sub">Revisi ${esc(row.revision)}</small>`, esc(teamName(row.teamId)),
    dateLabel(row.updatedAt), badge(row.status), routeButton(route, 'Buka', 'small', row.submissionId)
  ]), 'Daftar pengajuan', description);
}
function annualMetrics(position) {
  return `${metricUi('Pagu tahunan',amount(position.paguGross),'wallet','','Satu pagu satker')}
    ${metricUi('Total disetujui',amount(position.committedGross),'check','green','Komitmen bruto')}
    ${metricUi('Sisa pagu',amount(position.remaining),'wallet','orange','Setelah persetujuan final')}`;
}
function budgetBar(position) {
  const progress = position.paguGross ? Math.min(100, Math.max(0, position.committedGross / position.paguGross * 100)) : 0;
  return `<div class="stack"><div class="split"><strong>Komitmen bruto</strong><span>${number.format(progress.toFixed(1))}% dari pagu</span></div>
    <div class="progress" role="progressbar" aria-label="Proporsi pagu terkomitmen" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.toFixed(1)}"><span style="width:${progress}%"></span></div>
    <div class="split muted"><span>Posisi ${dateLabel(position.asOf)}</span><span>TA ${esc(position.fiscalYear)} · Revisi ${esc(position.budgetRevision)}</span></div></div>`;
}
function trendChart(entries) {
  if (!entries.length) return blank('Belum ada komitmen pada periode ini');
  const peak = Math.max(1, ...entries.map(row => row.gross));
  return `<div class="trend-rows">${entries.map(row => `<div><time datetime="${esc(row.date)}">${dateLabel(row.date)}</time>
    <div class="progress" aria-hidden="true"><span style="width:${row.gross / peak * 100}%"></span></div><strong>${amount(row.gross)}</strong></div>`).join('')}</div>`;
}
async function dashboardPage() {
  const role = ui.identity.role;
  const isPersonal = role === 'PEGAWAI';
  const f = filters('dashboard', {period:boardMonth()});
  const [data, position] = await Promise.all([rpcCall('dashboard.get',{period:f.period}),
    isPersonal ? null : rpcCall('budget.summary',{fiscalYear:ui.identity.fiscalYear}).catch(error => ({error}))]);
  const action = isPersonal ? routeButton('request', `${icon('plus')} Pengajuan baru`, 'primary') :
    routeButton(role === 'ADMIN' ? 'verification' : 'approval', role === 'ADMIN' ? 'Buka verifikasi' : 'Buka persetujuan', 'primary');
  const hero = heading(`Dashboard ${roleTitle()}`, isPersonal ? 'Jadwal, pengajuan, dan laporan hasil kerja Anda.' :
    'Pantau antrean pengajuan dan komitmen lembur satker.', isPersonal ? '' : action);
  const queueRoute = isPersonal ? 'history' : role === 'ADMIN' ? 'verification' : 'approval';
  const filter = filterForm(monthField(f.period), isPersonal ? action : '');
  if (isPersonal) {
    const schedule = table(['Tanggal','Jam WITA','Status'], data.schedule.map(row => [dateLabel(row.date), `${esc(row.start)}–${esc(row.end)}`, badge(row.status)]), 'Jadwal saya');
    return {html:`${hero}<div class="stack">${filter}<div class="metric-grid overview-metrics">
      ${metricUi('Pengajuan dalam proses',number.format(data.pending),'clock','orange')}
      ${metricUi('Jam disetujui',`${number.format(data.approvedMinutes / 60)} jam`,'calendar','green')}
      ${metricUi('Estimasi netto pribadi',amount(data.net),'wallet')}
      ${metricUi('Hasil kerja belum diisi',number.format(data.reportsDue),'file','orange')}</div>
      <div class="overview-grid">${section('Jadwal saya', schedule, routeButton('calendar','Kalender','small'))}
        ${section('Laporan individu', `<p class="muted">Lengkapi hasil pekerjaan berdasarkan jadwal yang disetujui.</p><p class="retry-row">${routeButton('report','Buka laporan','small')}</p>`)}</div>
      ${section('Pengajuan saya', queueTable(data.queue, queueRoute), routeButton('history','Semua pengajuan','small'))}</div>`, bind:root => bindFilter(root,'dashboard')};
  }
  const budget = position?.error ? errorHtml(position.error) : budgetBar(position);
  const figures = position?.error ? '' : annualMetrics(position);
  return {html:`${hero}<div class="stack">${filter}<div class="metric-grid overview-metrics">${figures}
    ${metricUi(role === 'ADMIN' ? 'Dalam antrean' : 'Menunggu KPA',number.format(data.pending),'clock','orange')}</div>
    <div class="overview-grid">${section('Komitmen menurut tanggal pelaksanaan', trendChart(data.trend))}${section('Posisi pagu satker',budget,routeButton('budget','Detail','small'))}</div>
    ${section('Antrean pengajuan',queueTable(data.queue,queueRoute),action)}</div>`, bind:root => bindFilter(root,'dashboard')};
}

async function listPage(route, params) {
  if (params.id) return requestDetailPage(route, params.id);
  const defaults = {status:({approval:'KPA_REVIEW', verification:'SUBMITTED', decisions:'APPROVED'})[route] ?? '', query:'', period:'', page:1};
  const f = filters(route, defaults);
  const data = await rpcCall('submission.list', {page:Number(f.page), pageSize:20, query:f.query,
    ...(f.status ? {status:f.status} : {}), ...(route === 'history' ? {mine:true, ...(f.period ? {period:f.period} : {})} : {}), ...(route === 'personal' ? {participant:true} : {})});
  const statuses = route === 'approval' ? ['KPA_REVIEW'] : route === 'verification' ? ['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED'] :
    route === 'decisions' ? ['APPROVED','PARTIALLY_APPROVED','REJECTED'] : ['DRAFT','SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED','APPROVED','PARTIALLY_APPROVED','REJECTED'];
  const action = route === 'history' ? routeButton('request',`${icon('plus')} Pengajuan baru`,'primary') : '';
  const filter = filterForm((route === 'history' ? monthField(f.period,false) : '') +
    field('Cari pengajuan', input('query',f.query,'type="search" maxlength="150" placeholder="Judul atau ID"')) +
    field('Status', `<select name="status">${['history','personal','records'].includes(route) ? option('','Semua status',f.status) : ''}${statuses.map(value => option(value,statusNames[value],f.status)).join('')}</select>`),action);
  const shown = route === 'decisions' ? data.items.filter(row => statuses.includes(row.status)) : data.items;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return {html:`${heading(titles[route],'Cari dan buka pengajuan yang dapat Anda akses.')}<div class="stack">${filter}
    ${section(titles[route],`${queueTable(shown,route)}<div class="split pagination"><span>Halaman ${data.page} dari ${pages} · ${data.total} data</span><div class="controls">
    ${data.page > 1 ? '<button type="button" class="button small" data-page="-1">Sebelumnya</button>' : ''}
    ${data.page < pages ? '<button type="button" class="button small" data-page="1">Berikutnya</button>' : ''}</div></div>`)}</div>`, bind(root) {
      bindFilter(root,route);
      root.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => { f.page += Number(button.dataset.page); go(route); }));
    }};
}

function monthRange(period) {
  const [year, month] = period.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {dateFrom:`${period}-01`, dateTo:`${period}-${last}`};
}
async function calendarPage() {
  const f = filters('calendar',{period:boardMonth(), teamId:''});
  const data = await rpcCall('calendar.list',{...monthRange(f.period), ...(f.teamId ? {teamId:f.teamId} : {})});
  const firstDay = (new Date(`${data.days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const weeks = ['Sen','Sel','Rab','Kam','Jum','Sab','Min'];
  const calendar = `<div class="month-grid">${weeks.map(label => `<strong>${label}</strong>`).join('')}${'<div aria-hidden="true"></div>'.repeat(firstDay)}
    ${data.days.map(day => { const count = data.entries.filter(item => item.date === day.date).length;
      return `<div class="month-day ${day.dayType === 'HOLIDAY' ? 'holiday' : ''}"><time datetime="${esc(day.date)}">${esc(day.date.slice(8))}</time>
      ${day.dayType === 'HOLIDAY' ? '<small>Libur</small>' : ''}${count ? `<strong aria-label="${count} jadwal">${count}</strong>` : ''}</div>`; }).join('')}</div>`;
  const rows = data.entries.map(row => [dateLabel(row.date), `${esc(row.start)}–${esc(row.end)}`, esc(teamName(row.teamId)), badge(row.status), routeButton('personal','Buka','small',row.submissionId)]);
  return {html:`${heading('Kalender Lembur','Jadwal menunggu keputusan dan disetujui · WITA.')}<div class="stack">${filterForm(monthField(f.period) +
    field('Tim',`<select name="teamId">${option('','Semua tim',f.teamId)}${ui.identity.teams.map(team => option(team.id,team.name,f.teamId)).join('')}</select>`))}
    ${section('Kalender bulanan',calendar)}${section('Jadwal pada periode ini',table(['Tanggal','Jam WITA','Tim','Status','Aksi'],rows,'Jadwal lembur'))}</div>`, bind:root => bindFilter(root,'calendar')};
}

async function budgetPage() {
  const f = filters('budget',{asOf:ui.identity.today});
  const data = await rpcCall('budget.summary',{fiscalYear:ui.identity.fiscalYear, asOf:f.asOf}).catch(error => ({error}));
  const content = data.error ? errorHtml(data.error) : `<div class="metric-grid overview-metrics">${annualMetrics(data)}</div>${section('Posisi tahunan satker', budgetBar(data))}`;
  return {html:`${heading('Monitoring Anggaran','Posisi satu pagu bruto tahunan untuk seluruh satker.')}<div class="stack">
    ${filterForm(field('Posisi per tanggal WITA', input('asOf',f.asOf,`type="date" max="${esc(ui.identity.today)}" required`)))}${content}
    <p class="muted">Pengajuan pending tidak mengurangi pagu. Status pembayaran aktual belum dilacak.</p></div>`, bind:root => bindFilter(root,'budget')};
}

const masterLabels = {employees:'Pegawai', teams:'Tim', rates:'Tarif', taxes:'Pajak', holidays:'Hari Libur', hours:'Jam Kerja', rules:'Aturan', budget:'Pagu', accounts:'Akun'};
const columnLabels = {nama:'Nama pegawai', jenis_pegawai:'Jenis ASN', golongan:'Golongan', kategori_tarif:'Kategori tarif', status_aktif:'Aktif',
  nama_tim:'Tim', hourly_rate:'Tarif per jam', meal_rate:'Tarif makan', berlaku_mulai:'Mulai berlaku', berlaku_sampai:'Akhir berlaku',
  tax_category:'Kategori pajak', calculation_method:'Metode', klasifikasi_hari:'Jenis hari', nama_libur:'Nama libur', day_of_week:'Hari ke-',
  day_type:'Jenis hari', work_start:'Mulai kerja', work_end:'Akhir kerja', allowed_overtime_start:'Mulai lembur', allowed_overtime_end:'Akhir lembur',
  rule_key:'Kode aturan', rule_value:'Nilai', data_type:'Tipe', pagu_bruto:'Pagu bruto', tahun_anggaran:'Tahun anggaran', revision_no:'Revisi',
  last_login_at:'Login terakhir', version:'Versi', referensi:'Referensi', tanggal:'Tanggal', role:'Peran', username:'Nama pengguna', status:'Status'};
async function masterPage(route) {
  const f = filters(route,{category:route === 'accounts' ? 'accounts' : 'employees', query:''});
  const data = await rpcCall('master.list',{category:f.category, query:f.query});
  const rows = data.rows.map(row => row.map((value,index) => {
    const column = data.columns[index];
    if (column === 'status') return badge(value);
    if (column === 'status_aktif') return value ? badge('ACTIVE') : 'Nonaktif';
    if (['hourly_rate','meal_rate','pagu_bruto'].includes(column)) return amount(value);
    return esc(value ?? '—');
  }));
  return {html:`${heading(titles[route],route === 'accounts' ? 'Direktori akun dan peran yang tercatat.' : 'Referensi pegawai dan pengaturan yang tersimpan.')}
    <div class="stack">${filterForm((route === 'master' ? field('Kategori',`<select name="category">${Object.entries(masterLabels).filter(([key]) => key !== 'accounts').map(([key,label]) => option(key,label,f.category)).join('')}</select>`) : '') +
      field('Cari data',input('query',f.query,'type="search" maxlength="150"')))}
      ${section(masterLabels[f.category],table(data.columns.map(key => columnLabels[key]),rows,masterLabels[f.category]))}
      ${unavailable(route === 'accounts' ? 'Provisioning akun dan perubahan peran mengikuti prosedur organisasi.' : 'Perubahan dan aktivasi master mengikuti prosedur organisasi. Layar ini menampilkan data tersimpan.')}</div>`, bind:root => bindFilter(root,route)};
}

async function recordsPage(route) {
  const f = filters(route,{period:boardMonth(), query:'', date:ui.identity.today, teamId:'', employeeQuery:'', employeeType:'', activity:'', verification:'', recapYear:''});
  let filter = '';
  let headers, rows, note, extra = '';
  if (['spkl','attendance'].includes(route)) {
    const docs = await rpcCall('document.list',{type:route === 'spkl' ? 'SPKL' : 'DAFTAR_HADIR'});
    if (route === 'spkl') {
      headers = ['Pengajuan','Nomor surat','Keputusan KPA','Status','Aksi'];
      rows = docs.map(row => [esc(row.title),esc(row.number ?? '—'),dateLabel(row.date),badge(row.status),
        `${exportButton({type:'SPKL',approvalId:row.approvalId})}${row.documentId && ui.identity.documentsEnabled ? `
          <details><summary>Arsip PDF (${number.format(row.artifacts.length)})</summary><ul>${row.artifacts.map(item => `<li><button type="button" class="button small" data-download="${esc(item.documentId)}">Unduh PDF · ${dateLabel(item.generatedAt)} · ${item.templateVersion ? `Template ${number.format(item.templateVersion)}` : 'Template bawaan'}</button></li>`).join('')}</ul></details>` : ''}`]);
    } else {
      filter = attendanceForm(f.date);
      headers = ['Tanggal','Status','Aksi'];
      rows = docs.map(row => [dateLabel(row.date),badge(row.status),row.documentId && ui.identity.documentsEnabled ?
        `<button class="button small" data-download="${esc(row.documentId)}">Unduh PDF</button>` : exportButton({type:'DAFTAR_HADIR',date:row.date})]);
    }
    note = route === 'spkl' ? 'SPKL bersumber dari jadwal disetujui. Penerbitan resmi dan tanda tangan mengikuti prosedur satker.' :
      'Kolom kehadiran aktual dan tanda tangan disediakan kosong untuk pengisian setelah pelaksanaan.';
  } else if (route === 'payment') {
    filter = filterForm(monthField(f.period) +
      field('Tahun khusus rekap (opsional)',input('recapYear',f.recapYear,'type="number" min="1000" max="9999" step="1"')) +
      field('Tim kegiatan',`<select name="teamId">${option('','Semua tim',f.teamId)}${ui.identity.teams.map(team => option(team.id,team.name,f.teamId)).join('')}</select>`) +
      field('Nama atau NIP untuk rekap',input('employeeQuery',f.employeeQuery,'type="search" maxlength="150"')) +
      field('Jenis ASN',`<select name="employeeType">${option('','Semua jenis ASN',f.employeeType)}${['PNS','PPPK'].map(type => option(type,type,f.employeeType)).join('')}</select>`) +
      field('Pekerjaan',input('activity',f.activity,'type="search" maxlength="150"')) +
      field('Status verifikasi',`<select name="verification">${option('','Semua status',f.verification)}${option('VERIFIED','Terverifikasi',f.verification)}${option('NOT_VERIFIED','Belum terverifikasi',f.verification)}</select>`));
    const batches = await rpcCall('payment.list',{period:f.period});
    headers = ['Nominatif','Status','Tanggal finalisasi','Detail','Bruto','PPh 21','Netto','Aksi'];
    rows = batches.map(row => [esc(row.number ?? row.batchId),badge(row.status),dateLabel(row.finalizedAt),number.format(row.count),amount(row.gross),amount(row.tax),amount(row.net),
      row.status === 'FINAL' ? exportButton({type:'NOMINATIF',batchId:row.batchId},'Pratinjau nominatif') : '—']);
    const query = f.recapYear ? {fiscalYear:Number(f.recapYear)} : {period:f.period};
    for (const key of ['teamId','employeeQuery','employeeType','activity','verification']) {
      if (f[key]?.trim()) query[key] = f[key].trim();
    }
    extra = section('Rekap lembur',`<div class="controls">${exportButton({type:'REKAP_SATKER',...query},'Rekap pegawai','')}
      ${exportButton({type:'REKAP_TIM',...query},'Rekap tim','')}${ui.identity.role === 'ADMIN' && ui.identity.evidenceConfigured ?
        '<button type="button" class="button primary" data-batch-preview>Siapkan nominatif</button>' : ''}</div>`);
    note = 'Bulan pelaksanaan menyaring daftar nominatif. Tahun opsional dan filter lainnya berlaku pada rekap. Pembayaran aktual tidak dilacak.';
  } else if (route === 'reportQueue') {
    filter = filterForm(monthField(f.period));
    const reports = await rpcCall('report.queue',{period:f.period});
    headers = ['Pegawai','Kegiatan','Tanggal','Hasil pekerjaan','Status','Bukti'];
    rows = reports.map(row => [esc(row.name ?? '—'),esc(row.title ?? '—'),dateLabel(row.date),esc(row.outcome ?? 'Belum diisi'),badge(row.status),fileLinks(row.attachments) || '—']);
    const submitted = reports.filter(row => row.status === 'SUBMITTED');
    const groups = new Map(submitted.map(row => [row.reportId,row]));
    if (ui.identity.attachmentsEnabled) extra += submitted.map(row => section(`Bukti hadir · ${esc(row.name)}`,uploadInput(row.approvalDetailId,'ATTENDANCE_DETAIL'))).join('');
    if (ui.identity.evidenceConfigured) extra += Array.from(groups.values(),row => section(`Verifikasi · ${esc(row.name)}`,`<form class="stack" data-report-review="${esc(row.reportId)}" data-version="${row.version}">
      <label class="field batch-confirm"><input name="attendanceConfirmed" type="checkbox"> Saya telah memeriksa bukti dan mengonfirmasi kehadiran.</label>
      ${field('Alasan jika dikembalikan',input('reason','','maxlength="4000"'))}<div data-feedback tabindex="-1"></div><div class="controls"><button class="button primary" type="submit" value="VERIFY">Verifikasi laporan</button><button class="button" type="submit" value="RETURN">Kembalikan untuk revisi</button></div></form>`)).join('');
    note = ui.identity.evidenceConfigured ? 'Periksa hasil pekerjaan dan bukti sebelum mengonfirmasi kehadiran.' :
      'Verifikasi akhir memerlukan ketentuan bukti yang disetujui.';
  } else {
    filter = filterForm(field('Aksi atau jenis objek',input('query',f.query,'type="search" maxlength="150"')));
    const events = await rpcCall('audit.list',{query:f.query});
    headers = ['Waktu WITA','Aksi','Objek','Referensi','Korelasi'];
    rows = events.map(row => [esc(new Date(row.at).toLocaleString('id-ID',{timeZone:'Asia/Makassar'})),esc(row.action),esc(row.entityType),esc(row.entityId),esc(row.correlationId)]);
  }
  return {html:`${heading(titles[route])}<div class="stack">${filter}${section('Data tersimpan',table(headers,rows,titles[route]))}${extra}${note ? unavailable(note) : ''}</div>`,bind(root) {
    bindFilter(root,route);
    bindUploads(root,route);
    root.querySelector('[data-attendance]')?.addEventListener('submit',event => {
      event.preventDefault(); f.date = formValues(event.currentTarget).date; openDocPreview({type:'DAFTAR_HADIR',date:f.date});
    });
    root.querySelector('[data-batch-preview]')?.addEventListener('click',() => openBatchPreview(f.period));
    root.querySelectorAll('[data-report-review]').forEach(form => form.addEventListener('submit',event => {
      event.preventDefault();
      const data = formValues(form);
      const decision = event.submitter.value;
      whileBusy(form,async () => {
        await rpcCall('report.review',{reportId:form.dataset.reportReview,decision,reason:data.reason,
          attendanceConfirmed:data.attendanceConfirmed === 'on'},Number(form.dataset.version));
        showNotice(decision === 'VERIFY' ? 'Laporan terverifikasi.' : 'Laporan dikembalikan.');
        await go(route);
      });
    }));
  }};
}

async function profilePage() {
  let media;
  try { media = await rpcCall('profile.media',{kind:'photo'}); } catch (_) { media = {enabled:false}; }
  const image = (value,label) => /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value || '') ?
    `<img src="${esc(value)}" height="80" alt="${esc(label)}" style="max-width:100%;object-fit:contain">` : '<span>Belum tersedia.</span>';
  return {html: `${heading('Profil','Informasi akun dari sesi Anda.')}${section('Akun aktif', `<dl class="profile-data"><div><dt>Nama</dt><dd>${esc(ui.identity.name ?? '—')}</dd></div><div><dt>Peran</dt><dd>${esc(roleTitle())}</dd></div><div><dt>Tahun anggaran</dt><dd>${esc(ui.identity.fiscalYear)}</dd></div></dl>`)}
    ${section('Media profil Portal',media.enabled ? `<div class="stack">${image(media.photo,'Foto profil')}<button type="button" class="button" data-show-signature>Lihat tanda tangan saya</button><div data-signature></div></div>` : '<p class="muted">Media profil Portal belum tersedia.</p>')}`,
    bind(root) {
      root.querySelector('[data-show-signature]')?.addEventListener('click',async () => {
        const target=root.querySelector('[data-signature]');
        try { target.innerHTML=image((await rpcCall('profile.media',{kind:'signature'})).signature,'Tanda tangan saya'); }
        catch (error) { target.innerHTML=errorHtml(error); }
      });
    }};
}

const pages = {dashboard:dashboardPage, request:params => draftPage(params.id), calendar:calendarPage, budget:budgetPage,
  report:() => reportPage(), reportArchive:() => reportArchivePage(), profile:profilePage, master:() => masterPage('master'), accounts:() => masterPage('accounts')};
for (const route of ['history','personal','records','verification','approval','decisions']) pages[route] = params => listPage(route,params);
for (const route of ['spkl','attendance','payment','reportQueue','audit']) pages[route] = () => recordsPage(route);

function exportButton(query,label='Pratinjau',style='small') {
  return `<button type="button" class="button ${style}" data-export="${esc(JSON.stringify(query))}">${label}</button>`;
}
function privateDownloadLink(target,data) {
  const bytes = Uint8Array.from(atob(data.base64),char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes],{type:data.mimeType}));
  const link = document.createElement('a');
  link.className = 'button primary'; link.href = url; link.download = data.name; link.textContent = 'Unduh berkas';
  target.replaceChildren(link);
  target.closest('dialog')?.addEventListener('close',() => URL.revokeObjectURL(url),{once:true});
}
function documentDialog(title) {
  const modal = document.querySelector('#confirm-dialog');
  modal.classList.add('wide-dialog');
  modal.innerHTML = `<div class="split"><h2 id="confirm-title">${esc(title)}</h2><form method="dialog"><button class="button" type="submit">Tutup</button></form></div><div data-document-body class="stack"><p role="status">Memuat data…</p></div>`;
  modal.addEventListener('close',() => modal.classList.remove('wide-dialog'),{once:true});
  modal.showModal();
  return modal.querySelector('[data-document-body]');
}
async function openDocPreview(query) {
  const body = documentDialog('Pratinjau dokumen');
  try {
    const data = await rpcCall('document.preview',query);
    if (!body.isConnected) return;
    const allowed = !((query.type === 'SPKL' && ui.identity.role === 'KPA') || (query.type === 'DAFTAR_HADIR' && ui.identity.role !== 'ADMIN'));
    const enabled = allowed && ui.identity.documentsEnabled && data.rows.length > 0;
    const formats = ['SPKL','DAFTAR_HADIR'].includes(query.type) ? ['PDF'] : ['PDF','XLSX'];
    body.innerHTML = `<div class="split"><strong>${esc(data.title)}</strong>${badge('DRAFT')}</div><p>${esc(data.detail)}</p><p class="muted">${esc(data.note)}</p>
      ${table(data.headers,data.rows.map(row => row.map(value => esc(typeof value === 'number' ? number.format(value) : value))),data.title,'Tidak ada data untuk filter ini.')}
      ${data.totals && data.rows.length ? `<p>Bruto ${amount(data.totals.money[2])} · PPh 21 ${amount(data.totals.money[3])} · Netto ${amount(data.totals.money[4])}</p>` : ''}
      ${enabled ? `<form class="stack"><div class="controls">${formats.map(format => `<button type="submit" class="button" value="${format}">Siapkan ${format === 'XLSX' ? 'Excel' : 'PDF'}</button>`).join('')}</div><div data-feedback tabindex="-1"></div><div data-file></div></form>` :
        !data.rows.length ? '' : (!allowed ? '<p class="muted">Pembuatan dokumen ini dilakukan Admin. File yang sudah tersedia dapat diunduh dari daftar dokumen.</p>' : unavailable('Penyimpanan Drive privat perlu dikonfigurasi untuk mengunduh dokumen.'))}`;
    const form = body.querySelector('form');
    form?.addEventListener('submit',event => {
      event.preventDefault();
      const format = event.submitter?.value ?? formats[0];
      whileBusy(form, async () => {
        const artifact = await rpcCall('document.generate',{query,format,datasetId:data.datasetId});
        const file = await rpcCall('document.download',{documentId:artifact.documentId});
        privateDownloadLink(form.querySelector('[data-file]'),file);
      });
    });
  } catch (error) { body.innerHTML = errorHtml(error); }
}
async function openFile(action,payload) {
  const body = documentDialog('Unduhan privat');
  try { privateDownloadLink(body,await rpcCall(action,payload)); }
  catch (error) { body.innerHTML = errorHtml(error); }
}
function uploadInput(id,kind) {
  return `<form class="stack attachment-form" data-upload="${esc(id)}" data-kind="${kind}">${field('Bukti PDF, JPG, atau PNG',
    '<input type="file" name="file" accept="application/pdf,image/jpeg,image/png" required>')}<div data-feedback tabindex="-1"></div>
    <div><button type="submit" class="button small">Unggah bukti</button></div></form>`;
}
function fileLinks(items) {
  return items.map(row => `<button type="button" class="button small" data-attachment="${esc(row.attachmentId)}">${esc(row.name)}</button>`).join(' ');
}
async function fileBase64(file) {
  if (!file || file.size <= 0 || file.size > 1024*1024) throw new Error('Pilih bukti yang berukuran paling banyak 1 MiB.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = '';
  for (let offset=0; offset<bytes.length; offset+=8192) text += String.fromCharCode(...bytes.subarray(offset,offset+8192));
  return btoa(text);
}
function bindUploads(root,route) {
  root.querySelectorAll('[data-upload]').forEach(form => form.addEventListener('submit',event => {
    event.preventDefault();
    const file = form.elements.file.files[0];
    whileBusy(form,async () => {
      await rpcCall('attachment.upload',{referenceType:form.dataset.kind,referenceId:form.dataset.upload,
        fileName:file?.name,mimeType:file?.type,base64:await fileBase64(file)});
      showNotice('Bukti tersimpan di Drive privat.');
      await go(route,{}, {keepScroll:true});
    });
  }));
}

function attendanceForm(date) {
  return `<form data-attendance class="controls ui-filter">${field('Tanggal pelaksanaan WITA',input('date',date,'type="date" required'))}<button type="submit" class="button">Pratinjau daftar hadir</button></form>`;
}

async function openBatchPreview(period) {
  const body = documentDialog('Pratinjau nominatif');
  try {
    const available = await rpcCall('payment.preview',{period});
    if (!available.items.length) { body.innerHTML=blank('Belum ada rincian terverifikasi yang dapat dimasukkan.'); return; }
    const rows = available.items.map(row => [`<input type="checkbox" class="batch-select" name="ids" value="${esc(row.approvalDetailId)}" checked aria-label="${esc(`Pilih ${row.name} ${row.date}`)}">`,
      esc(row.name),dateLabel(row.date),amount(row.gross),amount(row.tax),amount(row.net)]);
    body.innerHTML = `<form class="stack"><p class="muted">Pilih rincian lembur yang telah selesai dan terverifikasi. Batch final tidak mencatat pembayaran aktual.</p>
      ${table(['Pilih','Pegawai','Tanggal','Bruto','PPh 21','Netto'],rows,'Kandidat nominatif')}
      <div data-feedback tabindex="-1"></div><div data-batch-result></div><div><button class="button primary" type="submit">Hitung pilihan</button></div></form>`;
    const form = body.querySelector('form');
    form.addEventListener('change',() => form.querySelector('[data-batch-result]').replaceChildren());
    form.addEventListener('submit',event => {
      event.preventDefault();
      const detailIds = new FormData(form).getAll('ids');
      whileBusy(form,async () => {
        if (!detailIds.length) throw new Error('Pilih sedikitnya satu rincian.');
        const selection = await rpcCall('payment.preview',{period,detailIds});
        const summary = form.querySelector('[data-batch-result]');
        summary.innerHTML = `<div class="callout">${selection.items.length} rincian · Bruto ${amount(selection.totals.money[2])} · PPh 21 ${amount(selection.totals.money[3])} · Netto ${amount(selection.totals.money[4])}</div>
          ${ui.identity.paymentBatchEnabled ? '<label class="field batch-confirm"><input type="checkbox" data-lock-confirm> Saya mengonfirmasi pilihan akan dikunci sebagai nominatif final.</label><button class="button primary" type="button" data-lock>Kunci nominatif</button>' : unavailable('Aktivasi penguncian batch menunggu pengaturan resmi.')}`;
        summary.querySelector('[data-lock]')?.addEventListener('click',() => whileBusy(form,async () => {
          if (!summary.querySelector('[data-lock-confirm]').checked) throw new Error('Konfirmasi penguncian nominatif diperlukan.');
          const batch = await rpcCall('payment.finalizeBatch',{period,detailIds,datasetId:selection.datasetId},0);
          document.querySelector('#confirm-dialog').close();
          showNotice(`Nominatif ${batch.batchId} dikunci.`);
          await go('payment');
        }));
      });
    });
  } catch (error) { body.innerHTML = errorHtml(error); }
}

app.addEventListener('click',event => {
  const action = event.target.closest('[data-export],[data-download],[data-attachment]');
  if (!action) return;
  if (action.dataset.export) openDocPreview(JSON.parse(action.dataset.export));
  else if (action.dataset.download) openFile('document.download',{documentId:action.dataset.download});
  else openFile('attachment.download',{attachmentId:action.dataset.attachment});
});

function employeeSelect(employees, value = '', name = 'employeeId') {
  return `<select name="${name}" required>${option('', 'Pilih pegawai', value)}${employees.map(row => option(row.employeeId,row.name,value)).join('')}</select>`;
}
function durationNumber(start, end) {
  if (!start || !end) return 0;
  const minutes = text => text.split(':').reduce((value, part) => value * 60 + Number(part));
  return Math.max(0, minutes(end) - minutes(start));
}
function minutesText(minutes) { return `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} mnt` : ''}`; }
function draftRequired(label, control) {
  return field(label + '<span class="draft-required" aria-hidden="true">*</span>',control);
}
function draftRow(employees, line = {}) {
  return `<fieldset class="draft-row"><legend>Jadwal peserta</legend><div class="ui-schedule-grid">
    ${draftRequired('Peserta', employeeSelect(employees,line.employeeId))}${draftRequired('Tanggal WITA',input('date',line.date,'type="date" required'))}
    ${draftRequired('Mulai',input('start',line.start,'type="time" required'))}${draftRequired('Selesai',input('end',line.end,'type="time" required'))}</div>
    <div class="field-grid">${draftRequired('Uraian pekerjaan',input('uraian',line.uraian,'required maxlength="4000"'))}
    ${draftRequired('Target',input('target',line.target,'required maxlength="4000"'))}</div><div class="split draft-row-actions"><span data-duration class="muted"></span>
    <div class="controls"><button type="button" class="button quiet small" data-copy>Salin jadwal</button><button type="button" class="button danger small" data-remove>Hapus</button></div></div></fieldset>`;
}
function rowData(row) { return Object.fromEntries([...row.querySelectorAll('input,select')].map(node => [node.name,node.value])); }
function syncDraft(form) {
  form.querySelectorAll('input[type="text"][required], input:not([type])[required], textarea[required]').forEach(node => {
    node.setCustomValidity(node.value && !node.value.trim() ? 'Isi kolom ini dengan teks.' : '');
  });
  const rows = [...form.querySelectorAll('.draft-row')];
  const data = rows.map(row => {
    const details = rowData(row);
    row.querySelector('[data-duration]').textContent = minutesText(durationNumber(details.start,details.end));
    row.querySelector('[name=end]').setCustomValidity(details.start && details.end && details.start >= details.end ? 'Jam selesai harus sesudah jam mulai.' : '');
    return details;
  });
  form.querySelector('[data-draft-summary]').textContent = `${new Set(data.map(row => row.employeeId).filter(Boolean)).size} pegawai · ${
    new Set(data.map(row => row.date).filter(Boolean)).size} hari · ${minutesText(data.reduce((sum,row) => sum + durationNumber(row.start,row.end),0))}`;
  const container = form.querySelector('[data-rows]');
  if (!rows.length) container.innerHTML = blank('Belum ada jadwal','Tambahkan peserta sebelum mengirim pengajuan.');
  return data;
}
async function draftPage(id) {
  const [employees, record] = await Promise.all([rpcCall('master.employeeOptions'), id ? rpcCall('submission.get',{submissionId:id}) : null]);
  if (record && (!record.isRequester || !['DRAFT','REVISION_REQUIRED'].includes(record.status))) {
    return {html:`${heading('Pengajuan Lembur')}${unavailable('Pengajuan ini tidak dapat diedit pada status sekarang.')}${routeButton('history','Riwayat pengajuan')}`};
  }
  const rowMarkup = (record ? record.original : [{}]).map(row => draftRow(employees,row)).join('');
  const teams = ui.identity.teams;
  if (!teams.length || !employees.length) return {html:`${heading('Pengajuan Lembur')}${blank('Data master belum tersedia','Tim dan pegawai aktif diperlukan untuk membuat pengajuan.')}${routeButton('history','Riwayat pengajuan')}`};
  return {html:`${heading('Pengajuan Lembur','Isi kegiatan, peserta, dan jadwal sebelum mengirim ke Admin.',routeButton('history','Riwayat'))}
    <form class="flow-layout" data-draft novalidate><div class="stack flow-workspace">${section('Informasi kegiatan',`<div class="stack"><p class="muted"><span class="draft-required" aria-hidden="true">*</span> Wajib diisi.</p><div class="field-grid">
    ${draftRequired('Tim kegiatan',`<select name="teamId" required>${option('','Pilih tim',record?.teamId)}${teams.map(team => option(team.id,team.name,record?.teamId)).join('')}</select>`)}
    ${draftRequired('Judul kegiatan',input('judul',record?.judul,'required maxlength="4000"'))}</div>
    ${draftRequired('Alasan lembur',`<textarea name="alasan" required maxlength="4000">${esc(record?.alasan)}</textarea>`)}</div>`)}
    ${section('Jadwal dan peserta',`<div class="stack" data-rows>${rowMarkup}</div><p class="retry-row"><button class="button" type="button" data-add>${icon('plus')} Tambah jadwal</button></p>`)}</div>
    <aside class="stack flow-aside">${section('Ringkasan pengajuan',`<div class="stack"><p data-draft-summary aria-live="polite"></p>
    <p class="callout">Kirim sebelum waktu mulai jadwal paling awal.</p><div data-feedback tabindex="-1"></div><div class="header-actions">
    <button type="submit" name="intent" value="submit" class="button primary">Kirim pengajuan</button><button type="submit" name="intent" value="save" class="button">Simpan draf</button></div></div>`)}</aside></form>`, bind(root) {
    const form = root.querySelector('[data-draft]');
    const host = form.querySelector('[data-rows]');
    let current = record ? {submissionId:id, version:record.version, status:record.status} : null;
    let savedPayload;
    const append = line => {
      if (!host.querySelector('fieldset')) host.replaceChildren();
      host.insertAdjacentHTML('beforeend',draftRow(employees,line));
      syncDraft(form);
      host.lastElementChild.querySelector('select').focus();
    };
    syncDraft(form);
    form.addEventListener('input', () => syncDraft(form));
    form.querySelector('[data-add]').addEventListener('click', () => append({}));
    host.addEventListener('click', async event => {
      const row = event.target.closest('fieldset');
      if (event.target.closest('[data-copy]')) append({...rowData(row), employeeId:''});
      if (event.target.closest('[data-remove]') && await confirmation('Hapus jadwal?',
        'Jadwal ini akan dihapus dari formulir pengajuan.', 'Hapus jadwal', 'danger')) {
        row.remove(); syncDraft(form); form.querySelector('[data-add]').focus();
      }
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const submit = event.submitter?.value === 'submit';
      const details = syncDraft(form);
      if (!form.reportValidity()) return;
      if (submit && !details.length) { showNotice('Tambahkan paling sedikit satu jadwal sebelum mengirim.'); form.querySelector('[data-add]').focus(); return; }
      const {teamId,judul,alasan} = formValues(form);
      const payload = {header:{teamId,judul,alasan}, details};
      if (submit && !await confirmation('Kirim pengajuan?', 'Admin akan meninjau jadwal dan peserta yang dikirim.', 'Kirim pengajuan')) return;
      whileBusy(form, async () => {
        const fingerprint = JSON.stringify(payload);
        if (!current || current.status !== 'DRAFT' || fingerprint !== savedPayload) {
          current = await rpcCall('submission.saveDraft',{...payload, ...(current ? {submissionId:current.submissionId} : {})},current?.version ?? 0);
          savedPayload = fingerprint;
        }
        if (submit) {
          await rpcCall('submission.submit',{submissionId:current.submissionId},current.version);
          showNotice('Pengajuan terkirim.');
          await go('history',{id:current.submissionId});
        } else showNotice('Draf tersimpan.');
      });
    });
  }};
}

function scheduleRows(details, names) {
  return details.map(row => [esc(names.get(row.employeeId) ?? row.employeeId),dateLabel(row.date),
    row.start ? `${esc(row.start)}–${esc(row.end)}` : '—',esc(row.uraian ?? '—'),esc(row.target ?? '—'),
    row.decision ? badge(row.decision) : row.recommendation ? esc(row.recommendation === 'APPROVE' ? 'Usul setuju' : 'Usul tolak') : '—',esc(row.reason ?? '—')]);
}
function detailPanels(record,names) {
  const fields = ['Peserta','Tanggal','Jam WITA','Uraian','Target','Keputusan','Alasan'];
  const parts = [section('Jadwal awal',table(fields,scheduleRows(record.original,names),'Jadwal awal'))];
  if (record.proposal) parts.push(section('Usulan Admin',table(fields,scheduleRows(record.proposal.details,names),'Usulan Admin')));
  if (record.final) parts.push(section('Keputusan KPA',table(fields,scheduleRows(record.final.details,names),'Keputusan KPA')));
  if (record.history?.length) parts.push(section('Riwayat perubahan',table(['Versi','Revisi','Status','Tanggal'],record.history.map(row => [
    esc(row.version),esc(row.revision),badge(row.status),dateLabel(row.at)]),'Riwayat perubahan')));
  return parts.join('');
}
function reviewFields(record, employees, kpa) {
  const source = new Map((record.proposal?.details ?? []).map(row => [row.detailId,row]));
  const names = new Map(employees.map(row => [row.employeeId,row.name]));
  return record.original.map(original => {
    const line = source.get(original.detailId) ?? original;
    const value = kpa ? (line.recommendation === 'REJECT' ? 'REJECTED' : 'APPROVED') : line.recommendation ?? 'APPROVE';
    return `<fieldset class="draft-row" data-decision="${esc(original.detailId)}"><legend>${esc(names.get(original.employeeId) ?? original.employeeId)} · ${dateLabel(original.date)}</legend>
      <div class="comparison"><div><strong>Pengajuan awal</strong><p>${dateLabel(original.date)} · ${esc(original.start)}–${esc(original.end)} WITA</p></div>
      ${kpa ? `<div><strong>Usulan Admin</strong><p>${esc(names.get(line.employeeId) ?? line.employeeId)} · ${dateLabel(line.date)} · ${esc(line.start)}–${esc(line.end)} WITA</p><p>${esc(line.reason ?? '')}</p></div>` : ''}</div>
      <div class="ui-schedule-grid">${kpa ? '<div></div>' : field('Peserta usulan',employeeSelect(employees,line.employeeId))}
      ${field('Tanggal',input('date',line.date,'type="date" required'))}${field('Mulai WITA',input('start',line.start,'type="time" required'))}
      ${field('Selesai WITA',input('end',line.end,'type="time" required'))}</div><div class="field-grid">
      ${field(kpa ? 'Keputusan per detail' : 'Rekomendasi',`<select name="choice">${kpa ? option('APPROVED','Setujui',value)+option('REJECTED','Tolak',value) : option('APPROVE','Usul setuju',value)+option('REJECT','Usul tolak',value)}</select>`)}
      ${field('Alasan perubahan atau penolakan',input('reason',kpa ? '' : line.reason,'maxlength="4000"'))}</div></fieldset>`;
  }).join('');
}
async function requestDetailPage(route,id) {
  const [record,employees] = await Promise.all([rpcCall('submission.get',{submissionId:id}), rpcCall('master.employeeOptions')]);
  const editing = record.isRequester && ['DRAFT','REVISION_REQUIRED'].includes(record.status);
  const isAdmin = route === 'verification' && ui.identity.role === 'ADMIN';
  const isKpa = route === 'approval' && ui.identity.role === 'KPA';
  const review = isAdmin && record.status === 'ADMIN_REVIEW' || isKpa && record.status === 'KPA_REVIEW';
  const start = isAdmin && record.status === 'SUBMITTED';
  const names = new Map(employees.map(row => [row.employeeId,row.name]));
  return {html:`${heading(esc(record.judul),`${esc(teamName(record.teamId))} · Revisi ${esc(record.revision)} · WITA`,
    routeButton(route,'Kembali')+(editing ? routeButton('request',record.status === 'REVISION_REQUIRED' ? 'Buat revisi' : 'Edit draf','primary',id) : ''))}<div class="stack">
    ${section('Status pengajuan',`${badge(record.status)}${record.alasan ? `<p class="retry-row">${esc(record.alasan)}</p>` : ''}`)}
    ${start ? `<form class="panel ui-action" data-start><div data-feedback tabindex="-1"></div><button class="button primary" type="submit">Mulai verifikasi</button></form>` : ''}
    ${review ? `<form class="flow-layout" data-review novalidate><div class="stack flow-workspace">${section(isKpa ? 'Keputusan per detail' : 'Usulan perubahan',`<div class="stack">${reviewFields(record,employees,isKpa)}</div>`)}</div>
    <aside class="flow-aside">${section(isKpa ? 'Dampak keputusan' : 'Ringkasan verifikasi',`<div class="stack"><p class="callout">${isKpa ? 'Preview dihitung di server. Keputusan final akan memeriksa ulang pagu.' : 'Komitmen pagu baru terbentuk saat keputusan final KPA.'}</p>
    <div data-preview></div><div data-feedback tabindex="-1"></div><div class="header-actions">
    ${isKpa ? '<button type="submit" name="intent" value="preview" class="button">Hitung dampak</button><button type="submit" name="intent" value="finalize" class="button primary">Tetapkan keputusan</button>' :
      '<button type="submit" name="intent" value="save" class="button">Simpan usulan</button><button type="submit" name="intent" value="forward" class="button primary">Teruskan ke KPA</button>'}</div></div>`)}</aside></form>
    <form class="panel ui-action stack" data-return>${field('Alasan pengembalian',input('reason','','required maxlength="4000"'))}<div data-feedback tabindex="-1"></div><div><button class="button" type="submit">Kembalikan untuk revisi</button></div></form>` : ''}
    ${detailPanels(record,names)}</div>`,bind(root) {
    const refresh = (message) => { showNotice(message); return go(route,{id}); };
    const startForm = root.querySelector('[data-start]');
    startForm?.addEventListener('submit', event => {
      event.preventDefault();
      whileBusy(startForm, async () => { await rpcCall('review.start',{submissionId:id},record.version); await refresh('Verifikasi dimulai.'); });
    });
    const returnForm = root.querySelector('[data-return]');
    returnForm?.addEventListener('submit', async event => {
      event.preventDefault();
      const {reason} = formValues(returnForm);
      if (!await confirmation('Kembalikan pengajuan?', 'Pengaju dapat memperbarui dan mengirim revisi.', 'Kembalikan')) return;
      whileBusy(returnForm, async () => { await rpcCall('review.returnForRevision',{submissionId:id,reason},record.version); await refresh('Pengajuan dikembalikan.'); });
    });
    const form = root.querySelector('[data-review]');
    if (!form) return;
    const original = new Map(record.original.map(row => [row.detailId,row]));
    const proposed = new Map((record.proposal?.details ?? []).map(row => [row.detailId,row]));
    function decisions() {
      return [...form.querySelectorAll('[data-decision]')].map(row => {
        const detailId = row.dataset.decision;
        const initial = original.get(detailId);
        const recommendation = proposed.get(detailId) ?? initial;
        const {choice,employeeId,date,start,end,reason} = rowData(row);
        const reject = isKpa ? choice === 'REJECTED' : choice === 'REJECT';
        const schedule = {date,start,end};
        const change = Object.keys(schedule).some(key => schedule[key] !== initial[key] || (isKpa && schedule[key] !== recommendation[key])) ||
          (isKpa ? recommendation.employeeId !== initial.employeeId || recommendation.recommendation === 'REJECT' : employeeId !== initial.employeeId);
        row.querySelector('[name=reason]').setCustomValidity((reject || change) && !reason.trim() ? 'Isi alasan perubahan atau penolakan.' : '');
        row.querySelector('[name=end]').setCustomValidity(!(isKpa && reject) && start && end && start >= end ? 'Jam selesai harus sesudah jam mulai.' : '');
        return isKpa ? {detailId,decision:choice,...(reject ? {} : schedule), ...(reason.trim() ? {reason:reason.trim()} : {})} :
          {detailId,employeeId,...schedule,recommendation:choice,...(reason.trim() ? {reason:reason.trim()} : {})};
      });
    }
    form.addEventListener('input', () => { decisions(); form.querySelector('[data-preview]').replaceChildren(); });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const intent = event.submitter?.value ?? (isKpa ? 'preview' : 'save');
      const lines = decisions();
      if (!form.reportValidity()) return;
      if (['finalize','forward'].includes(intent) && !await confirmation(isKpa ? 'Tetapkan keputusan final?' : 'Teruskan ke KPA?',
        isKpa ? 'Server memeriksa ulang jadwal dan komitmen bruto sebelum mencatat keputusan.' : 'KPA akan meninjau usulan dari Admin.',
        isKpa ? 'Tetapkan keputusan' : 'Teruskan')) return;
      whileBusy(form, async () => {
        const payload = isKpa ? {submissionId:id,reviewVersion:record.proposal.version,decisions:lines} : {submissionId:id,revision:record.revision,proposedDetails:lines};
        const result = await rpcCall(`${isKpa ? 'approval' : 'review'}.${intent}`,payload,intent === 'preview' ? undefined : record.version);
        if (intent === 'preview') {
          form.querySelector('[data-preview]').innerHTML = result.budget ? `<div class="callout success"><p>Komitmen baru <strong>${amount(result.budget.candidateGross)}</strong></p><p>Sisa pagu <strong>${amount(result.budget.remaining)}</strong></p></div>` : '<p class="callout">Penolakan seluruh detail tidak membentuk komitmen.</p>';
          return;
        }
        await refresh(({finalize:'Keputusan KPA tersimpan.',forward:'Usulan diteruskan ke KPA.',save:'Usulan tersimpan.'})[intent]);
      });
    });
  }};
}

async function reportPage() {
  const f = filters('report',{period:boardMonth()});
  const records = await rpcCall('report.mine',{period:f.period});
  const forms = records.map(row => `<div class="stack"><form class="panel ui-action stack" data-report="${esc(row.approvalDetailId)}" data-version="${row.version}">
    <div class="split"><h2>${esc(row.title ?? 'Jadwal disetujui')}</h2>${badge(row.status)}</div>
    <p class="muted">${esc(row.name ?? '')}${row.nip ? ` · ${esc(row.nip)}` : ''}${row.grade ? ` · ${esc(row.grade)}` : ''}</p>
    <p class="muted">${dateLabel(row.date)} · ${esc(row.start)}–${esc(row.end)} WITA</p>
    <p>${esc(row.task ?? '')}${row.target ? ` · Target ${esc(row.target)}` : ''}</p>
    ${row.reason ? `<p class="callout">${esc(row.reason)}</p>` : ''}
    ${row.editable ? `${field('Hasil pekerjaan aktual',`<textarea name="hasilPekerjaan" maxlength="4000" required>${esc(row.outcome)}</textarea>`)}
      <div data-feedback tabindex="-1"></div><div><button class="button primary" type="submit">Simpan draf</button></div>` : `<p>${esc(row.outcome ?? 'Belum diisi')}</p>`}</form>
    ${row.attachments.length ? section('Bukti tersimpan',fileLinks(row.attachments)) : ''}
    ${ui.identity.attachmentsEnabled && row.editable ? uploadInput(row.approvalDetailId,'DETAIL_PERSETUJUAN') : ''}</div>`);
  const report = records.find(row => row.reportId);
  const submit = ui.identity.documentsEnabled && ui.identity.evidenceConfigured && report && ['INCOMPLETE','REVISION_REQUIRED'].includes(report.reportStatus) ?
    `<form class="panel ui-action stack" data-report-submit="${esc(report.reportId)}" data-version="${report.version}">
    <div data-feedback tabindex="-1"></div><p>PDF laporan periode dan dokumentasi tersimpan di Drive privat dan tampil di Laporan Terkirim.</p>
    <div><button class="button primary" type="submit">Kirim dan arsipkan PDF</button></div></form>` : '';
  return {html:`${heading('Laporan Individu','Isi hasil pekerjaan berdasarkan jadwal yang disetujui KPA.',forms.length ? exportButton({type:'LAPORAN_INDIVIDU',period:f.period},'Pratinjau laporan','') : '')}<div class="stack">
    ${filterForm(monthField(f.period))}${forms.length ? forms.join('') : section('Jadwal disetujui',blank('Belum ada jadwal disetujui pada periode ini'))}
    ${submit}${!ui.identity.evidenceConfigured || !ui.identity.documentsEnabled ? unavailable('Pengiriman memerlukan penyimpanan Drive privat dan ketentuan bukti.') : ''}</div>`, bind(root) {
    bindFilter(root,'report');
    bindUploads(root,'report');
    const submitForm = root.querySelector('[data-report-submit]');
    submitForm?.addEventListener('submit',event => {
      event.preventDefault();
      whileBusy(submitForm,async () => {
        await rpcCall('report.send',{reportId:submitForm.dataset.reportSubmit},Number(submitForm.dataset.version));
        filters('reportArchive',{period:f.period}).period = f.period;
        showNotice('PDF dan dokumentasi diarsipkan. Laporan dikirim ke Admin.'); await go('reportArchive');
      });
    });
    root.querySelectorAll('form[data-report]').forEach(form => form.addEventListener('submit', event => {
      event.preventDefault();
      const payload = {approvalDetailId:form.dataset.report,...formValues(form)};
      whileBusy(form, async () => {
        await rpcCall('report.save',payload,Number(form.dataset.version));
        showNotice('Draf hasil pekerjaan tersimpan.');
        await go('report',{}, {keepScroll:true});
      });
    }));
  }};
}

async function reportArchivePage() {
  const f = filters('reportArchive',{period:boardMonth()});
  const records = await rpcCall('report.archiveList',{period:f.period});
  const rows = records.map(row => [
    esc(row.employee ?? '—'),esc(row.period),esc(dateLabel(row.sentAt)),esc(row.version),
    row.files.map(file => `<button type="button" class="button small" data-archive-file="${esc(file.attachmentId)}">${file.isPdf ? 'PDF laporan' : esc(file.name)}</button>`).join(' ')
  ]);
  return {html:`${heading('Laporan Terkirim','PDF laporan dan dokumentasi dari Drive privat.')}
    <div class="stack">${filterForm(monthField(f.period))}${section('Arsip berkas',
    table(['Pegawai','Periode','Tanggal kirim','Versi','Berkas'],rows,'Laporan terkirim','Belum ada PDF yang dikirim pada periode ini.'))}</div>`,
    bind(root) {
      bindFilter(root,'reportArchive');
      root.addEventListener('click',event => {
        const button=event.target.closest('[data-archive-file]');
        if (button) openFile('report.archiveFile',{attachmentId:button.dataset.archiveFile});
      });
    }};
}

bootstrapPages();
