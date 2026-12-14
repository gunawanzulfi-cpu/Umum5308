'use strict';
const app = document.querySelector('#app');
const ui = {token: null, identity: null, route: '', params: {}, filters: new Map(), sequence: 0, pendingWrites: new Map()};
const money = new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0});
const dates = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Makassar'});
const number = new Intl.NumberFormat('id-ID');
const statusNames = {LOCKED:'Dikunci',CANCELLED:'Dibatalkan',DRAFT:'Draf', SUBMITTED:'Terkirim', ADMIN_REVIEW:'Dalam verifikasi', KPA_REVIEW:'Menunggu KPA',
  REVISION_REQUIRED:'Perlu revisi', APPROVED:'Disetujui', PARTIALLY_APPROVED:'Disetujui sebagian', REJECTED:'Ditolak',
  INCOMPLETE:'Belum lengkap', VERIFIED:'Terverifikasi', PENDING:'Menunggu keputusan', FINAL:'Final', ACTIVE:'Aktif',
  READY_FOR_BATCH:'Siap nominatif', INCLUDED_IN_BATCH:'Dalam nominatif', ISSUED:'Terbit', VOID:'Batal'};
const statusTones = {APPROVED:'success', PARTIALLY_APPROVED:'success', VERIFIED:'success', READY_FOR_BATCH:'success',
  KPA_REVIEW:'warning', ADMIN_REVIEW:'warning', REVISION_REQUIRED:'warning', PENDING:'warning', REJECTED:'danger'};
const titles = {dashboard:'Dashboard', request:'Pengajuan Baru', history:'Pengajuan', personal:'Lembur Saya',
  calendar:'Kalender Lembur', report:'Laporan Individu', reportArchive:'Laporan Terkirim', profile:'Profil', verification:'Verifikasi Admin',
  approval:'Persetujuan KPA', decisions:'Riwayat Keputusan', budget:'Monitoring Anggaran', payment:'Rekap Pembayaran',
  spkl:'SPKL', attendance:'Daftar Hadir', reportQueue:'Laporan Pegawai', master:'Master Data', accounts:'Akun', audit:'Audit', records:'Pengajuan'};
const personalRoutes = ['profile'];
const roleRoutes = {PEGAWAI:['request','history','personal','report','reportArchive','spkl'], ADMIN:['request','history','personal','records','report','reportArchive','spkl','master','audit'], KPA:['records','spkl','audit']};
const mainRoutes = {PEGAWAI:['history','personal','report','spkl'],ADMIN:['records','reportArchive','spkl'],KPA:['records','spkl']};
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
  info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-8h.01', refresh:'M20 11a8 8 0 0 0-14.5-4L3 10m0-7v4h4m-3 6a8 8 0 0 0 14.5 4L21 14m0 7v-4h-4', logout:'M10 4H4v16h6m3-4 4-4-4-4m-5 4h12'};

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
function teamName(id) {
  const historical = ui.identity?.historicalTeamNames || {};
  return ui.identity?.teams?.find(row => row.id === id)?.name ?? (Object.hasOwn(historical,id) ? historical[id] : id) ?? '—';
}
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
async function whileBusy(form, task, trigger, label = 'Memproses…') {
  if (form.getAttribute('aria-busy') === 'true') return;
  const controls = [...form.querySelectorAll('button, input, select, textarea')].filter(node => !node.disabled);
  const feedback = form.querySelector('[data-feedback]');
  const focused = document.activeElement;
  const button = trigger || (focused?.tagName === 'BUTTON' && form.contains(focused) ? focused : null);
  const previous = button?.innerHTML;
  if (button) button.innerHTML = '<span class="silembur-spinner small" aria-hidden="true"></span> '+esc(label);
  if (feedback) feedback.replaceChildren();
  form.setAttribute('aria-busy','true'); controls.forEach(node => { node.disabled = true; });
  try { await task(); if (feedback) feedback.innerHTML = ''; }
  catch (error) { if (feedback) { feedback.innerHTML = errorHtml(error); feedback.focus(); } else showNotice(error.message); }
  finally { form.removeAttribute('aria-busy'); controls.forEach(node => { node.disabled = false; }); if (button) button.innerHTML = previous; }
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
    <nav><div class="nav-group"><span class="nav-label">Ruang kerja ${roleTitle()}</span>${navRows(['dashboard', ...mainRoutes[role]], navigationActiveRoute(route))}</div>
    ${switcherRows ? `<div class="nav-group"><span class="nav-label">Portal 5308</span>${switcherRows}</div>` : ''}</nav>
    <div class="sidebar-foot"><small>TA ${esc(ui.identity.fiscalYear)} · WITA</small><button type="button" class="nav-link" data-logout>${icon('logout')} Keluar</button></div></aside>
    <button class="drawer-scrim" type="button" tabindex="-1" aria-label="Tutup navigasi" hidden></button><div class="workspace"><header class="topbar">
    <button type="button" class="button quiet icon-button menu-trigger" aria-controls="sidebar" aria-expanded="false" aria-label="Buka navigasi">${icon('menu')}</button>
    <div class="breadcrumb"><span>SILEMBUR</span><span>${titles[route]}</span></div><div class="top-tools">
    <button type="button" class="button quiet topbar-refresh" data-refresh-page>${icon('refresh')}<span>Muat ulang</span></button>
    <button type="button" class="profile button quiet" data-route="profile" aria-label="Buka profil"><span class="avatar" aria-hidden="true">${esc(initials)}</span>
    <span><strong>${esc(ui.identity.name ?? roleTitle())}</strong><small>${roleTitle()}</small></span></button></div></header>
    <main class="screen" data-view="${route}" id="page" tabindex="-1"></main></div></div>`;
  app.querySelector('.sidebar').inert = mobile.matches;
  app.querySelector('.skip').addEventListener('click', event => { event.preventDefault(); app.querySelector('main').focus(); });
  app.querySelector('.menu-trigger').addEventListener('click', () => drawer(true));
  app.querySelector('.close-nav').addEventListener('click', () => drawer(false));
  app.querySelector('.drawer-scrim').addEventListener('click', () => drawer(false));
  app.querySelector('[data-refresh-page]').addEventListener('click', async event => {
    const button = event.currentTarget;
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('refresh')}<span>Memuat…</span>`;
    try {
      if (typeof clearSilemburPageCache === 'function') clearSilemburPageCache(ui.route,ui.params);
      await go(ui.route,ui.params,{keepScroll:true});
    } finally {
      button.disabled = false;
      button.innerHTML = label;
    }
  });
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
  root.innerHTML = `${heading(titles[route])}<section class="panel loading-block" role="status"><p class="inline-loading"><span class="silembur-spinner small" aria-hidden="true"></span>Memuat data…</p><span class="skeleton"></span><span class="skeleton" style="width:70%"></span></section>`;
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
  return `<article class="metric summary-metric"><div class="metric-label"><span>${label}</span></div>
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
  const f = filters('dashboard',{period:boardMonth()});
  const state = ui.initialDashboard?.dashboard?.period === f.period ? ui.initialDashboard :
    await rpcCall('ui.bootstrap',dashboardPayload(f.period));
  ui.initialDashboard = null;
  ui.identity = state.identity;
  const {dashboard:data,position} = state;
  const personal = ui.identity.role === 'PEGAWAI';
  const route = personal ? 'history' : 'records';
  const action = personal ? routeButton('request',icon('plus')+' Pengajuan baru','primary') :
    routeButton('records','Buka pengajuan','primary');
  const toolbar = `<form class="controls compact-period" data-filter>${monthField(f.period)}
    <button class="button" type="submit">Terapkan</button>${action}</form>`;
  const head = heading('Dashboard '+roleTitle(),'',toolbar);
  const pending = metricUi('Menunggu keputusan',number.format(data.pending),'clock','orange');
  let main;
  if (personal) {
    const schedule = table(['Tanggal WITA','Durasi','Status'],data.schedule.map(row =>
      [dateLabel(row.date),row.minutes ? minutesText(row.minutes) : '—',badge(row.status)]),'Jadwal saya');
    main = `<div class="metric-grid overview-metrics">${pending}
      ${metricUi('Jam disetujui',minutesText(data.approvedMinutes),'calendar','green')}
      ${metricUi('Laporan perlu diisi',number.format(data.reportsDue),'file','orange')}
      ${metricUi('Estimasi netto',amount(data.net),'wallet')}</div>
      <div class="overview-grid">${section('Jadwal saya',schedule,routeButton('personal','Lembur Saya','small'))}
      ${section('Pengajuan saya',queueTable(data.queue,route),routeButton('report','Buka laporan','small'))}</div>`;
  } else {
    const positionReady = position && !position.error;
    const figures = positionReady ? annualMetrics(position) :
      `${metricUi('Pagu tahunan',position?.scheduled ? amount(position.scheduled.gross) : '—','wallet','',position?.scheduled ? 'Terjadwal' : '')}
       ${metricUi('Komitmen bruto','—','check')}${metricUi('Sisa pagu','—','wallet')}`;
    const budget = positionReady ? budgetBar(position) :
      position?.scheduled ? `<p class="muted">Pagu TA ${esc(position.scheduled.year)} mulai berlaku ${dateLabel(position.scheduled.date)} WITA.</p>` :
      errorHtml(position?.error || {});
    main = `<div class="metric-grid overview-metrics">${figures}${pending}</div>
      <div class="overview-grid dashboard-officer">
      ${section('Antrean keputusan',queueTable(data.queue,route))}
      <div class="stack">${section('Posisi pagu satker',budget+revisedDashboardActions(ui.identity.role,f.period))}
      <details class="panel compact-details"><summary>Komitmen menurut tanggal</summary>${trendChart(data.trend)}</details></div></div>`;
  }
  return {html:head+'<div class="stack compact-dashboard">'+main+'</div>',bind:root => bindFilter(root,'dashboard')};
}


async function listPage(route, params) {
  if (params.id) return requestDetailPage(route, params.id);
  const defaults = {status:({approval:'KPA_REVIEW', verification:'SUBMITTED', decisions:'APPROVED'})[route] ?? '', query:'', period:'', page:1};
  const f = filters(route, defaults);
  const data = await rpcCall('submission.list',submissionListPayload(route,f));
  const statuses = route === 'approval' ? ['KPA_REVIEW'] : route === 'verification' ? ['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED'] :
    route === 'decisions' ? ['APPROVED','PARTIALLY_APPROVED','REJECTED'] : ['DRAFT','SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED','APPROVED','PARTIALLY_APPROVED','REJECTED'];
  const exportAll = route === 'records' ? exportButton({type:'DAFTAR_PENGAJUAN'},'PDF Seluruh Pengajuan') : '';
  const action = (route === 'history' || (route === 'records' && ui.identity.role === 'ADMIN')) ? routeButton('request',icon('plus')+' Pengajuan baru','primary') : '';
  const filter = filterForm((route === 'history' ? monthField(f.period,false) : '') +
    field('Cari pengajuan', input('query',f.query,'type="search" maxlength="150" placeholder="Judul atau ID"')) +
    field('Status', `<select name="status">${['history','personal','records'].includes(route) ? option('','Semua status',f.status) : ''}${statuses.map(value => option(value,statusNames[value],f.status)).join('')}</select>`),action+exportAll);
  const shown = route === 'decisions' ? data.items.filter(row => statuses.includes(row.status)) : data.items;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return {html:`${heading(titles[route],'Cari dan buka pengajuan yang dapat Anda akses.')}<div class="stack">${route === 'records' && ui.identity.role === 'ADMIN' ? routeButton('history','Pengajuan Saya','small') : ''}${filter}
    ${section(titles[route],`${queueTable(shown,route)}<div class="split pagination"><span>Halaman ${data.page} dari ${pages} · ${data.total} data</span><div class="controls">
    ${data.page > 1 ? '<button type="button" class="button small" data-page="-1">Sebelumnya</button>' : ''}
    ${data.page < pages ? '<button type="button" class="button small" data-page="1">Berikutnya</button>' : ''}</div></div>`)}</div>`, bind(root) {
      bindFilter(root,route);
      root.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => { f.page += Number(button.dataset.page); go(route); }));
    }};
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

const pages = {dashboard:dashboardPage, request:params => draftPage(params.id), report:reportPage,
  reportArchive:reportArchivePage, profile:profilePage, master:() => masterPage('master'),
  spkl:() => recordsPage('spkl'),audit:() => recordsPage('audit')};
for (const route of ['history','personal','records']) pages[route] = params => listPage(route,params);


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
    const formats = ['SPKL','DAFTAR_HADIR','DAFTAR_PENGAJUAN'].includes(query.type) ? ['PDF'] : ['PDF','XLSX'];
    body.innerHTML = `<div class="split"><strong>${esc(data.title)}</strong>${badge(data.status ?? 'DRAFT')}</div><p>${esc(data.detail)}</p><p class="muted">${esc(data.note)}</p>
      ${table(data.headers,data.rows.map(row => row.map(value => esc(typeof value === 'number' ? number.format(value) : value))),data.title,'Tidak ada data untuk filter ini.')}
      ${data.footnote ? '<p class="muted">'+esc(data.footnote)+'</p>' : ''}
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
  return `<fieldset class="draft-row"><legend class="sr-only">Rincian peserta</legend><div class="compact-participant">
    ${draftRequired('Pegawai', employeeSelect(employees,line.employeeId))}
    ${draftRequired('Tanggal WITA',input('date',line.date,'type="date" required'))}
    ${draftRequired('Durasi (jam)',input('durationHours',line.durationHours,'type="number" min="1" max="8" step="1" required'))}
    <label class="day-toggle"><input type="checkbox" name="holiday" ${line.holiday ? 'checked' : ''}>Hari libur</label>
    <div class="controls"><button type="button" class="button quiet small" data-copy>Salin</button>
    <button type="button" class="button danger small" data-remove>Hapus</button></div></div></fieldset>`;
}
function rowData(row) {
  return Object.fromEntries([...row.querySelectorAll('input,select')].map(node =>
    [node.name,node.type === 'checkbox' ? node.checked : node.value]));
}
function syncDraft(form) {
  form.querySelectorAll('input[type="text"][required], input:not([type])[required], textarea[required]').forEach(node => {
    node.setCustomValidity(node.value && !node.value.trim() ? 'Isi kolom ini dengan teks.' : '');
  });
  const rows = [...form.querySelectorAll('.draft-row')];
  const data = rows.map(row => {
    const details = rowData(row);
    details.durationHours = Number(details.durationHours);
    row.querySelector('[name=durationHours]').max = details.holiday ? 8 : 6;
    return details;
  });
  form.querySelector('[data-draft-summary]').textContent = `${new Set(data.map(row => row.employeeId).filter(Boolean)).size} pegawai · ${
    new Set(data.map(row => row.date).filter(Boolean)).size} hari · ${minutesText(data.reduce((sum,row) => sum + row.durationHours * 60,0))}`;
  const container = form.querySelector('[data-rows]');
  if (!rows.length) container.innerHTML = blank('Belum ada jadwal','Tambahkan peserta sebelum mengirim pengajuan.');
  return data;
}
async function draftPage(id) {
  const loaded = id ? await rpcCall('submission.form',{submissionId:id}) : null;
  const record = loaded?.record;
  if (record && (!record.isRequester || !['DRAFT','REVISION_REQUIRED'].includes(record.status))) {
    return {html:`${heading('Pengajuan Lembur')}${unavailable('Pengajuan ini tidak dapat diedit pada status sekarang.')}${routeButton('history','Riwayat pengajuan')}`};
  }
  const teams = ui.identity.teams;
  if (!teams.length) return {html:heading('Pengajuan Lembur') + blank('Tim belum tersedia','Isi nama tim pada kolom tim di tab Users CORE.')};
  const list = ui.identity.role === 'ADMIN' ? 'records' : 'history';
  const initialRows = (record ? record.original : [{}]).map(row => draftRow(loaded?.employees || [],row)).join('');
  return {html:`${heading('Pengajuan Lembur','Isi kegiatan, peserta, tanggal, dan durasi lembur.',routeButton(list,'Daftar pengajuan'))}
    <form class="flow-layout" data-draft novalidate><div class="stack flow-workspace">${section('Informasi kegiatan',`<div class="stack"><div class="field-grid">
    ${draftRequired('Tim kegiatan',`<select name="teamId" required>${option('','Pilih tim',record?.teamId)}${teams.map(team => option(team.id,team.name,record?.teamId)).join('')}</select>`)}
    ${draftRequired('Judul kegiatan',input('judul',record?.judul,'required maxlength="4000"'))}</div>
    ${draftRequired('Uraian pekerjaan',`<textarea name="uraian" rows="2" required maxlength="4000">${esc(record?.uraian ?? record?.original[0]?.uraian)}</textarea>`)}</div>`)}
    ${section('Jadwal dan peserta',`<div data-employee-status role="status"></div><div class="stack" data-rows>${initialRows}</div>
    <p class="retry-row"><button class="button" type="button" data-add>${icon('plus')} Tambah pegawai</button></p>`)}</div>
    <aside class="stack flow-aside draft-summary">${section('Ringkasan pengajuan',`<div class="stack"><p data-draft-summary aria-live="polite"></p>
    <p class="callout">Pegawai mengisi jam mulai dan selesai WITA pada laporan.</p><div data-feedback tabindex="-1"></div><div class="header-actions">
    <button type="submit" name="intent" value="submit" class="button primary">Kirim pengajuan</button><button type="submit" name="intent" value="save" class="button">Simpan draf</button></div></div>`)}</aside></form>`,
    bind(root) {
      const form = root.querySelector('[data-draft]');
      const host = form.querySelector('[data-rows]');
      const loading = form.querySelector('[data-employee-status]');
      let employees = loaded?.employees || [];
      let current = record ? {submissionId:id,version:record.version} : null;
      const ready = () => employees.length > 0;
      const setAvailability = () => {
        form.querySelectorAll('[name="employeeId"],button[type="submit"]').forEach(control => {
          control.disabled = !ready();
        });
      };
      function updateParticipantOptions() {
        for (const select of host.querySelectorAll('[name="employeeId"]')) {
          const selected = select.value;
          select.innerHTML = option('','Pilih pegawai',selected) + employees.map(row => option(row.employeeId,row.name,selected)).join('');
        }
        setAvailability();
        syncDraft(form);
      }
      function participantsUnavailable(message) {
        loading.innerHTML = `<p class="muted">${esc(message)}</p><button type="button" class="button small" data-retry-participants>Coba lagi</button>`;
        loading.querySelector('button').addEventListener('click',loadParticipants);
      }
      async function loadParticipants() {
        loading.innerHTML = '<p class="muted inline-loading"><span class="silembur-spinner small" aria-hidden="true"></span>Memuat daftar peserta…</p>';
        try {
          const rows = await rpcCall('master.employeeOptions');
          if (!form.isConnected) return;
          employees = rows;
          updateParticipantOptions();
          if (ready()) loading.replaceChildren();
          else participantsUnavailable('Belum ada peserta aktif di CORE.');
        } catch (error) {
          if (form.isConnected) participantsUnavailable(error.message || 'Daftar peserta gagal dimuat.');
        }
      }
      const append = line => {
        if (!host.querySelector('fieldset')) host.replaceChildren();
        host.insertAdjacentHTML('beforeend',draftRow(employees,line));
        syncDraft(form);
        setAvailability();
        host.lastElementChild.querySelector(ready() ? 'select' : '[name="date"]').focus();
      };
      setAvailability();
      syncDraft(form);
      if (!loaded) loadParticipants();
      else if (!ready()) participantsUnavailable('Belum ada peserta aktif di CORE.');
      form.addEventListener('input',event => {
        const target = event.target;
        if (target.name === 'date') {
          const current = target.closest('fieldset');
          const sameDate = [...host.querySelectorAll('fieldset')].find(row => row !== current && row.querySelector('[name=date]').value === target.value);
          if (sameDate) current.querySelector('[name=holiday]').checked = sameDate.querySelector('[name=holiday]').checked;
        }
        shareHolidaySelection(form,target); syncDraft(form);
      });
      form.querySelector('[data-add]').addEventListener('click',() => append({}));
      host.addEventListener('click',async event => {
        const row = event.target.closest('fieldset');
        if (event.target.closest('[data-copy]')) append({...rowData(row),employeeId:''});
        if (event.target.closest('[data-remove]') && await confirmation('Hapus jadwal?',
          'Jadwal ini akan dihapus dari formulir pengajuan.','Hapus jadwal','danger')) {
          row.remove(); syncDraft(form); form.querySelector('[data-add]').focus();
        }
      });
      form.addEventListener('submit',async event => {
        event.preventDefault();
        if (!ready() || form.getAttribute('aria-busy') === 'true') return;
        const send = event.submitter?.value === 'submit';
        const details = syncDraft(form);
        if (!form.reportValidity()) return;
        if (send && !details.length) {
          showNotice('Tambahkan paling sedikit satu jadwal sebelum mengirim.');
          form.querySelector('[data-add]').focus();
          return;
        }
        const {teamId,judul,uraian} = formValues(form);
        if (send && !await confirmation('Kirim pengajuan?', 'Admin atau KPA akan menetapkan keputusan untuk jadwal ini.', 'Kirim pengajuan')) return;
        const payload = {header:{teamId,judul,uraian},details,...(current ? {submissionId:current.submissionId} : {})};
        whileBusy(form,async () => {
          current = await rpcCall(send ? 'submission.sendDraft' : 'submission.saveDraft',payload,current?.version ?? 0);
          if (!form.isConnected) return;
          if (!send) { showNotice('Draf tersimpan.'); return; }
          root.innerHTML = heading('Pengajuan terkirim') +
            section('Status pengajuan',`<p>${esc(judul)} · ${badge(current.status)}</p>${routeButton(list,'Lihat pengajuan','primary',current.submissionId)} ${routeButton('request','Buat pengajuan lagi')}`);
          root.querySelector('h1')?.focus();
          showNotice('Pengajuan terkirim.');
        },event.submitter,send ? 'Mengirim pengajuan…' : 'Menyimpan draf…');
      });
    }};
}


function scheduleRows(details, names) {
  return details.map(row => [esc(names.get(row.employeeId) ?? row.employeeId),dateLabel(row.date),
    row.start ? `${esc(row.start)}–${esc(row.end)}` : row.durationHours ? esc(row.durationHours)+' jam' : '—',esc(row.uraian ?? '—'),esc(row.target ?? '—'),
    row.decision ? badge(row.decision) : row.recommendation ? esc(row.recommendation === 'APPROVE' ? 'Usul setuju' : 'Usul tolak') : '—',esc(row.reason ?? '—')]);
}
function detailPanels(record,names) {
  const fields = ['Peserta','Tanggal','Jam WITA','Uraian','Target','Keputusan','Alasan'];
  const parts = [section('Jadwal awal',table(fields,scheduleRows(record.original,names),'Jadwal awal'))];
  if (record.proposal) parts.push(section('Usulan Admin',table(fields,scheduleRows(record.proposal.details,names),'Usulan Admin')));
  if (record.final) parts.push(section('Keputusan final',table(fields,scheduleRows(record.final.details,names),'Keputusan final')));
  if (record.history?.length) parts.push(section('Riwayat perubahan',table(['Versi','Revisi','Status','Tanggal'],record.history.map(row => [
    esc(row.version),esc(row.revision),badge(row.status),dateLabel(row.at)]),'Riwayat perubahan')));
  return parts.join('');
}
function revisedDashboardActions(role, period) {
  return '<div class="controls position-actions">' + exportButton({type:'REKAP_SATKER',period},'Unduh Rekap Pegawai') +
    exportButton({type:'DAFTAR_PENGAJUAN',period},'PDF Pengajuan Bulan Ini') +
    (role === 'ADMIN' ? '<button type="button" class="button primary small" data-update-budget>Update Pagu Lembur</button>' +
      routeButton('master','Pengaturan','small') : '') + routeButton('audit','Audit','small') + '</div>';
}

async function recordsPage(route) {
  if (route === 'spkl') {
    const docs = await rpcCall('document.list',{type:'SPKL'});
    const rows = docs.map(row => {
      const archive = row.artifacts.map(item =>
        '<button type="button" class="button small" data-download="'+esc(item.documentId)+'">PDF '+dateLabel(item.generatedAt)+'</button>').join(' ');
      return [esc(row.title),esc(row.number ?? '—'),dateLabel(row.date),badge(row.status),
        exportButton({type:'SPKL',approvalId:row.approvalId})+(archive ? '<div class="controls">'+archive+'</div>' : '')];
    });
    return {html:heading('SPKL')+section('Surat Perintah Kerja Lembur',
      table(['Pengajuan','Nomor surat','Tanggal keputusan','Status','Aksi'],rows,'Daftar SPKL','Belum ada SPKL'))};
  }
  const f = filters('audit',{query:''});
  const result = await rpcCall('audit.list',{query:f.query});
  const rows = result.map(row => [esc(new Date(row.at).toLocaleString('id-ID',{timeZone:'Asia/Makassar'})),
    esc(row.action),esc(row.entityType),esc(row.entityId),esc(row.correlationId)]);
  return {html:heading('Audit')+'<div class="stack">'+filterForm(field('Aksi atau jenis objek',input('query',f.query,'type="search" maxlength="150"'))) +
    section('Riwayat audit',table(['Waktu WITA','Aksi','Objek','Referensi','Korelasi'],rows,'Riwayat audit'))+'</div>',
    bind:root => bindFilter(root,'audit')};
}

async function openRevisedBudget() {
  if (ui.identity?.role !== 'ADMIN') return;
  const body = documentDialog('Update Pagu Lembur');
  try {
    const data = await rpcCall('budget.editContext');
    const min = ui.identity.today;
    const effectiveFrom = data.effectiveFrom && data.effectiveFrom <= min ? data.effectiveFrom : min;
    body.innerHTML = '<p>Tahun anggaran '+esc(data.fiscalYear)+' · Revisi '+esc(data.revision)+'</p>' +
      '<form class="stack" data-budget-form>' + field('Pagu bruto (rupiah)',input('gross',data.gross ?? '', 'type="number" min="0" step="1" required')) +
      field('Tanggal mulai berlaku WITA', input('effectiveFrom',effectiveFrom,'type="date" min="'+esc(min)+'" required')) +
      field('Referensi revisi',input('reference','','maxlength="4000" required')) +
      '<div data-feedback tabindex="-1"></div><div><button class="button primary" type="submit">Simpan revisi</button></div></form>';
    const form = body.querySelector('form');
    form.addEventListener('submit',event => {
      event.preventDefault();
      if (form.getAttribute('aria-busy') === 'true' || !form.reportValidity()) return;
      const values = formValues(form);
      whileBusy(form,async () => {
        await rpcCall('budget.update',{gross:Number(values.gross),effectiveFrom:values.effectiveFrom,reference:values.reference},data.revision);
        document.querySelector('#confirm-dialog').close(); showNotice('Revisi pagu tersimpan.'); await go('dashboard');
      },event.submitter,'Menyimpan pagu…');
    });
  } catch (error) { body.innerHTML = errorHtml(error); }
}

app.addEventListener('click',event => {
  if (event.target.closest('[data-update-budget]')) openRevisedBudget();
});

function durationRows(record,names) {
  const rows = record.original.map(line => {
    const max = Math.floor(line.durationHours);
    return `<fieldset class="duration-decision" data-decision="${esc(line.detailId)}" data-requested="${max}"
      data-date="${esc(line.date)}" data-holiday="${String(line.holiday === true)}">
      <legend class="sr-only">${esc(names.get(line.employeeId) ?? line.employeeId)}</legend>
      <div class="duration-person"><strong>${esc(names.get(line.employeeId) ?? line.employeeId)}</strong>
      <small>${dateLabel(line.date)} · ${esc(line.durationHours)} jam diminta</small></div>
      ${field('Keputusan','<select name="choice"><option value="APPROVED">Setujui</option><option value="REJECTED">Tolak</option></select>')}
      ${field('Disetujui (jam)',input('durationHours',max,`type="number" min="1" max="${max}" step="1" required`))}
      <label class="day-toggle"><input type="checkbox" name="holiday" ${line.holiday ? 'checked' : ''}>Hari libur</label>
      <div data-reason hidden>${field('Alasan',input('reason','','maxlength="4000"'))}</div></fieldset>`;
  });
  return rows.join('');
}

function shareHolidaySelection(form,control) {
  if (control.name !== 'holiday') return;
  const row = control.closest('fieldset');
  const date = row.dataset.date || row.querySelector('[name="date"]')?.value;
  if (!date) return;
  for (const sibling of form.querySelectorAll('fieldset')) {
    const candidate = sibling.dataset.date || sibling.querySelector('[name="date"]')?.value;
    if (candidate === date) sibling.querySelector('[name="holiday"]').checked = control.checked;
  }
}

function actualHoursText(hours) { return hours == null ? '—' : number.format(hours)+' jam'; }

function reportClockMinutes(value) {
  if (typeof value !== 'string' || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)) return null;
  return Number(value.slice(0,2))*60+Number(value.slice(3));
}

function reportRoundedMinutes(start,end) {
  const from=reportClockMinutes(start),to=reportClockMinutes(end);
  if (from === null || to === null || to <= from) return null;
  return Math.max(0,Math.floor(to/60)*60-Math.ceil(from/60)*60);
}

function reportWordCountUi(text) {
  const matches=String(text ?? '').trim().match(/[\p{L}\p{N}]+(?:[’'.-][\p{L}\p{N}]+)*/gu);
  return matches ? matches.length : 0;
}

function bindReportActualInputs(root) {
  root.querySelectorAll('form[data-report]').forEach(form => {
    const start=form.querySelector('[name="start"]');
    const end=form.querySelector('[name="end"]');
    const duration=form.querySelector('[data-actual-duration]');
    const outcome=form.querySelector('[name="hasilPekerjaan"]');
    const wordCount=form.querySelector('[data-word-count]');
    const approved=Number(form.dataset.approvedMinutes || 0);
    const refreshDuration=() => {
      const minutes=reportRoundedMinutes(start?.value,end?.value);
      if (!duration) return;
      if (minutes === null) duration.textContent='Masukkan jam format 24 jam HH:MM. Jam mulai dibulatkan ke atas dan jam selesai ke bawah.';
      else if (!minutes) duration.textContent='Durasi setelah pembulatan harus sekurang-kurangnya 1 jam.';
      else duration.textContent=`Durasi ${form.dataset.finished === 'true' ? 'aktual' : 'rencana'}: ${minutes/60} jam · Diperhitungkan: ${Math.min(approved,minutes)/60} jam dari ${approved/60} jam disetujui.`;
    };
    const refreshWords=() => {
      const count=reportWordCountUi(outcome?.value);
      if (wordCount) wordCount.textContent=`${count}/10 kata minimum`;
      outcome?.setCustomValidity(count >= 10 ? '' : 'Hasil pekerjaan aktual wajib diisi minimal 10 kata.');
    };
    start?.addEventListener('input',refreshDuration);
    end?.addEventListener('input',refreshDuration);
    outcome?.addEventListener('input',refreshWords);
    refreshDuration();
    refreshWords();
  });
}

async function openDurationAdjustment(route,record,line) {
  const body = documentDialog('Koreksi pengajuan lembur');
  const max = Math.floor(record.original.find(row => row.detailId === line.detailId)?.durationHours ?? line.durationHours);
  body.innerHTML = `<form class="stack">
    ${field('Durasi disetujui (jam)',input('durationHours',line.durationHours || max,`type="number" min="1" max="${max}" step="1" required`))}
    <label class="day-toggle"><input type="checkbox" name="cancel" ${line.cancelled ? 'checked' : ''}>Batalkan lembur ini</label>
    ${field('Alasan koreksi',input('reason','','maxlength="4000" required'))}
    <div data-feedback tabindex="-1"></div><div><button class="button primary">Simpan koreksi</button></div></form>`;
  const form = body.querySelector('form');
  const sync = () => { form.elements.durationHours.disabled = form.elements.cancel.checked; };
  sync();
  form.elements.cancel.addEventListener('change',sync);
  form.addEventListener('submit',event => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const values = formValues(form);
    const cancel = form.elements.cancel.checked;
    whileBusy(form,async () => {
      await rpcCall('submission.adjust',{submissionId:record.submissionId,approvalDetailId:line.approvalDetailId,
        cancel,...(cancel ? {} : {durationHours:Number(values.durationHours)}),reason:values.reason},record.version);
      document.querySelector('#confirm-dialog').close();
      showNotice('Koreksi tersimpan.');
      await go(route,{id:record.submissionId});
    });
  });
}

async function requestDetailPage(route,id) {
  const {record,employees} = await rpcCall('submission.form',{submissionId:id});
  const names = new Map(employees.map(row => [row.employeeId,row.name]));
  const role = ui.identity.role;
  const official = role === 'ADMIN' || role === 'KPA';
  const editableDraft = record.isRequester && ['DRAFT','REVISION_REQUIRED'].includes(record.status);
  const canDecide = official && ['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW'].includes(record.status);
  const canAdjust = role === 'ADMIN' && !record.locked && ['APPROVED','PARTIALLY_APPROVED'].includes(record.status);
  const titleActions = routeButton(route,'Kembali') +
    (editableDraft ? routeButton('request','Edit draf','primary',id) : '')+
    (official && record.status !== 'DRAFT' ? exportButton({type:'DAFTAR_PENGAJUAN',submissionId:id},'PDF Pengajuan') : '');
  const original = table(['Pegawai','Tanggal WITA','Diminta','Jenis hari'],record.original.map(row => [
    esc(names.get(row.employeeId) ?? row.employeeId),dateLabel(row.date),actualHoursText(row.durationHours),
    row.holiday ? 'Hari libur' : row.holiday === false ? 'Hari kerja' : '—'
  ]),'Rincian pengajuan');
  const afterDecision = record.final ? table(['Pegawai','Tanggal WITA','Disetujui','Aktual','Diperhitungkan','Status',...(canAdjust ? ['Aksi'] : [])],
    record.final.details.map(row => [esc(names.get(row.employeeId) ?? row.employeeId),row.date ? dateLabel(row.date) : '—',
      actualHoursText(row.durationHours),actualHoursText(row.actualHours),actualHoursText(row.payableHours),
      badge(row.cancelled ? 'CANCELLED' : row.decision)+(row.reason ? `<small class="table-sub">${esc(row.reason)}</small>` : ''),
      ...(canAdjust ? [row.approvalDetailId ? `<button type="button" class="button small" data-adjust="${esc(row.approvalDetailId)}">Edit</button>` : ''] : [])
    ]),'Keputusan') : '';
  const decisionForm = canDecide ? `<form class="compact-decision stack" data-duration-decisions novalidate>
    ${section('Keputusan per rincian',durationRows(record,names))}
    ${section('Simpan keputusan',`<div data-preview role="status"></div><div data-feedback tabindex="-1"></div>
      <div class="controls"><button class="button" type="submit" value="preview">Hitung dampak</button>
      <button class="button primary" type="submit" value="commit">Tetapkan keputusan</button></div>`)}</form>` : '';
  const lock = canAdjust ? '<form data-lock class="controls"><button class="button primary">Kunci pengajuan</button><div data-feedback tabindex="-1"></div></form>' : '';
  return {html:heading(esc(record.judul),esc(teamName(record.teamId)),titleActions)+`<div class="stack">
    ${section('Informasi kegiatan',badge(record.locked ? 'LOCKED' : record.status)+`<p>${esc(record.uraian ?? record.original[0]?.uraian ?? '')}</p>`)}
    ${decisionForm || section('Rincian pengajuan',original)}
    ${afterDecision ? section('Keputusan lembur',afterDecision+lock) : ''}</div>`,
    bind(root) {
      root.addEventListener('click',event => {
        const trigger = event.target.closest('[data-adjust]');
        if (trigger && canAdjust) openDurationAdjustment(route,record,record.final.details.find(row => row.approvalDetailId === trigger.dataset.adjust));
      });
      const lockForm = root.querySelector('[data-lock]');
      lockForm?.addEventListener('submit',async event => {
        event.preventDefault();
        if (!await confirmation('Kunci pengajuan?', 'Durasi dan pembatalan menjadi final.', 'Kunci')) return;
        await whileBusy(lockForm,async () => {
          await rpcCall('submission.lock',{submissionId:id},record.version);
          showNotice('Pengajuan dikunci.');
          await go(route,{id});
        });
      });
      const form = root.querySelector('[data-duration-decisions]');
      if (!form) return;
      const fields = Array.from(form.querySelectorAll('[data-decision]'));
      function sync() {
        for (const row of fields) {
          const approved = row.querySelector('[name="choice"]').value === 'APPROVED';
          const hours = row.querySelector('[name="durationHours"]');
          const holiday = row.querySelector('[name="holiday"]');
          hours.disabled = !approved;
          hours.max = Math.min(Number(row.dataset.requested),holiday.checked ? 8 : 6);
          const reason = row.querySelector('[name="reason"]');
          reason.required = !approved || hours.value !== row.dataset.requested || String(holiday.checked) !== row.dataset.holiday;
          row.querySelector('[data-reason]').hidden = !reason.required;
        }
      }
      sync();
      form.addEventListener('input',event => {
        shareHolidaySelection(form,event.target);
        sync();
        form.querySelector('[data-preview]').replaceChildren();
      });
      form.addEventListener('submit',async event => {
        event.preventDefault();
        if (!form.reportValidity()) return;
        const preview = event.submitter?.value === 'preview';
        const decisions = fields.map(row => {
          const values = rowData(row);
          return {detailId:row.dataset.decision,decision:values.choice,holiday:values.holiday,
            ...(values.choice === 'APPROVED' ? {durationHours:Number(values.durationHours)} : {}),reason:values.reason};
        });
        if (!preview && !await confirmation('Tetapkan keputusan?', 'Durasi yang disetujui membentuk komitmen pagu dan SPKL.', 'Tetapkan')) return;
        await whileBusy(form,async () => {
          const result = await rpcCall(preview ? 'approval.preview' : 'approval.finalize',{submissionId:id,decisions},record.version);
          if (preview) {
            form.querySelector('[data-preview]').textContent = result.budget ?
              'Komitmen '+amount(result.budget.candidateGross)+' · Sisa pagu '+amount(result.budget.remaining) : 'Seluruh rincian ditolak.';
            return;
          }
          showNotice('Keputusan tersimpan.');
          await go(route,{id});
        });
      });
    }};
}


async function reportPage() {
  const f = filters('report',{period:boardMonth()});
  const records = await rpcCall('report.mine',{period:f.period});
  const forms = records.map(row => `<div class="stack"><form class="panel ui-action stack" data-report="${esc(row.approvalDetailId)}" data-version="${row.version}" data-approved-minutes="${row.approvedMinutes ?? 0}" data-finished="${row.finished}">
    <div class="split"><h2>${esc(row.title ?? 'Jadwal disetujui')}</h2>${badge(row.status)}</div>
    <p class="muted">${esc(row.name ?? '')}${row.nip ? ` · ${esc(row.nip)}` : ''}${row.grade ? ` · ${esc(row.grade)}` : ''}</p>
    <p class="muted">${dateLabel(row.date)} · ${minutesText(row.approvedMinutes)} disetujui${row.holiday ? ' · Hari libur' : ''}</p>
    <p>${esc(row.task ?? '')}</p>
    ${row.actualMinutes == null ? '' : `<p class="muted">${esc(row.start)}–${esc(row.end)} WITA · ${minutesText(row.actualMinutes)} ${row.finished ? 'aktual' : 'rencana'} · ${minutesText(row.payableMinutes)} diperhitungkan</p>`}
    ${row.reason ? `<p class="callout">${esc(row.reason)}</p>` : ''}
    ${row.editable ? `<div class="field-grid report-times">${draftRequired('Mulai WITA',input('start',row.start,'type="text" inputmode="numeric" placeholder="HH:MM" maxlength="5" pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" title="Format 24 jam, contoh 09:00" required'))}${draftRequired('Selesai WITA',input('end',row.end,'type="text" inputmode="numeric" placeholder="HH:MM" maxlength="5" pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" title="Format 24 jam, contoh 21:00" required'))}</div><p class="muted" data-actual-duration aria-live="polite"></p>${field('Hasil pekerjaan aktual',`<textarea name="hasilPekerjaan" maxlength="4000" required>${esc(row.outcome)}</textarea><small class="muted" data-word-count aria-live="polite">0/10 kata minimum</small>`)}
      <div data-feedback tabindex="-1"></div><div><button class="button primary" type="submit">Simpan draf</button></div>` : `<p>${esc(row.outcome ?? 'Belum diisi')}</p>`}</form>
    ${row.attachments.length ? section('Bukti tersimpan',fileLinks(row.attachments)) : ''}
    ${ui.identity.attachmentsEnabled && row.editable ? uploadInput(row.approvalDetailId,'DETAIL_PERSETUJUAN') : ''}</div>`);
  const report = records.find(row => row.reportId && row.editable && row.finished);
  const submit = ui.identity.documentsEnabled && ui.identity.evidenceConfigured && report && records.some(row => row.finished) && ['INCOMPLETE','REVISION_REQUIRED','SUBMITTED','VERIFIED'].includes(report.reportStatus) ?
    `<form class="panel ui-action stack" data-report-submit="${esc(report.reportId)}" data-version="${report.version}">
    <div data-feedback tabindex="-1"></div><p>PDF laporan periode dan dokumentasi tersimpan di Drive privat dan tampil di Laporan Terkirim.</p>
    <div><button class="button primary" type="submit">Kirim dan arsipkan PDF</button></div></form>` : '';
  return {html:`${heading('Laporan Individu','Isi hasil pekerjaan berdasarkan jadwal yang disetujui.',forms.length ? exportButton({type:'LAPORAN_INDIVIDU',period:f.period},'Pratinjau laporan','') + routeButton('reportArchive','Laporan Terkirim','small') : routeButton('reportArchive','Laporan Terkirim','small'))}<div class="stack">
    ${filterForm(monthField(f.period))}${forms.length ? forms.join('') : section('Jadwal disetujui',blank('Belum ada jadwal disetujui pada periode ini'))}
    ${submit}${!ui.identity.evidenceConfigured || !ui.identity.documentsEnabled ? unavailable('Pengiriman memerlukan penyimpanan Drive privat dan ketentuan bukti.') : ''}</div>`, bind(root) {
    bindFilter(root,'report');
    bindUploads(root,'report');
    bindReportActualInputs(root);
    const submitForm = root.querySelector('[data-report-submit]');
    submitForm?.addEventListener('submit',event => {
      event.preventDefault();
      whileBusy(submitForm,async () => {
        await rpcCall('report.send',{reportId:submitForm.dataset.reportSubmit},Number(submitForm.dataset.version));
        filters('reportArchive',{period:f.period}).period = f.period;
        showNotice('PDF dan dokumentasi diarsipkan. Laporan terkirim.'); await go('reportArchive');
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
  return {html:`${heading('Laporan Terkirim','PDF laporan dan dokumentasi dari Drive privat.',routeButton('report','Buat laporan','small'))}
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

function navigationActiveRoute(route) {
  const role = ui.identity.role;
  if (route === 'request' || (role === 'ADMIN' && ['history','personal'].includes(route))) {
    return role === 'ADMIN' ? 'records' : 'history';
  }
  if (route === 'report' && role === 'ADMIN') return 'reportArchive';
  if (route === 'reportArchive' && role === 'PEGAWAI') return 'report';
  return route;
}

function dashboardPayload(period) {
  return period === boardMonth() ? {} : {period};
}

function submissionListPayload(route,f) {
  return {page:Number(f.page),pageSize:20,query:f.query,...(f.status ? {status:f.status} : {}),
    ...(route === 'history' ? {mine:true,...(f.period ? {period:f.period} : {})} : {}),
    ...(route === 'personal' ? {participant:true} : {})};
}

function prefetchSilemburRoute(route,id) {
  if (!ui.identity || document.hidden || pagesWritesPending) return;
  const session = pagesSession?.current();
  if (!session?.accessToken || !(session.accessExpiresAt > Date.now()) || session.mustChangePassword) return;
  if (!['dashboard',...roleRoutes[ui.identity.role]].includes(route)) return;
  let action, payload;
  if (['history','records','personal'].includes(route) && !id) {
    action = 'submission.list';
    payload = submissionListPayload(route,ui.filters.get(route) || {page:1,query:'',status:'',period:''});
  } else if (id && ['history','records','personal','request'].includes(route)) {
    action = 'submission.form';
    payload = {submissionId:id};
  } else if (route === 'request') {
    action = 'master.employeeOptions';
    payload = {};
  } else if (route === 'dashboard') {
    action = 'ui.bootstrap';
    payload = dashboardPayload(ui.filters.get(route)?.period || boardMonth());
  } else if (route === 'spkl') {
    action = 'document.list';
    payload = {type:'SPKL'};
  } else if (route === 'report' || route === 'reportArchive') {
    action = route === 'report' ? 'report.mine' : 'report.archiveList';
    payload = {period:ui.filters.get(route)?.period || boardMonth()};
  }
  if (action) rpcCall(action,payload).catch(() => {});
}

let navPrepared;
let navTimer;
function prepareNavigation(event) {
  if (event.pointerType === 'touch') return;
  const target = event.target.closest('[data-route]');
  if (!target || navPrepared === target) return;
  clearTimeout(navTimer);
  navPrepared = target;
  navTimer = setTimeout(() => {
    if (target.isConnected) prefetchSilemburRoute(target.dataset.route,target.dataset.id);
  },160);
}
app.addEventListener('focusin',prepareNavigation);
app.addEventListener('pointerover',prepareNavigation);
app.addEventListener('pointerdown',event => {
  if (event.pointerType !== 'touch') return;
  const target = event.target.closest('[data-route]');
  if (target) prefetchSilemburRoute(target.dataset.route,target.dataset.id);
});
app.addEventListener('pointerout',event => {
  if (!navPrepared || !navPrepared.contains(event.target) ||
      (event.relatedTarget?.nodeType && navPrepared.contains(event.relatedTarget))) return;
  clearTimeout(navTimer);
  navPrepared = null;
});


bootstrapPages();
