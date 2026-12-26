'use strict';
const app = document.querySelector('#app');
const ui = {token: null, identity: null, route: '', params: {}, filters: new Map(), sequence: 0, pendingWrites: new Map(),
  rpcRecords: [], rpcTotal: 0, rpcActive: 0, rpcBackendTimings: new Map(), pageLoadTiming: null, rpcMonitorOpen: false};
let tableHintSequence = 0;
const money = new Intl.NumberFormat('id-ID', {style:'currency', currency:'IDR', maximumFractionDigits:0});
const dates = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Makassar'});
const number = new Intl.NumberFormat('id-ID');
const statusNames = {LOCKED:'Dikunci',CANCELLED:'Dibatalkan',DRAFT:'Draf', SUBMITTED:'Terkirim', ADMIN_REVIEW:'Dalam verifikasi', KPA_REVIEW:'Menunggu KPA',
  REVISION_REQUIRED:'Perlu revisi', APPROVED:'Disetujui', PARTIALLY_APPROVED:'Disetujui sebagian', REJECTED:'Ditolak',
  INCOMPLETE:'Belum lengkap', VERIFIED:'Terverifikasi', PENDING:'Menunggu keputusan', FINAL:'Final', ACTIVE:'Aktif',
  READY_FOR_BATCH:'Siap nominatif', INCLUDED_IN_BATCH:'Dalam nominatif', ISSUED:'Terbit', VOID:'Batal'};
const rpcActionTitles = Object.freeze({
  'auth.login':'Memeriksa akses masuk', 'auth.me':'Memeriksa sesi pengguna', 'auth.logout':'Mengakhiri sesi', 'sso.switch':'Beralih aplikasi',
  'ui.context':'Menyiapkan profil dan akses', 'ui.bootstrap':'Memuat ringkasan dashboard', 'dashboard.get':'Memuat data dashboard',
  'master.employeeOptions':'Memuat pilihan pegawai', 'master.list':'Memuat daftar master', 'master.validate':'Memvalidasi data master',
  'master.activate':'Mengaktifkan master', 'master.import':'Mengimpor master', 'submission.saveDraft':'Menyimpan draf pengajuan',
  'submission.submit':'Mengirim pengajuan lembur', 'submission.list':'Memuat daftar pengajuan', 'submission.get':'Memuat rincian pengajuan',
  'review.start':'Memulai verifikasi', 'review.save':'Menyimpan hasil verifikasi', 'review.forward':'Meneruskan ke KPA',
  'review.returnForRevision':'Mengembalikan pengajuan untuk revisi', 'approval.preview':'Memeriksa keputusan dan pagu',
  'approval.finalize':'Menyimpan keputusan final', 'approval.correct':'Mengoreksi keputusan', 'approval.cancel':'Membatalkan keputusan',
  'budget.summary':'Memuat ringkasan pagu', 'budget.editContext':'Memuat data revisi pagu', 'budget.update':'Menyimpan revisi pagu',
  'report.mine':'Memuat laporan pribadi', 'report.save':'Menyimpan draf laporan', 'report.submit':'Mengirim laporan',
  'report.review':'Meninjau laporan', 'report.queue':'Memuat antrean laporan', 'report.send':'Mengirim laporan dan bukti',
  'report.archiveList':'Memuat arsip laporan', 'report.archiveFile':'Membuka arsip laporan', 'profile.media':'Memuat foto profil',
  'document.preview':'Menyiapkan pratinjau dokumen', 'document.generate':'Membuat dokumen', 'document.download':'Mengunduh dokumen',
  'document.list':'Memuat daftar dokumen', 'attachment.upload':'Mengunggah lampiran', 'attachment.download':'Mengunduh lampiran',
  'payment.preview':'Memeriksa rekap pembayaran', 'payment.finalizeBatch':'Mengunci rekap pembayaran', 'payment.export':'Mengekspor rekap pembayaran',
  'payment.list':'Memuat daftar pembayaran', 'payment.markPaid':'Mencatat status pembayaran', 'calendar.list':'Memuat kalender lembur'
});
const statusTones = {APPROVED:'success', PARTIALLY_APPROVED:'success', VERIFIED:'success', READY_FOR_BATCH:'success',
  KPA_REVIEW:'warning', ADMIN_REVIEW:'warning', REVISION_REQUIRED:'warning', PENDING:'warning', REJECTED:'danger'};
const titles = {dashboard:'Dashboard', request:'Pengajuan Baru', history:'Pengajuan', personal:'Lembur Saya',
  calendar:'Kalender Lembur', report:'Laporan Individu', reportArchive:'Laporan Terkirim', profile:'Profil', verification:'Verifikasi Admin',
  approval:'Persetujuan KPA', decisions:'Riwayat Keputusan', budget:'Monitoring Anggaran', payment:'Rekap Pembayaran',
  spkl:'SPKL', attendance:'Daftar Hadir', reportQueue:'Laporan Pegawai', master:'Master Data', accounts:'Akun', records:'Pengajuan'};
const personalRoutes = ['profile'];
const roleRoutes = {PEGAWAI:['request','history','report','spkl'], ADMIN:['request','history','records','report','spkl','master'], KPA:['records','spkl']};
const mainRoutes = {PEGAWAI:['history','report','spkl'],ADMIN:['records','report','spkl'],KPA:['records','spkl']};
const navIcons = {dashboard:'grid', request:'plus', history:'clock', personal:'calendar', calendar:'calendar', report:'file',
  verification:'inbox', approval:'shield', decisions:'clock', budget:'wallet', payment:'layers', master:'users',
  accounts:'users', spkl:'file', attendance:'check', reportQueue:'file', reportArchive:'inbox', profile:'users', records:'layers'};
const paths = {grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  plus:'M12 5v14M5 12h14', clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2',
  calendar:'M3 5h18v16H3zM3 10h18M8 3v4m8-4v4', file:'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8m-8 4h8',
  shield:'M12 22c5-2 8-6 8-10V6l-8-3-8 3v6c0 4 3 8 8 10Zm-3-10 2 2 4-4',
  inbox:'M4 4h16l2 10v6H2v-6zM2 14h6l2 2h4l2-2h6', wallet:'M3 7h17v13H3zM3 7l15-4v4m-3 6h5',
  layers:'m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5', users:'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2m1-14a3 3 0 0 1 0 6m2 2a5 5 0 0 1 3 4v2',
  menu:'M4 6h16M4 12h16M4 18h16', x:'m6 6 12 12M6 18 18 6', check:'m5 12 4 4 10-10', arrow:'M4 12h16m-7-7 7 7-7 7',
  info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-8h.01', refresh:'M20 11a8 8 0 0 0-14.5-4L3 10m0-7v4h4m-3 6a8 8 0 0 0 14.5 4L21 14m0 7v-4h-4', logout:'M10 4H4v16h6m3-4 4-4-4-4m-5 4h12'};

function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path pathLength="1" d="${paths[name] ?? paths.info}"/></svg>`;
}

function esc(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char])); }
function amount(value) { return Number.isSafeInteger(value) ? money.format(value) : '—'; }
function dateLabel(value) { const time = Date.parse(value); return Number.isFinite(time) ? dates.format(time) : '—'; }
function badge(value) { return `<span class="status ${statusTones[value] || 'neutral'}">${esc(statusNames[value] ?? value)}</span>`; }
function option(value, label, current) { return `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`; }
function routeButton(route, label, style = '', id, accessibleLabel = '') { return `<button type="button" class="button ${style}" data-route="${route}"${id ? ` data-id="${esc(id)}"` : ''}${accessibleLabel ? ` aria-label="${esc(accessibleLabel)}"` : ''}>${label}</button>`; }
function field(label, body) {
  const required = /<(?:input|select|textarea)\b[^>]*\srequired(?=[\s>])/i.test(body) && !label.includes('draft-required');
  return `<label class="field"><span>${label}${required ? '<span class="draft-required" aria-hidden="true">*</span>' : ''}</span>${body}</label>`;
}
function input(name, value = '', attributes = '') { return `<input name="${name}" value="${esc(value)}" ${attributes}>`; }
function section(title, body, actions = '') { return `<section class="panel"><header class="panel-head"><h2>${title}</h2>${actions}</header><div class="panel-body">${body}</div></section>`; }
function heading(title, subtitle = '', actions = '') { return `<header class="page-head overview-head"><div><h1 tabindex="-1">${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${actions ? `<div class="header-actions">${actions}</div>` : ''}</header>`; }
function blank(title, description = '', action = '') { return `<div class="empty">${icon('inbox',29)}<h2>${title}</h2>${description ? `<p class="muted">${description}</p>` : ''}${action ? `<div class="controls">${action}</div>` : ''}</div>`; }
function unavailable(message) { return `<aside class="callout warning" role="note">${icon('info')} ${message}</aside>`; }
function tablePlainText(value) {
  return String(value ?? '').replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&')
    .replace(/&lt;/gi,'<').replace(/&gt;/gi,'>').replace(/&quot;/gi,'"').replace(/&#39;|&#x27;/gi,"'")
    .replace(/\s+/g,' ').trim();
}
function tableColumnWidths(headers, rows) {
  if(headers.join('|')==='Kegiatan|No. SPKL|Pegawai|Tanggal pelaksanaan|Dokumentasi|Status|Aksi')return [19,16,19,11,10,13,12];
  if(headers.join('|')==='Pegawai|No. SPKL|Kegiatan|Laporan|Foto|Kirim')return [31,22,23,9,7,8];
  const weights = headers.map((header,index) => {
    const title = tablePlainText(header);
    if (/^(aksi|dokumen|berkas|pilih)$/i.test(title)) return 9;
    const longest = rows.reduce((max,row) => Math.max(max,tablePlainText(row[index]).length),title.length);
    return Math.max(10,Math.min(34,longest));
  });
  const total = weights.reduce((sum,value) => sum + value,0) || 1;
  return weights.map(value => value / total * 100);
}
function tableStorageWidths(key, count) {
  try {
    const stored = JSON.parse(localStorage.getItem(`silembur:table-widths:${key}`) || 'null');
    if (!Array.isArray(stored) || stored.length !== count || stored.some(value => !Number.isFinite(value) || value <= 0)) return null;
    const total = stored.reduce((sum,value) => sum + value,0);
    return stored.map(value => value / total * 100);
  } catch (_) { return null; }
}
function table(headers, rows, label, emptyText = 'Belum ada data', emptyDescription = '', emptyAction = '') {
  if (!rows.length) return blank(esc(emptyText),emptyDescription,emptyAction);
  const hintId = `table-scroll-hint-${++tableHintSequence}`;
  const tableKey = encodeURIComponent(`${label}|${headers.map(tablePlainText).join('|')}`);
  const widths = tableStorageWidths(tableKey,headers.length) ?? tableColumnWidths(headers,rows);
  const cols = `<colgroup>${widths.map(width => `<col style="width:${width.toFixed(3)}%">`).join('')}</colgroup>`;
  const heading = headers.map((value,index) => {
    const title = esc(value);
    const sortable = !/^(aksi|dokumen|berkas|pilih)$/i.test(tablePlainText(value));
    return `<th scope="col" aria-sort="none">
      ${sortable ? `<button type="button" class="table-sort-button" data-table-sort="${index}" data-sort-direction="none" aria-label="Urutkan berdasarkan ${title}"><span>${title}</span><span class="table-sort-indicator" aria-hidden="true">↕</span></button>` : `<span class="table-heading-label">${title}</span>`}
      <button type="button" class="table-resize-handle" data-table-resize="${index}" aria-label="Ubah lebar kolom ${title}" title="Seret untuk mengubah lebar kolom"><span class="sr-only">Ubah lebar kolom ${title}</span></button>
    </th>`;
  }).join('');
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${esc(label)}" aria-describedby="${hintId}">
    <p class="muted" id="${hintId}">Urutkan dengan memilih judul kolom. Seret tepi judul untuk mengubah lebar kolom; geser tabel ke samping bila diperlukan.</p>
    <table data-enhanced-table data-table-key="${esc(tableKey)}">${cols}<thead><tr>${heading}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map((cell,index) => `<td data-label="${esc(headers[index])}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function tableDateValue(text) {
  const iso = text.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (iso) return Date.UTC(Number(iso[1]),Number(iso[2])-1,Number(iso[3]));
  const dmy = text.match(/\b(\d{1,2})[\s-]+([a-zÀ-ÿ]+)[\s-]+(\d{4})\b/i);
  if (!dmy) return null;
  const monthName = dmy[2].toLowerCase().slice(0,3);
  const months = {jan:0,feb:1,mar:2,apr:3,mei:4,jun:5,jul:6,agu:7,sep:8,okt:9,nov:10,des:11,may:4,aug:7,oct:9,dec:11};
  return Object.hasOwn(months,monthName) ? Date.UTC(Number(dmy[3]),months[monthName],Number(dmy[1])) : null;
}
function tableSortValue(text, header) {
  const value = String(text ?? '').replace(/\s+/g,' ').trim();
  if (/(tanggal|periode|waktu|diperbarui|dikirim)/i.test(header)) {
    const timestamp = tableDateValue(value);
    if (timestamp !== null) return {type:'number',value:timestamp};
  }
  const numeric = value.replace(/\b(rp|jam|hari|orang|pegawai|%|versi)\b/gi,'').replace(/\s/g,'');
  if (/^-?[\d.,]+$/.test(numeric)) {
    const normalized = numeric.includes(',') ? numeric.replace(/\./g,'').replace(',','.') : numeric.replace(/\./g,'');
    const numberValue = Number(normalized);
    if (Number.isFinite(numberValue)) return {type:'number',value:numberValue};
  }
  return {type:'text',value};
}
function tableAnnounce(message) {
  const live = document.querySelector('#live');
  if (live) live.textContent = message;
}
function tableSort(button) {
  const tableNode = button.closest('table[data-enhanced-table]');
  const head = button.closest('th');
  const body = tableNode?.tBodies[0];
  if (!tableNode || !head || !body) return;
  const index = Number(button.dataset.tableSort);
  const direction = button.dataset.sortDirection === 'ascending' ? 'descending' : 'ascending';
  const header = tablePlainText(head.querySelector('.table-sort-button span')?.textContent || head.textContent);
  const collator = new Intl.Collator('id-ID',{numeric:true,sensitivity:'base'});
  const rows = Array.from(body.rows);
  const positions=new Map(rows.map(row=>[row,row.getBoundingClientRect().top]));
  rows.sort((left,right) => {
    const a = tableSortValue(left.cells[index]?.querySelector('[data-sort-value]')?.dataset.sortValue ?? left.cells[index]?.textContent,header);
    const b = tableSortValue(right.cells[index]?.querySelector('[data-sort-value]')?.dataset.sortValue ?? right.cells[index]?.textContent,header);
    const result = a.type === 'number' && b.type === 'number' ? a.value - b.value : collator.compare(String(a.value),String(b.value));
    return direction === 'ascending' ? result : -result;
  });
  rows.forEach(row => body.append(row));
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches)rows.forEach(row=>{const delta=positions.get(row)-row.getBoundingClientRect().top;if(delta&&row.animate)row.animate([{transform:`translateY(${delta}px)`},{transform:'none'}],{duration:180,easing:'cubic-bezier(.2,.75,.25,1)'});});
  tableNode.querySelectorAll('[data-table-sort]').forEach(control => {
    const active = control === button;
    control.dataset.sortDirection = active ? direction : 'none';
    control.closest('th')?.setAttribute('aria-sort',active ? direction : 'none');
    const indicator = control.querySelector('.table-sort-indicator');
    if (indicator) indicator.textContent = active ? direction === 'ascending' ? '↑' : '↓' : '↕';
    const title = tablePlainText(control.querySelector('span')?.textContent);
    control.setAttribute('aria-label',active ? `Urutkan ${direction === 'ascending' ? 'menurun' : 'menaik'} berdasarkan ${title}` : `Urutkan berdasarkan ${title}`);
  });
  const region = tableNode.closest('[aria-label]');
  tableAnnounce(`${region?.getAttribute('aria-label') || 'Tabel'} diurutkan ${direction === 'ascending' ? 'menaik' : 'menurun'} berdasarkan ${header}.`);
}
function tableColumnElements(tableNode) { return Array.from(tableNode.querySelectorAll('colgroup col')); }
function tableApplyWidths(tableNode, widths) {
  tableColumnElements(tableNode).forEach((col,index) => { col.style.width = `${widths[index].toFixed(3)}%`; });
}
function tableCurrentWidths(tableNode) {
  const cols = tableColumnElements(tableNode);
  const total = tableNode.getBoundingClientRect().width || 1;
  return cols.map(col => col.getBoundingClientRect().width / total * 100);
}
function tableResize(tableNode, index, deltaPx, baseWidths = tableCurrentWidths(tableNode)) {
  const cols = tableColumnElements(tableNode);
  if (cols.length < 2 || index < 0 || index >= cols.length) return null;
  const adjacent = index === cols.length - 1 ? index - 1 : index + 1;
  const tableWidth = tableNode.getBoundingClientRect().width || 1;
  const minWidth = Math.min(64,tableWidth / cols.length * .7) / tableWidth * 100;
  const delta = deltaPx / tableWidth * 100;
  const applied = Math.max(minWidth - baseWidths[index],Math.min(baseWidths[adjacent] - minWidth,delta));
  const next = baseWidths.slice();
  next[index] += applied;
  next[adjacent] -= applied;
  tableApplyWidths(tableNode,next);
  return next;
}
function tableSaveWidths(tableNode, widths = tableCurrentWidths(tableNode)) {
  try { localStorage.setItem(`silembur:table-widths:${tableNode.dataset.tableKey}`,JSON.stringify(widths)); } catch (_) {}
}
function tableResizeEvent(event) {
  const handle = event.target.closest?.('[data-table-resize]');
  if (!handle || event.button !== 0) return;
  const tableNode = handle.closest('table[data-enhanced-table]');
  if (!tableNode) return;
  const index = Number(handle.dataset.tableResize);
  const startX = event.clientX;
  const baseWidths = tableCurrentWidths(tableNode);
  let moved = false;
  event.preventDefault();
  try { handle.setPointerCapture(event.pointerId); } catch (_) {}
  const move = pointerEvent => {
    if (pointerEvent.pointerId !== event.pointerId) return;
    moved = moved || Math.abs(pointerEvent.clientX - startX) > 1;
    tableResize(tableNode,index,pointerEvent.clientX - startX,baseWidths);
  };
  const finish = pointerEvent => {
    if (pointerEvent.pointerId !== event.pointerId) return;
    handle.removeEventListener('pointermove',move);
    handle.removeEventListener('pointerup',finish);
    handle.removeEventListener('pointercancel',finish);
    if (moved) {
      tableSaveWidths(tableNode);
      const label = tablePlainText(handle.getAttribute('aria-label')).replace(/^Ubah lebar kolom\s*/i,'');
      tableAnnounce(`Lebar kolom ${label} diperbarui.`);
    }
  };
  handle.addEventListener('pointermove',move);
  handle.addEventListener('pointerup',finish);
  handle.addEventListener('pointercancel',finish);
}
function tableResizeKeyboard(event) {
  const handle = event.target.closest?.('[data-table-resize]');
  if (!handle || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
  const tableNode = handle.closest('table[data-enhanced-table]');
  if (!tableNode) return;
  event.preventDefault();
  const delta = (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 32 : 12);
  tableResize(tableNode,Number(handle.dataset.tableResize),delta);
  tableSaveWidths(tableNode);
  const label = tablePlainText(handle.getAttribute('aria-label')).replace(/^Ubah lebar kolom\s*/i,'');
  tableAnnounce(`Lebar kolom ${label} diperbarui.`);
}
document.addEventListener('click',event => {
  const button = event.target.closest?.('[data-table-sort]');
  if (button) tableSort(button);
});
document.addEventListener('pointerdown',tableResizeEvent);
document.addEventListener('keydown',tableResizeKeyboard);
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
  node.classList.remove('local-success-notice');void node.offsetWidth;node.classList.add('local-success-notice');
  if(/^(Draf|Pengajuan|Laporan|Keputusan|Pagu) (tersimpan|terkirim|dikunci|dikembalikan)\.?$/i.test(String(message)))node.insertAdjacentHTML('afterbegin',icon('check',17));
  clearTimeout(showNotice.timer);
  const marker=Symbol();showNotice.marker=marker;
  showNotice.timer = setTimeout(async()=>{const animation=localAnimate(node,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(5px)'}],130);if(animation)await animation.finished.catch(()=>{});if(showNotice.marker===marker)node.hidden=true;},4400);
}
function errorHtml(error) {
  const details = error.fieldErrors && typeof error.fieldErrors === 'object' ? Object.values(error.fieldErrors) : [];
  return `<div class="callout error-callout" role="alert"><strong>${esc(error.message || 'Permintaan gagal diproses.')}</strong>${details.length ?
    `<ul>${details.map(value => `<li>${esc(value)}</li>`).join('')}</ul>` : ''}${error.code === 'VERSION_CONFLICT' ? '<p>Muat ulang data sebelum menyimpan kembali.</p>' : ''}</div>`;
}
function formatMilliseconds(value) {
  if (!Number.isFinite(value)) return '—';
  return value < 1000 ? `${Math.round(value)} ms` : `${(value / 1000).toLocaleString('id-ID',{minimumFractionDigits:2,maximumFractionDigits:2})} dtk`;
}
function renderRpcMonitor() {
  const monitor = document.querySelector('#rpc-monitor');
  if (!monitor) return;
  monitor.hidden = ui.rpcTotal === 0;
  const toggle = monitor.querySelector('#rpc-monitor-toggle');
  const panel = monitor.querySelector('#rpc-monitor-panel');
  const latest = ui.rpcRecords[0];
  toggle?.setAttribute('aria-expanded',String(ui.rpcMonitorOpen));
  if (panel) panel.hidden = !ui.rpcMonitorOpen;
  const summary = monitor.querySelector('.rpc-monitor-summary');
  if (summary) summary.textContent = ui.rpcActive
    ? `${ui.rpcActive} permintaan backend berjalan`
    : latest ? latest.cacheHit ? 'Permintaan terakhir · cache browser'
      : `Apps Script terakhir · ${latest.serverMs == null ? 'waktu server —' : formatMilliseconds(latest.serverMs)}`
      : 'Pantau backend';
  const light = monitor.querySelector('.rpc-monitor-light');
  if (light) light.dataset.state = ui.rpcActive ? 'running' : latest?.status === 'error' ? 'error' : 'ready';
  const total = monitor.querySelector('[data-rpc-total]');
  if (total) total.textContent = String(ui.rpcTotal);
  const page = monitor.querySelector('[data-rpc-page]');
  if (page) page.textContent = ui.pageLoadTiming
    ? `Halaman ${titles[ui.pageLoadTiming.route] || ui.pageLoadTiming.route} · ${ui.pageLoadTiming.status === 'error' ? 'gagal' : 'siap'} · ${formatMilliseconds(ui.pageLoadTiming.browserMs)} sampai dirender.`
    : 'Waktu pemuatan halaman akan tampil di sini.';
  const list = monitor.querySelector('[data-rpc-list]');
  if (!list) return;
  list.innerHTML = ui.rpcRecords.length ? ui.rpcRecords.map(record => {
    const state = record.status === 'running' ? 'Sedang berjalan' : record.status === 'done'
      ? 'Selesai' : `Respons gagal${record.errorCode ? ` · ${record.errorCode}` : ''}`;
    const serverTime = record.cacheHit ? 'Cache browser · Apps Script tidak dipanggil'
      : record.serverMs == null ? 'Waktu server Apps Script tidak tersedia'
        : `Server Apps Script · ${formatMilliseconds(record.serverMs)}`;
    const browserTime = record.browserMs == null ? 'Menunggu respons…'
      : `Total browser · ${formatMilliseconds(record.browserMs)}`;
    return `<li class="rpc-monitor-item" data-state="${record.status}"><div class="rpc-monitor-item-head"><strong>${esc(rpcActionTitles[record.action] || 'Menjalankan aksi backend')}</strong><time>${esc(record.time)}</time></div>
      <code class="rpc-monitor-action">${esc(record.action)}</code>
      <p><span>${esc(serverTime)}</span><span>${esc(browserTime)}</span></p><small>${esc(state)} · ID ${esc(record.requestId.slice(0,8))}</small></li>`;
  }).join('') : '<li class="rpc-monitor-empty">Belum ada aktivitas yang tercatat.</li>';
}
function rpcMonitorEvent(event) {
  const toggle = event.target.closest?.('#rpc-monitor-toggle');
  if (toggle) {
    ui.rpcMonitorOpen = !ui.rpcMonitorOpen;
    renderRpcMonitor();
    return;
  }
  if (event.target.closest?.('[data-rpc-close]')) {
    ui.rpcMonitorOpen = false;
    renderRpcMonitor();
    document.querySelector('#rpc-monitor-toggle')?.focus({preventScroll:true});
    return;
  }
  if (event.target.closest?.('[data-rpc-clear]')) {
    ui.rpcRecords = ui.rpcRecords.filter(record => record.status === 'running');
    ui.rpcTotal = ui.rpcRecords.length;
    renderRpcMonitor();
  }
}
document.addEventListener('click',rpcMonitorEvent);
const transport = pagesTransport;
function rpcId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
async function rpcCall(action, payload = {}, version) {
  const request = {action, payload, requestId: rpcId()};
  const started = performance.now();
  const record = {action, requestId:request.requestId, time:`${new Date().toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',second:'2-digit',timeZone:'Asia/Makassar'})}.${String(new Date().getMilliseconds()).padStart(3,'0')}`,
    status:'running', serverMs:null, browserMs:null, errorCode:'', cacheHit:false};
  ui.rpcRecords.unshift(record);
  ui.rpcRecords.length = Math.min(ui.rpcRecords.length,20);
  ui.rpcTotal++;
  ui.rpcActive++;
  renderRpcMonitor();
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
    record.status = 'error';
    record.errorCode = error.code || 'TRANSPORT';
    throw error;
  } finally {
    if (ui.rpcBackendTimings.has(request.requestId)) {
      const timing = ui.rpcBackendTimings.get(request.requestId);
      if (timing && typeof timing === 'object') {
        record.serverMs = timing.serverMs ?? null;
        record.cacheHit = timing.cacheHit === true;
      } else if (Number.isFinite(timing)) record.serverMs = timing;
    }
    ui.rpcBackendTimings.delete(request.requestId);
    record.browserMs = Math.max(0,performance.now() - started);
    if (record.status === 'running') record.status = 'done';
    ui.rpcActive = Math.max(0,ui.rpcActive - 1);
    renderRpcMonitor();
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
  finally {
    form.removeAttribute('aria-busy');controls.forEach(node=>{node.disabled=false;});
    if(button){const success=form.dataset.successLabel;delete form.dataset.successLabel;button.innerHTML=success?icon('check')+' '+esc(success):previous;if(success)setTimeout(()=>{if(button.isConnected&&!button.disabled)button.innerHTML=previous;},450);}
  }
}
function confirmation(title,text,label,tone='primary') {
      const modal=document.createElement('dialog');
      modal.className='tool-dialog confirm-dialog';modal.setAttribute('aria-label',title);
      modal.innerHTML='<form method="dialog"><h2>'+esc(title)+'</h2><p>'+esc(text)+'</p><div class="header-actions"><button class="button" value="cancel" autofocus>Batal</button><button class="button '+(tone==='danger'?'danger':'primary')+'" value="yes">'+esc(label)+'</button></div></form>';
      document.body.append(modal);
      return new Promise(resolve=>{
        modal.addEventListener('click',event=>{if(event.target===modal)closeLocalDialog(modal,'cancel');});
        modal.addEventListener('cancel',event=>{event.preventDefault();closeLocalDialog(modal,'cancel');});
        modal.querySelector('form').addEventListener('submit',event=>{event.preventDefault();closeLocalDialog(modal,event.submitter?.value||'cancel');});
        modal.addEventListener('close',()=>{const accepted=modal.returnValue==='yes';modal.remove();resolve(accepted);},{once:true});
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
    <section class="login-main"><div></div><div class="login-form-panel"><button type="button" class="button quiet theme-switch" data-theme-toggle aria-pressed="false"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/></svg><span>Mode gelap</span><span class="theme-indicator" aria-hidden="true"></span></button><div class="compact-brand">${brand()}</div><h2>Masuk melalui Portal 5308</h2>
    <p class="muted">Gunakan satu akun Portal 5308 untuk membuka SILEMBUR.</p>
    <div data-feedback tabindex="-1">${message ? errorHtml({message}) : ''}</div>
    ${loginUrl ? `<a class="button primary" href="${esc(loginUrl)}" target="_top" rel="noopener">Buka Portal 5308 ${icon('arrow')}</a>` : '<p class="callout warning">Tautan login portal belum dikonfigurasi.</p>'}</div>
    <footer class="login-footer">BPS Kabupaten Lembata</footer></section></main>`;
  if (typeof window !== 'undefined') window.SilemburTheme?.sync(app);
}
function roleTitle() { return ui.identity.role === 'PEGAWAI' ? 'Pegawai' : ui.identity.role === 'ADMIN' ? 'Admin' : 'KPA'; }
function navRows(routes, active) {
  const allowed = new Set(routes);
  const role = ui.identity.role;
  const current = active === 'request' || active === 'personal' ? 'history' :
    active === 'reportArchive' && (role === 'PEGAWAI' || allowed.has('report')) ? 'report' : active;
  const link = (id,label = titles[id]) => `<button class="nav-link" type="button" data-route="${id}"${id === current ? ' aria-current="page"' : ''}>${icon(navIcons[id])}<span>${label}</span></button>`;
  const disclosure = (label, symbol, items) => {
    const visible = items.filter(([id]) => allowed.has(id));
    if (!visible.length) return '';
    const isCurrent = visible.some(([id]) => id === current || id === 'history' && current === 'personal' || id === 'report' && current === 'reportArchive');
    return `<details class="nav-disclosure"${isCurrent ? ' open' : ''}><summary class="nav-link nav-disclosure-summary">${icon(symbol)}<span>${label}</span></summary>
      <div class="nav-subitems">${visible.map(([id,label]) => link(id,label)).join('')}</div></details>`;
  };
  if (allowed.has('dashboard')) {
    const items = [link('dashboard')];
    if (role === 'PEGAWAI') {
      if (allowed.has('history')) items.push(link('history','Pengajuan & jadwal'));
      if (allowed.has('calendar')) items.push(link('calendar'));
      if (allowed.has('report')) items.push(link('report','Laporan hasil'));
      if (allowed.has('spkl')) items.push(link('spkl'));
      return items.join('');
    }
    if (role === 'ADMIN') {
      if (allowed.has('verification')) items.push(link('verification','Verifikasi pengajuan'));
      items.push(disclosure('Pengajuan & laporan','layers',[['records'],['reportQueue'],['reportArchive','Laporan terkirim']]));
      items.push(disclosure('Dokumen & anggaran','wallet',[['spkl'],['attendance'],['budget'],['payment']]));
      items.push(disclosure('Pengaturan','users',[['master'],['accounts']]));
      return items.join('');
    }
    if (role === 'KPA') {
      if (allowed.has('approval')) items.push(link('approval','Persetujuan final'));
      if (allowed.has('records')) items.push(link('records','Pengajuan'));
      if (allowed.has('decisions')) items.push(link('decisions','Riwayat keputusan'));
      items.push(disclosure('Anggaran & dokumen','wallet',[['budget'],['spkl'],['payment']]));
      return items.join('');
    }
    return routes.map(id => link(id)).join('');
  }
  if (role === 'PEGAWAI') {
    const items = [];
    if (allowed.has('history')) items.push(link('history','Pengajuan & jadwal'));
    if (allowed.has('calendar')) items.push(link('calendar'));
    if (allowed.has('report')) items.push(link('report','Laporan hasil'));
    if (allowed.has('profile')) items.push(link('profile'));
    return items.join('');
  }
  return disclosure('Fitur pribadi','users',[['history','Pengajuan & jadwal'],['calendar'],['report','Laporan hasil'],['profile']]);
}
function shell(route) {
  rememberNavSelection();
  const role = ui.identity.role;
  const initials = (ui.identity.name ?? role).split(' ').slice(0,2).map(part => part[0]).join('');
  const links = roleRoutes[role] || [];
  app.innerHTML = `<a class="skip" href="#page">Lewati ke konten</a><div class="shell"><div class="workspace"><header class="topbar">
    <div class="breadcrumb"><span>SILEMBUR</span><span>${titles[route]}</span></div><div class="top-tools">
    ${silemburNotificationMenu()}
    <button type="button" class="button quiet topbar-refresh" data-refresh-page aria-label="Refresh" title="Refresh">${icon('refresh')}<span>Refresh</span></button>
    ${ui.portalLoginUrl ? `<button type="button" class="button quiet portal-return" data-return-portal aria-label="Kembali ke Portal" title="Kembali ke Portal">${icon('grid')}<span>Kembali ke Portal</span></button>` : ''}
    <details class="profile-menu"><summary class="profile button quiet" aria-label="Menu profil"><span class="avatar" aria-hidden="true">${esc(initials)}</span><span><strong>${esc(ui.identity.name ?? roleTitle())}</strong><small>${esc(roleTitle())}</small></span><span class="profile-menu-arrow" aria-hidden="true">⌄</span></summary>
      <div class="profile-dropdown"><button type="button" data-route="profile">${icon('users')} Profil</button>
      ${links.includes('master') ? `<button type="button" data-route="master">${icon('grid')} Pengaturan</button>` : ''}
      <button type="button" data-theme-toggle aria-pressed="false"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z"/></svg><span>Mode gelap</span><span class="theme-indicator" aria-hidden="true"></span></button>
      <button type="button" data-logout>${icon('logout')} Keluar</button></div></details></div></header>
    ${localProcessMarkup({route})}<main class="screen" data-view="${route}" id="page" tabindex="-1"></main></div></div>`;
  app.querySelector('.skip').addEventListener('click',event => {event.preventDefault(); app.querySelector('main').focus();});
  app.querySelector('[data-refresh-page]').addEventListener('click',async event => {
    const button = event.currentTarget;
    const label = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<span class="silembur-spinner small" aria-hidden="true"></span><span>Memuat…</span>`;
    try {
      await refreshNavigationManually();
      navigationViewUpdate={sequence:ui.sequence,route:ui.route};
      await renderPendingNavigationSnapshot();
    } catch(error) {showNotice(error.message||'Refresh gagal. Data sebelumnya masih tersedia.');}
    finally {button.disabled = false;button.innerHTML = label;}
  });
  app.querySelector('[data-return-portal]')?.addEventListener('click',async () => {
    if (!await confirmation('Kembali ke Portal?','Anda akan meninggalkan halaman SILEMBUR. Sesi Portal tetap aktif.','Kembali ke Portal')) return;
    if(!await permitLeaveDraft())return;
    ui.draftGuard=null;
    await cacheQueue;
    navigateTop(ui.portalLoginUrl);
  });
  const logout = app.querySelector('[data-logout]');
  logout.addEventListener('click',async () => {
    if(!await permitLeaveDraft())return;
    ui.draftGuard=null;
    logout.disabled = true;
    try {
      if (typeof clearSilemburPageCache === 'function') await clearSilemburPageCache();
      await rpcCall('auth.logout');
      clearSession();
      loginScreen('Anda telah keluar dari SILEMBUR.',ui.portalLoginUrl);
    } catch (error) {showNotice(error.message);}
    finally {logout.disabled = false;}
  });
  const profile = app.querySelector('.profile-menu');
  profile.addEventListener('keydown',event => {
    if (event.key === 'Escape' && profile.open) {profile.open = false;profile.querySelector('summary')?.focus();}
  });
  upgradeVisualShell(route);
  bindSilemburNotices();
  if (typeof window !== 'undefined') window.SilemburTheme?.sync(app);
}

document.addEventListener('pointerdown',event => {
  const profile = app.querySelector('.profile-menu[open]');
  if (profile && !profile.contains(event.target)) profile.open = false;
});


app.addEventListener('click', event => {
  const action = event.target.closest('[data-route]');
  if(!action)return;
  if(action.dataset.id&&['history','records','personal'].includes(action.dataset.route)){
    openVisualDetail(app.querySelector('#page'),action.dataset.route,action);return;
  }
  const detail=action.closest('.visual-detail-dialog');
  if(detail?.open&&action.dataset.route==='request')detail.close();
  go(action.dataset.route, action.dataset.id ? {id:action.dataset.id} : {});
});

async function permitLeaveDraft(){
  const guard=ui.draftGuard;
  if(!guard?.form.isConnected||!guard.dirty())return true;
  if(guard.form.getAttribute('aria-busy')==='true'){showNotice('Tunggu sampai proses penyimpanan selesai.');return false;}
  return confirmation('Tinggalkan pengajuan?','Perubahan yang belum disimpan akan hilang.','Tinggalkan','danger');
}
window.addEventListener('beforeunload',event=>{if(ui.draftGuard?.form.isConnected&&ui.draftGuard.dirty()){event.preventDefault();event.returnValue='';}});

async function go(route, params = {}, options = {}) {
  if (!ui.identity) return;
  if(!await permitLeaveDraft())return;
  ui.draftGuard=null;
  if (!['dashboard', ...personalRoutes, ...roleRoutes[ui.identity.role]].includes(route)) route = 'dashboard';
  const pageStarted = performance.now();
  let pageLoadFailed = false;
  const epoch = ++ui.sequence;
  const rebuild = route !== ui.route || !app.querySelector('#page');
  ui.route = route; ui.params = params;
  if(options.processStatus !== undefined) ui.filters.set(route,{...localSubmissionListDefaults,status:options.processStatus});
  if(options.notificationReportId)ui.filters.delete('report');
  const instant=navigationInstantRoute(route,params);
  if (rebuild) shell(route);
  else app.querySelector('.profile-menu')?.removeAttribute('open');
  const root = app.querySelector('#page');
  root.setAttribute('aria-busy','true');
  const preserveContent = options.preserveContent === true && root.querySelector('.screen-footer');
  root.querySelector('[data-route-progress]')?.remove();
  if (!instant && !options.silent && preserveContent) {
    root.insertAdjacentHTML('afterbegin','<p class="muted" role="status" data-route-progress><span class="flow-spinner" aria-hidden="true"></span> Memperbarui data…</p>');
  } else if(!instant && !options.silent) {
    root.innerHTML = `${heading(titles[route])}<section class="panel loading-block" role="status"><p class="inline-loading"><span class="silembur-spinner small" aria-hidden="true"></span>Sedang memuat data…</p><span class="skeleton"></span><span class="skeleton" style="width:70%"></span></section>`;
  }
  ui.pageLoadTiming = {route,status:'loading',browserMs:0};
  renderRpcMonitor();
  if (!options.keepScroll) scrollTo(0,0);
  try {
    const menuError=navigationPageError(route,params);
    const page=menuError ? {html:heading(titles[route])+errorHtml(menuError)+'<p class="retry-row"><button type="button" class="button" data-retry-navigation>Refresh</button></p>',
      bind(root){root.querySelector('[data-retry-navigation]').addEventListener('click',()=>app.querySelector('[data-refresh-page]').click());}} : await pages[route](params);
    if (epoch !== ui.sequence) return;
    root.innerHTML = `${page.html}<footer class="screen-footer" hidden></footer>`;
    page.bind?.(root);
    syncLocalProcessStrip(route,options.processStage,page.processRecord);
    enhanceVisualPanels(root);
    animateLocalDashboard(root,options.animateKpis===true);
    if(options.notificationReportId) {
      const match=[...root.querySelectorAll('[data-report-group]')].find(node=>node.dataset.reportGroup===options.notificationReportId);
      if(match){const row=match.closest('tr')||match;row.setAttribute('data-notification-highlight','');row.scrollIntoView({block:'center'});match.querySelector('button:not(:disabled)')?.focus({preventScroll:true});}
    }
    document.querySelector('#live').textContent = `${titles[route]} dimuat`;
  } catch (error) {
    if (epoch !== ui.sequence) return;
    pageLoadFailed = true;
    if (preserveContent) {
      root.querySelector('[data-route-progress]')?.remove();
      root.insertAdjacentHTML('afterbegin',`${errorHtml(error)}<p class="muted">Tampilan sebelumnya masih tersedia.</p><p class="retry-row"><button type="button" class="button" data-retry>Coba lagi</button></p>`);
    } else {
      root.innerHTML = `${heading(titles[route])}${errorHtml(error)}<p class="retry-row"><button type="button" class="button" data-retry>Coba lagi</button></p>`;
    }
    root.querySelector('[data-retry]').addEventListener('click', () => go(route, params));
  } finally {
    if (epoch === ui.sequence) {
      root.removeAttribute('aria-busy');
      if (options.focusSelector) root.querySelector(options.focusSelector)?.focus({preventScroll:true});
      else if (!options.keepScroll) root.querySelector('h1')?.focus({preventScroll:true});
      if (document.querySelector('#rpc-monitor') && !document.hidden && typeof requestAnimationFrame === 'function') {
        await new Promise(resolve => {
          let settled = false;
          const finish = () => { if (settled) return; settled = true; clearTimeout(fallback); resolve(); };
          const fallback = setTimeout(finish,250);
          requestAnimationFrame(() => requestAnimationFrame(finish));
        });
      }
      if (epoch === ui.sequence) {
        ui.pageLoadTiming = {route,status:pageLoadFailed ? 'error' : 'done',browserMs:Math.max(0,performance.now() - pageStarted)};
        renderRpcMonitor();
      }
    }
  }
}

function upgradeVisualShell(route) {
  const header = app.querySelector('.topbar');
  const menu = header.querySelector('.menu-trigger');
  const brandButton = document.createElement('button');
  brandButton.className = 'visual-brand';
  brandButton.type = 'button';
  brandButton.dataset.route = 'dashboard';
  brandButton.innerHTML = brand();
  brandButton.setAttribute('aria-label', 'Dashboard SILEMBUR');
  const group = document.createElement('div');
  group.className = 'visual-header-brand';
  if (menu) group.append(menu);
  group.append(brandButton);
  header.prepend(group);
  header.querySelector('.breadcrumb').hidden = true;

  const allowed = new Set(['dashboard', ...personalRoutes, ...roleRoutes[ui.identity.role]]);
  const revised = typeof mainRoutes !== 'undefined';
  const official = ui.identity.role !== 'PEGAWAI';
  const choices = [
    ['dashboard','Dasbor'],
    [official && revised ? 'records' : 'history','Pengajuan'],
    ...(official && !revised ? [[ui.identity.role === 'ADMIN' ? 'verification' : 'approval','Persetujuan']] : []),
    ['spkl','SPKL'],
    ['report','Laporan']
  ].filter(([id]) => allowed.has(id));
  const active = typeof navigationActiveRoute === 'function' ? navigationActiveRoute(route) : route;
  const current = active === 'request' || active === 'personal' ? 'history' : active === 'reportArchive' && !official ? 'report' : active;
  const nav = document.createElement('nav');
  nav.className = 'visual-header-nav';
  nav.setAttribute('aria-label','Menu SILEMBUR');
  nav.innerHTML = choices.map(([id,label]) => `<button type="button" class="visual-nav-link" data-route="${id}"${id === current ? ' aria-current="page"' : ''}>${icon(navIcons[id],15)}<span>${label}</span></button>`).join('');
  header.insertBefore(nav,header.querySelector('.top-tools'));
  header.classList.add('visual-header');
  updateVisualHeader();
  animateNavSelection(nav);
}

function updateVisualHeader() {
  const header = app.querySelector('.visual-header');
  if (header) header.classList.toggle('condensed',window.scrollY > 42);
}
if (typeof window !== 'undefined') window.addEventListener?.('scroll',updateVisualHeader,{passive:true});

function visualMetric(label,value,symbol,tone,note = '') {
  return `<article class="visual-kpi ${tone}"><span class="visual-kpi-icon">${icon(symbol,21)}</span><div><span>${esc(label)}</span>${note ? `<small>${esc(note)}</small>` : ''}</div><strong>${esc(value)}</strong></article>`;
}

let visualMonthlyChoice = 'pegawai';
function visualMonthlyChart(months,year,unit) {
  if (!Array.isArray(months) || months.length !== 12) return '<p class="visual-empty">Data bulanan tersedia setelah pembaruan backend.</p>';
  const labels = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const peak = Math.max(1,...months);
  return `<div class="visual-chart-meta">${esc(unit === 'pegawai' ? 'Pegawai unik' : 'Kegiatan unik')} disetujui · ${esc(year)}</div><div class="visual-month-chart" data-unit="${esc(unit)}" role="group" aria-label="Jumlah ${esc(unit)} lembur per bulan tahun ${esc(year)}">${months.map((count,index) => `<div class="visual-month" tabindex="0" aria-label="${labels[index]}: ${number.format(count)} ${esc(unit)}" title="${labels[index]}: ${number.format(count)} ${esc(unit)}"><div class="visual-month-track"><span style="height:100%;transform:scaleY(${Math.max(0,count/peak)})"></span></div><small>${labels[index]}</small><span class="visual-chart-value">${number.format(count)} ${esc(unit)}</span></div>`).join('')}</div>`;
}

function visualMonthlySwitcher(data,year) {
  const unit = visualMonthlyChoice;
  const values = unit === 'pegawai' ? data.monthlyEmployeeCounts : data.monthlyActivityCounts;
  return `<div data-visual-monthly><div class="visual-monthly-toggle" role="group" aria-label="Jenis grafik lembur bulanan">${[['pegawai','Pegawai'],['kegiatan','Kegiatan']].map(([key,label])=>`<button type="button" class="button small" data-visual-monthly-choice="${key}" aria-pressed="${unit === key}" aria-label="${label} lembur per bulan">${label}</button>`).join('')}</div><div data-visual-monthly-chart>${visualMonthlyChart(values,year,unit)}</div></div>`;
}

function bindVisualMonthly(root,data,year) {
  root.addEventListener('click',event => {
    const button = event.target.closest('[data-visual-monthly-choice]');
    if (!button || button.dataset.visualMonthlyChoice === visualMonthlyChoice) return;
    const toggle=button.closest('.visual-monthly-toggle'),previous=selectedRect(toggle,toggle.querySelector('[aria-pressed=true]'));
    visualMonthlyChoice = button.dataset.visualMonthlyChoice;
    const values = visualMonthlyChoice === 'pegawai' ? data.monthlyEmployeeCounts : data.monthlyActivityCounts;
    const panel = button.closest('[data-visual-monthly]');
    for (const choice of panel.querySelectorAll('[data-visual-monthly-choice]')) choice.setAttribute('aria-pressed',String(choice === button));
    slideLocalSelection(toggle,button,previous);
    const chart=panel.querySelector('.visual-month-chart');
    if(!chart||!Array.isArray(values)){panel.querySelector('[data-visual-monthly-chart]').innerHTML=visualMonthlyChart(values,year,visualMonthlyChoice);return;}
    chart.dataset.unit=visualMonthlyChoice;chart.setAttribute('aria-label','Jumlah '+visualMonthlyChoice+' lembur per bulan tahun '+year);
    panel.querySelector('.visual-chart-meta').textContent=(visualMonthlyChoice==='pegawai'?'Pegawai unik':'Kegiatan unik')+' disetujui · '+year;
    const peak=Math.max(1,...values);[...chart.querySelectorAll('.visual-month')].forEach((month,index)=>{const label=number.format(values[index])+' '+visualMonthlyChoice;month.querySelector('.visual-month-track span').style.transform='scaleY('+values[index]/peak+')';month.querySelector('.visual-chart-value').textContent=label;month.setAttribute('aria-label',month.querySelector('small').textContent+': '+label);month.title=month.getAttribute('aria-label');});
  });
}

function visualTeamChart(teams) {
  if (!Array.isArray(teams)) return '<p class="visual-empty">Data per tim tersedia setelah pembaruan backend.</p>';
  if (!teams.length) return '<p class="visual-empty">Belum ada jam disetujui pada bulan ini.</p>';
  const peak = Math.max(1,...teams.map(row => row.minutes));
  return `<div class="visual-team-chart">${teams.map(row => `<div title="${esc(row.name)}: ${number.format(row.minutes/60)} jam"><span>${esc(row.name)}</span><div class="visual-team-track" aria-hidden="true"><i style="width:${row.minutes / peak * 100}%"></i></div><strong>${number.format(row.minutes/60)} jam</strong></div>`).join('')}</div>`;
}

function visualStatusChart(stats) {
  if (!stats) return '<p class="visual-empty">Status lengkap tersedia setelah pembaruan backend.</p>';
  const rows = [['Menunggu',stats.pending,'#d2a04e','pending'],['Disetujui',stats.approved,'#31815c','approved'],['Ditolak',stats.rejected,'#ad4653','rejected'],['Lainnya',stats.other,'#829bad','other']];
  let cursor = 0;
  const stops = rows.map(([,count,color]) => {
    const start = cursor;
    cursor += stats.total ? count / stats.total * 100 : 0;
    return `${color} ${start}% ${cursor}%`;
  });
  return `<div class="visual-status-chart"><div class="visual-donut" style="--segments:${stats.total ? `conic-gradient(${stops.join(',')})` : '#e0e8f0'}" role="img" aria-label="${stats.total} pengajuan"><div><strong data-visual-donut-count>${number.format(stats.total)}</strong><small data-visual-donut-label>Pengajuan</small></div></div><div class="visual-status-legend">${rows.map(([label,count,color,key]) => `<button type="button" data-visual-status="${key}" data-count-value="${count}" data-label="${label}" aria-pressed="false"><i style="background:${color}"></i><span>${label}</span><strong>${number.format(count)}</strong></button>`).join('')}</div></div>`;
}

function visualReportProgress(data) {
  if (!data.reportCounts) return `<p class="visual-empty">${number.format(data.reportsDue)} rincian memerlukan laporan.</p>`;
  const {submitted,remaining} = data.reportCounts;
  const total = submitted + remaining;
  return `<div class="visual-report-progress">${[['Terkirim',submitted,'complete'],['Belum terkirim',remaining,'incomplete']].map(([label,count,tone]) => `<div><span>${label}</span><div class="visual-report-track"><i class="${tone}" style="width:${total ? 100*count/total : 0}%"></i></div><strong>${number.format(count)}</strong></div>`).join('')}</div>`;
}

function visualRequestGroup(status) {
  if (['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED'].includes(status)) return 'pending';
  if (['APPROVED','PARTIALLY_APPROVED'].includes(status)) return 'approved';
  return status === 'REJECTED' ? 'rejected' : 'other';
}

function visualRegister(items,route) {
  const filters = [['all','Semua'],['pending','Menunggu'],['approved','Disetujui'],['rejected','Ditolak']];
  const detail = row => `<button type="button" class="button small" data-visual-detail data-id="${esc(row.submissionId)}" aria-label="Detail ${esc(row.judul)}">Detail</button>`;
  return `<div data-visual-register><div class="visual-register-toolbar"><div class="visual-register-filters" role="group" aria-label="Status pengajuan">${filters.map(([key,label]) => `<button type="button" class="button small" data-visual-filter="${key}" aria-pressed="${key === 'all'}">${label}</button>`).join('')}</div><input class="visual-register-search" type="search" aria-label="Cari pengajuan terbaru" placeholder="Cari pengajuan…"></div>${queueTable(items,route,'Belum ada pengajuan','','',detail)}<p data-visual-no-results class="visual-empty" hidden>Tidak ada pengajuan terbaru yang cocok.</p><div class="visual-register-foot" data-visual-count aria-live="polite">${number.format(items.length)} pengajuan terbaru</div></div>`;
}

async function openVisualDetail(root,route,trigger) {
  if (root.querySelector('.visual-detail-dialog')) return;
  const id=trigger.dataset.id;
  const account=pagesActiveReadAccount();
  const key=pagesReadKey(account,'submission.form',{submissionId:id,detailOnly:true});
  const cached=localDetailSnapshot.has(id) || pagesReadCache.get(key)?.ready;
  const dialog=document.createElement('dialog');
  dialog.className='visual-detail-dialog tool-dialog';
  dialog.setAttribute('aria-labelledby','visual-detail-title');
  dialog.innerHTML=`<header class="visual-detail-head"><div><h2 id="visual-detail-title">Detail pengajuan</h2><div data-detail-status hidden></div></div>
    <button type="button" class="button small" data-visual-close aria-label="Tutup detail">${icon('x',16)} Tutup</button></header>
    <div class="visual-detail-content"></div>`;
  root.append(dialog);
  const dirtyGuard=guardModal(dialog);
  dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus({preventScroll:true});},{once:true});
  const sequence=ui.sequence;
  const body=dialog.querySelector('.visual-detail-content');
  const current=()=>dialog.open && dialog.isConnected && sequence===ui.sequence && account===pagesActiveReadAccount();
  const load=async(showStatus)=>{
    if(showStatus) {
      body.setAttribute('aria-busy','true');
      body.innerHTML='<p class="inline-loading local-detail-progress" role="status"><span class="silembur-spinner small" aria-hidden="true"></span> Memuat rincian…</p>';
    }
    try {
      const page=await requestDetailPage(route,id,{modal:true,refresh:async()=>{
        if(dialog.open)dialog.close();
        if(['dashboard','history','records','personal'].includes(ui.route))await go(ui.route,ui.params,{keepScroll:true,preserveContent:true});
      }});
      if(!current())return;
      const status=dialog.querySelector('[data-detail-status]');
      status.innerHTML=badge(page.processRecord.locked ? 'LOCKED' : page.processRecord.status);
      status.hidden=false;
      body.innerHTML=page.html;
      page.bind?.(body);
      dirtyGuard.capture();
    } catch(error) {
      if(!current())return;
      body.innerHTML=errorHtml(error)+'<p class="retry-row"><button type="button" class="button" data-retry-detail>Coba lagi</button></p>';
      body.querySelector('[data-retry-detail]').addEventListener('click',()=>load(true),{once:true});
    } finally {
      if(current())body.removeAttribute('aria-busy');
    }
  };
  dialog.showModal();
  const disk=!cached && pagesReadIndex.get(key)?.stale===false ? await loadDiskEntry(key) : null;
  if (current()) await load(!cached && !disk);
}


function bindVisualRegister(root,items,route) {
  const register = root.querySelector('[data-visual-register]');
  if (!register) return;
  const byId = new Map(items.map(item => [item.submissionId,item]));
  const search = register.querySelector('.visual-register-search');
  const sync = key => {
    const query = search.value.trim().toLocaleLowerCase('id-ID');
    let count = 0;
    for (const row of register.querySelectorAll('tbody tr')) {
      const item = byId.get(row.querySelector('[data-id]')?.dataset.id);
      row.hidden = !item || (key !== 'all' && key !== visualRequestGroup(item.status)) || !row.textContent.toLocaleLowerCase('id-ID').includes(query);
      if (!row.hidden) count++;
    }
    register.querySelector('[data-visual-no-results]').hidden = count > 0 || items.length === 0;
    register.querySelector('[data-visual-count]').textContent = `${number.format(count)} dari ${number.format(items.length)} pengajuan terbaru`;
    for (const button of register.querySelectorAll('[data-visual-filter]')) button.setAttribute('aria-pressed',String(button.dataset.visualFilter === key));
    for (const button of root.querySelectorAll('[data-visual-status]')) button.setAttribute('aria-pressed',String(button.dataset.visualStatus === key));
  };
  let current = 'all';
  register.addEventListener('click',event => {
    const detail = event.target.closest('[data-visual-detail]');
    if (detail) { openVisualDetail(root,route,detail); return; }
    const button = event.target.closest('[data-visual-filter]');
    if (button) { current = button.dataset.visualFilter; sync(current); }
  });
  search.addEventListener('input',() => sync(current));
  for (const button of root.querySelectorAll('[data-visual-status]')) {
    const donut = button.closest('.visual-status-chart');
    const count = donut.querySelector('[data-visual-donut-count]');
    const label = donut.querySelector('[data-visual-donut-label]');
    const total = count.textContent;
    const reveal = () => { count.textContent = number.format(Number(button.dataset.countValue)); label.textContent = button.dataset.label; };
    const reset = () => { count.textContent = total; label.textContent = 'Pengajuan'; };
    button.addEventListener('pointerenter',reveal); button.addEventListener('pointerleave',reset);
    button.addEventListener('focus',reveal); button.addEventListener('blur',reset);
    button.addEventListener('click',() => { current = current === button.dataset.visualStatus ? 'all' : button.dataset.visualStatus; sync(current); });
  }
}

function visualQueueCards(queue,route) {
  if (!queue.length) return '<p class="visual-empty">Tidak ada pengajuan menunggu keputusan.</p>';
  return queue.slice(0,5).map(row => `<div class="visual-task visual-queue-item"><span class="visual-task-icon">${icon('clock')}</span><div><strong>${esc(row.judul)}</strong><small>${esc(teamName(row.teamId))} · ${dateLabel(row.updatedAt)}</small>${badge(row.status)}</div>${routeButton(route,'Buka','small primary',row.submissionId)}</div>`).join('');
}

function visualDashboard(data,position,f) {
  const personal = ui.identity.role === 'PEGAWAI';
  const revised = typeof mainRoutes !== 'undefined';
  const route = personal ? 'history' : revised ? 'records' : ui.identity.role === 'ADMIN' ? 'verification' : 'approval';
  const stats = data.requestStats;
  const metric = value => value == null ? '—' : number.format(value);
  const toolbar = `<form class="controls compact-period" data-filter>${dashboardPeriodFields(data,f)}<button class="button" type="submit">Terapkan</button>${personal ? routeButton('request',icon('plus')+' Pengajuan baru','primary') : routeButton(route,'Buka pengajuan','primary')}</form>`;
  const head = heading('Ringkasan lembur','Pengajuan, keputusan, laporan & SPKL · '+dashboardPeriodLabel(f),toolbar);
  const kpis = [visualMetric('Pengajuan',metric(stats?.total),'file','total'),visualMetric('Menunggu keputusan',metric(data.pending),'clock','waiting'),visualMetric('Disetujui',metric(stats?.approved),'check','approved'),visualMetric('Laporan belum terkirim',metric(data.reportCounts?.remaining ?? data.reportsDue),'file','report'),visualMetric('Laporan Terkirim',metric(data.reportCounts?.submitted),'check','done')].join('');
  const tableRows=new Map((navigationCached('submission.list',{all:true})?.items || []).map(row=>[row.submissionId,row]));
  const items = (data.recent ?? data.queue).map(row=>tableRows.get(row.submissionId) ?? row);
  const register = section('Daftar Pengajuan',visualRegister(items,route),routeButton(route,'Lihat semua','small quiet'));
  const task = personal ? section('Tindak lanjut laporan',`<div class="visual-task"><span class="visual-task-icon">${icon('file')}</span><div><strong>${metric(data.reportsDue)} laporan perlu dilengkapi</strong><small>Buka laporan hasil pekerjaan Anda.</small></div>${routeButton('report','Buka laporan','small primary')}</div>`) : section('Antrean keputusan',visualQueueCards(data.queue,route),routeButton(route,'Lihat semua','small quiet'));
  let budget;
  if (personal) {
    budget = section('Estimasi netto pribadi',`<strong class="visual-money">${amount(data.net)}</strong>`);
  } else {
    const ready = position && !position.error;
    const figures = ready ? `<div class="visual-budget-values"><div><small>Pagu tahunan</small><strong>${amount(position.paguGross)}</strong></div><div><small>Total disetujui</small><strong>${amount(position.committedGross)}</strong></div><div><small>Sisa pagu</small><strong>${amount(position.remaining)}</strong></div></div>${budgetBar(position)}` : position?.scheduled ? `<p class="muted">Pagu TA ${esc(position.scheduled.year)} mulai berlaku ${dateLabel(position.scheduled.date)} WITA.</p>` : errorHtml(position?.error || {});
    const actions = revised ? revisedDashboardActions(ui.identity.role,f.year&&f.month?f.year+'-'+f.month:'') : routeButton('budget','Detail anggaran','small');
    budget = section('Posisi pagu satker',figures+actions);
  }
  const year = f.year || 'Semua tahun';
  const chart = section('Lembur per bulan',visualMonthlySwitcher(data,year));
  return {html:head+`<div class="visual-dashboard compact-dashboard"><div class="visual-kpis">${kpis}</div><div class="visual-dashboard-grid"><div class="visual-dashboard-main">${register}${reportMonitorPanel(data.reportMonitor)}</div><div class="visual-dashboard-side">${chart}${task}${budget}${section('SPKL',`<div class="visual-task"><span class="visual-task-icon">${icon('file')}</span><div><strong>Surat perintah kerja lembur</strong><small>Dokumen persetujuan yang tersedia.</small></div>${routeButton('spkl','Arsip','small')}</div>`)}</div></div></div>`,bind(root) { bindFilter(root,'dashboard'); bindVisualRegister(root,items,route); bindVisualMonthly(root,data,year); }};
}

function enhanceVisualPanels(root) {
  if (root.dataset.view !== 'dashboard') return;
  for (const panel of root.querySelectorAll('section.panel')) {
    const header = panel.querySelector(':scope > .panel-head');
    const body = panel.querySelector(':scope > .panel-body');
    const title = header?.querySelector('h2')?.textContent;
    if (!title || !body) continue;
    const controls = document.createElement('div');
    controls.className = 'visual-panel-tools';
    for (const action of Array.from(header.children).filter(node => node.tagName !== 'H2')) controls.append(action);
    const collapse = document.createElement('button');
    collapse.type = 'button'; collapse.className = 'visual-panel-tool'; collapse.textContent = '−'; collapse.setAttribute('aria-label','Ciutkan '+title); collapse.setAttribute('aria-expanded','true');
    let expandedDialog=null;
    collapse.addEventListener('click',() => {
      if(expandedDialog?.open){closeLocalDialog(expandedDialog);return;}
      body.hidden = !body.hidden;
      collapse.textContent = body.hidden ? '+' : '−';
      collapse.setAttribute('aria-expanded',String(!body.hidden));
      collapse.setAttribute('aria-label',(body.hidden ? 'Buka ' : 'Ciutkan ')+title);
    });
    const expand = document.createElement('button');
    expand.type = 'button'; expand.className = 'visual-panel-tool'; expand.textContent = '⤢'; expand.setAttribute('aria-label','Perbesar '+title);
    expand.addEventListener('click',() => {
      if (body.hidden) collapse.click();
      const from=panel.getBoundingClientRect();
      const marker = document.createComment('Panel asal');
      panel.before(marker);
      const dialog = document.createElement('dialog');
      dialog.className = 'visual-panel-dialog'; dialog.setAttribute('aria-label',title);
      expandedDialog=dialog;
      dialog.append(panel); root.append(dialog);
      expand.hidden=true;collapse.textContent='×';collapse.setAttribute('aria-label','Tutup '+title);collapse.removeAttribute('aria-expanded');
      dialog.addEventListener('click',event => { if (event.target === dialog) closeLocalDialog(dialog); });
      dialog.addEventListener('cancel',event=>{event.preventDefault();closeLocalDialog(dialog);});
      dialog.addEventListener('close',() => {
        if (marker.isConnected) marker.replaceWith(panel);
        expandedDialog=null;collapse.textContent='−';collapse.setAttribute('aria-label','Ciutkan '+title);collapse.setAttribute('aria-expanded','true');
        expand.hidden = false; dialog.remove(); expand.focus();
      },{once:true});
      dialog.showModal();animateExpandedPanel(dialog,from);collapse.focus();
    });
    controls.append(collapse,expand); header.append(controls);
  }
}

function bindFilter(root, route, params = {}, defaults = null) {
  root.querySelector('[data-filter]')?.addEventListener('submit', async event => {
    event.preventDefault();
    Object.assign(ui.filters.get(route), formValues(event.currentTarget), {page:1});
    const submit = event.submitter || event.currentTarget.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    try {
      await go(route,params,{keepScroll:true,preserveContent:true,focusSelector:'[data-filter] button[type="submit"]'});
    } finally {
      if (submit?.isConnected) submit.disabled = false;
    }
  });
  if (!defaults) return;
  root.querySelectorAll('[data-clear-filter]').forEach(button => button.addEventListener('click',async () => {
    ui.filters.set(route,{...defaults});
    button.disabled = true;
    try { await go(route,params,{keepScroll:true,preserveContent:true,focusSelector:'[data-filter] button[type="submit"]'}); }
    finally { if (button.isConnected) button.disabled = false; }
  }));
}
function filterForm(body, action = '', reset = '') { return `<form class="controls ui-filter" data-filter>${body}<button class="button" type="submit">Terapkan</button>${reset}${action ? `<div class="portal-filter-action">${action}</div>` : ''}</form>`; }
function routeSwitch(label, options, current) {
  return `<div class="route-switch" role="group" aria-label="${esc(label)}">${options.map(([route,text]) =>
    `<button type="button" class="button${route === current ? ' primary' : ''}" data-route="${route}" aria-pressed="${route === current}">${text}</button>`).join('')}</div>`;
}
function monthField(value, required = true) { return field('Bulan pelaksanaan', input('period', value, `type="month"${required ? ' required' : ''}`)); }
function monthContext(value) {
  const time = Date.parse(`${value}-01T00:00:00Z`);
  return Number.isFinite(time) ? new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Makassar'}).format(time) : value;
}
function contextNote(items) {
  return items.length ? `<p class="muted" role="status" aria-live="polite">Konteks data · ${items.map(esc).join(' · ')}</p>` : '';
}
function metricUi(label, value, iconName, tone = '', note = '') {
  const variant = ['green','orange'].includes(tone) ? tone : 'blue';
  return `<article class="metric summary-metric tone-${variant}"><div class="metric-label"><span>${label}</span><span class="tile" aria-hidden="true">${icon(iconName)}</span></div>
    <strong class="metric-amount">${value}</strong>${note ? `<small>${note}</small>` : ''}</article>`;
}
function queueTable(items, route, description = 'Belum ada pengajuan', emptyDescription = '', emptyAction = '', detailAction = null) {
  const actionText = route === 'verification' ? 'Periksa' : route === 'approval' ? 'Putuskan' : route === 'decisions' ? 'Lihat keputusan' : 'Lihat pengajuan';
  return table(['Pengajuan','Tim',...(detailAction?['Tanggal Pengajuan','Tanggal Lembur']:['Diperbarui']),'Status','Aksi'], items.map(row => [
    `<strong>${esc(row.judul)}</strong>`, esc(teamName(row.teamId)),
    ...(detailAction ? [row.submittedAt ? '<span data-sort-value="'+esc(row.submittedAt)+'">'+dateLabel(row.submittedAt)+'</span>' : '—',overtimeDateRange(row)] : [dateLabel(row.updatedAt)]),
    badge(row.status), detailAction ? detailAction(row) : routeButton(route, actionText, 'small', row.submissionId, `${actionText} ${row.judul} · ${statusNames[row.status] ?? row.status}`)
  ]), 'Daftar pengajuan', description,emptyDescription,emptyAction);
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
    <div class="split muted"><span>Posisi ${dateLabel(position.asOf)}</span><span>TA ${esc(position.fiscalYear)}</span></div></div>`;
}
function trendChart(entries) {
  if (!entries.length) return blank('Belum ada komitmen pada periode ini');
  const peak = Math.max(1, ...entries.map(row => row.gross));
  return `<div class="trend-rows">${entries.map(row => `<div><time datetime="${esc(row.date)}">${dateLabel(row.date)}</time>
    <div class="progress" aria-hidden="true"><span style="width:${row.gross / peak * 100}%"></span></div><strong>${amount(row.gross)}</strong></div>`).join('')}</div>`;
}
async function dashboardPage(){
    const f=filters('dashboard',{month:'',year:''});
    const state=ui.initialDashboard || await rpcCall('ui.bootstrap');
    ui.initialDashboard=null;ui.identity=state.identity;ui.budgetEditor=state.budgetEditor;
    const data=dashboardFilteredData(state.dashboard,f);
    return visualDashboard(data,state.position,f);
  }
  async function listPage(route, params) {
  if (params.id) return requestDetailPage(route,params.id);
  const defaults=localSubmissionListDefaults;
  const f=filters(route,defaults);
  const all=await rpcCall('submission.list',{all:true});
  const statuses=['PENDING','DRAFT','SUBMITTED','ADMIN_REVIEW','KPA_REVIEW','REVISION_REQUIRED','APPROVED','PARTIALLY_APPROVED','REJECTED'];
  const employeeScope=ui.identity.role==='PEGAWAI';
  const action=employeeScope||ui.identity.role==='ADMIN'?routeButton('request',icon('plus')+' Pengajuan baru','primary'):'';
  const description=employeeScope?'Pengajuan yang Anda buat atau melibatkan Anda.':'Daftar pengajuan sesuai akses Anda.';
  const filter=filterForm(monthField(f.period,false)+field('Cari pengajuan',input('query',f.query,'type="search" maxlength="150" placeholder="Judul atau ID"'))+
    field('Status','<select name="status">'+option('','Semua status',f.status)+statuses.map(value=>option(value,statusNames[value],f.status)).join('')+'</select>'),'',
    '<button class="button quiet" type="button" data-clear-filter>Hapus filter</button>');
  const sortValues=[row=>row.judul,row=>teamName(row.teamId),row=>row.submittedAt || '',row=>row.overtimeDates?.[0] || '',row=>statusNames[row.status]||row.status];
  const collator=new Intl.Collator('id-ID',{numeric:true,sensitivity:'base'});
  function activeFilters(){return [f.period?'Bulan · '+monthContext(f.period):'',f.query.trim()?'Pencarian · “'+f.query.trim()+'”':'',f.status?'Status · '+(statusNames[f.status]||f.status):''].filter(Boolean);}
  function rowsHtml(){
    const query=f.query.trim().toLowerCase();
    const items=all.items.filter(row=>(!f.status||(f.status==='PENDING'?localPendingDecisions.has(row.status):row.status===f.status))&&(!f.period||row.executionMonths.includes(f.period))&&(!query||[row.judul,row.submissionId].some(value=>String(value).toLowerCase().includes(query))));
    const value=sortValues[f.sortIndex];
    if(value)items.sort((a,b)=>{const x=value(a),y=value(b),compare=typeof x==='number'&&typeof y==='number'?x-y:collator.compare(String(x),String(y));return f.sortDirection==='ascending'?compare:-compare;});
    const pageSize=20,pages=Math.max(1,Math.ceil(items.length/pageSize)); f.page=Math.min(Math.max(1,f.page),pages);
    const shown=items.slice((f.page-1)*pageSize,f.page*pageSize);
    const detail=row=>'<button type="button" class="button small" data-visual-detail data-id="'+esc(row.submissionId)+'" aria-label="Lihat pengajuan '+esc(row.judul)+'">Lihat pengajuan</button>';
    return queueTable(shown,route,activeFilters().length?'Tidak ada hasil yang cocok':'Belum ada pengajuan',activeFilters().length?'Ubah kriteria pencarian atau hapus filter.':description,'',detail)+
      '<nav class="split pagination" aria-label="Navigasi halaman" tabindex="-1"><span aria-live="polite">Halaman '+f.page+' dari '+pages+' · '+items.length+' data</span><div class="controls">'+
      (f.page>1?'<button type="button" class="button small" data-page="-1">Sebelumnya</button>':'')+(f.page<pages?'<button type="button" class="button small" data-page="1">Berikutnya</button>':'')+'</div></nav>';
  }
  return {html:heading(employeeScope?'Pengajuan & jadwal saya':titles[route],description,action)+'<div class="stack">'+filter+'<p class="muted" role="status" data-filter-context></p>'+section(titles[route],'<div data-submission-list>'+rowsHtml()+'</div>')+'</div>',bind(root){
    const list=root.querySelector('[data-submission-list]'),form=root.querySelector('[data-filter]'),reset=root.querySelector('[data-clear-filter]');
    function sync(){const active=activeFilters();reset.hidden=!active.length;const context=root.querySelector('[data-filter-context]');context.hidden=!active.length;context.textContent='Filter aktif · '+active.join(' · ');const sort=list.querySelector('[data-table-sort="'+f.sortIndex+'"]');if(sort){sort.dataset.sortDirection=f.sortDirection;sort.closest('th').setAttribute('aria-sort',f.sortDirection);sort.querySelector('.table-sort-indicator').textContent=f.sortDirection==='ascending'?'↑':'↓';}}
    function render(focus){list.innerHTML=rowsHtml();sync();syncLocalProcessStrip(route);list.classList.remove('local-list-updated');void list.offsetWidth;list.classList.add('local-list-updated');if(focus)list.querySelector(focus)?.focus({preventScroll:true});}
    sync();
    form.addEventListener('submit',event=>{event.preventDefault();Object.assign(f,formValues(form),{page:1});render();});
    reset.addEventListener('click',()=>{Object.assign(f,defaults);form.reset();form.elements.period.value='';form.elements.query.value='';form.elements.status.value='';render();form.elements.query.focus();});
    list.addEventListener('click',event=>{
      const detail=event.target.closest('[data-visual-detail]');if(detail){openVisualDetail(root,route,detail);return;}
      const sort=event.target.closest('[data-table-sort]');if(sort){event.stopPropagation();const col=Number(sort.dataset.tableSort);f.sortDirection=f.sortIndex===col&&f.sortDirection==='ascending'?'descending':'ascending';f.sortIndex=col;f.page=1;render('[data-table-sort="'+col+'"]');return;}
      const pagination=event.target.closest('[data-page]');if(pagination){f.page+=Number(pagination.dataset.page);render('.pagination');}
    });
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
  const source = await rpcCall('master.list',{category:f.category, query:''});
  const query=f.query.trim().toLowerCase();
  const data={...source,rows:source.rows.filter(row=>row.some(value=>String(value??'').toLowerCase().includes(query)))};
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
  const image=(value,label)=>/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(value||'') ?
    `<img src="${esc(value)}" height="80" alt="${esc(label)}" style="max-width:100%;object-fit:contain">` : '<span>Belum tersedia.</span>';
  const html=heading('Profil','Informasi akun dari sesi Anda.')+section('Akun aktif',`<dl class="profile-data"><div><dt>Nama</dt><dd>${esc(ui.identity.name ?? '—')}</dd></div><div><dt>Peran</dt><dd>${esc(roleTitle())}</dd></div><div><dt>Tahun anggaran</dt><dd>${esc(ui.identity.fiscalYear)}</dd></div></dl>`)+
    section('Media profil Portal','<div class="stack"><div><button type="button" class="button" data-profile-media="photo">Lihat foto profil</button><div data-profile-result="photo"></div></div><div><button type="button" class="button" data-profile-media="signature">Lihat tanda tangan saya</button><div data-profile-result="signature"></div></div></div>');
  return {html,bind(root){root.querySelectorAll('[data-profile-media]').forEach(button=>button.addEventListener('click',async()=>{
    const kind=button.dataset.profileMedia,target=root.querySelector('[data-profile-result="'+kind+'"]');
    button.disabled=true;
    try {const media=await rpcCall('profile.media',{kind});target.innerHTML=media.enabled===false?'<p class="muted">Media profil Portal belum tersedia.</p>':image(media[kind],kind==='photo'?'Foto profil':'Tanda tangan saya');}
    catch(error){target.innerHTML=errorHtml(error);}finally{button.disabled=false;}
  }));}};
}

const pages = {dashboard:dashboardPage, request:params => draftPage(params.id), report:reportPage,
  reportArchive:reportArchivePage, profile:profilePage, master:() => masterPage('master'),
  spkl:recordsPage};
for (const route of ['history','personal','records']) pages[route] = params => listPage(route,params);


function exportButton(query,label='Pratinjau',style='small') {
  return `<button type="button" class="button ${style}" data-export="${esc(JSON.stringify(query))}">${label}</button>`;
}

function spklViewButton(row,label='Lihat SPKL') {
  const {approvalId,documentId,number,date,title,decisionVersion,expectedSpklDate} = row;
  return `<button type="button" class="button small" data-spkl="${esc(JSON.stringify({approvalId,documentId,number,date,title,decisionVersion,expectedSpklDate}))}">${esc(label)}</button>`;
}

function spklFilename(row, identity) {
  const safe = value => String(value ?? '').normalize('NFC').replace(/[^\p{L}\p{N}-]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,95);
  const months = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const romans = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
  const issued = /\/([IVX]+)\/(\d{4})$/.exec(row.number || '');
  const index = issued ? romans.indexOf(issued[1]) : -1;
  const time = new Date(row.date);
  const fallback = Number.isFinite(time.getTime()) ? new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'Asia/Makassar'}).formatToParts(time) : [];
  const month = index >= 0 ? months[index] : fallback.find(part => part.type === 'month')?.value || 'Bulan';
  const year = index >= 0 ? issued[2] : fallback.find(part => part.type === 'year')?.value || 'Tahun';
  const person = row.title;
  return `SPKL_${safe(row.number) || 'TanpaNomor-'+safe(row.approvalId)}_${safe(person) || 'SPKL'}_${month}_${year}.pdf`;
}

async function loadSpklPdf(row) {
  const started = performance.now();
  const file = row.documentId
    ? await reuseLocalPdf('spkl:'+row.documentId,()=>rpcCall('document.download',{documentId:row.documentId}))
    : await rpcCall('document.openPdf',{type:'SPKL',approvalId:row.approvalId,printDate:row.printDate,...(row.decisionVersion == null ? {} : {expectedSourceVersion:row.decisionVersion})});
  if (file.mimeType !== 'application/pdf' || !file.base64) throw new Error('Berkas PDF tidak valid.');
  row.documentId = file.documentId || row.documentId;
  const debug = typeof location !== 'undefined' && new URLSearchParams(location.search).get('pdfDebug') === '1';
  return {...file,name:spklFilename(row,ui.identity),title:'Surat Perintah Kerja Lembur',
    ...(debug ? {pdfDebug:true,pdfTiming:{...file.pdfTiming,cacheHit:ui.rpcRecords?.[0]?.cacheHit===true,
      serverMs:ui.rpcRecords?.[0]?.serverMs,
      browserMs:Math.round(performance.now()-started)}} : {})};
}

let sharedPdfPromise;
function loadSharedPdfEngine() {
  if (typeof SilemburPdf !== 'undefined') return Promise.resolve(SilemburPdf);
  if (!sharedPdfPromise) {
    sharedPdfPromise = new Promise((resolve,reject) => {
      const script = document.createElement('script');
      script.src = new URL('pdf-engine.js',location.href).href;
      script.onload = () => typeof SilemburPdf !== 'undefined' ? resolve(SilemburPdf) : reject(new Error('Generator PDF belum tersedia.'));
      script.onerror = () => {script.remove();reject(new Error('Generator PDF belum dapat dimuat. Coba lagi.'));};
      document.head.append(script);
    }).catch(error => {sharedPdfPromise = null;throw error;});
  }
  return sharedPdfPromise;
}

async function loadReportPdf(query) {
  const records = ui.reportPdfPreview?.period === query.period ? ui.reportPdfPreview.records : null;
  if (!records) throw new Error('Buka kembali halaman laporan sebelum pratinjau.');
  const engine = await loadSharedPdfEngine();
  const layout = engine.reportLayout(engine.reportPreviewRows(records),query.period);
  if (!layout) throw new Error('Belum ada rincian laporan yang dapat dipratinjau.');
  const bytes = engine.render('LAPORAN_INDIVIDU',layout);
  const name = (ui.identity.name || 'Pegawai').replace(/[^\p{L}\p{N}-]+/gu,'_');
  return {base64:engine.base64(bytes),mimeType:'application/pdf',name:'Laporan_Lembur_'+name+'_'+query.period+'.pdf',title:'Laporan Kegiatan Lembur'};
}

function waitForSpklViewer(viewer) {
  return new Promise((resolve,reject) => {
    const timer = setTimeout(() => {window.removeEventListener('message',ready);reject(new Error('Penampil PDF tidak dapat dibuka.'));},15000);
    function ready(event) {
      if (event.origin !== location.origin || event.source !== viewer || event.data?.type !== 'silembur-spkl-ready') return;
      clearTimeout(timer); window.removeEventListener('message',ready); resolve();
    }
    window.addEventListener('message',ready);
  });
}

async function openSpklPdf(button) {
  const row = JSON.parse(button.dataset.spkl);
  if(!row.documentId) {
    if(!row.expectedSpklDate){showNotice('Refresh untuk mengambil tanggal SPKL.');return;}
    row.printDate=await requestSpklPrintDate(row.expectedSpklDate);
    if(!row.printDate)return;
  }
  await openA4PdfViewer(button,() => loadSpklPdf(row));
  if (button.isConnected) button.dataset.spkl = JSON.stringify(row);
}

async function openA4PdfViewer(button,load) {
  if (button.disabled) return;
  const viewer = window.open(new URL('spkl-viewer.html',location.href).href,'_blank');
  if (!viewer) {showNotice('Izinkan pembukaan tab baru untuk melihat PDF.');return;}
  button.disabled = true;
  const ready = waitForSpklViewer(viewer);
  try {
    const [,file] = await Promise.all([ready,load()]);
    if (!viewer.closed) viewer.postMessage({type:'silembur-spkl-file',file},location.origin);
  } catch (error) {
    const connected = await ready.then(() => true,() => false);
    if (connected && !viewer.closed) viewer.postMessage({type:'silembur-spkl-error',message:error.message || 'Gagal memuat PDF.'},location.origin);
    else showNotice(error.message || 'Gagal memuat PDF.');
  } finally {
    button.disabled = false;
  }
}
let currentPrivateDownloadUrl = null;
function privateDownloadLink(target,data) {
  const dialog = target.closest('dialog');
  const tray = ensureDownloadResult();
  const bytes = Uint8Array.from(atob(data.base64),char => char.charCodeAt(0));
  if (currentPrivateDownloadUrl) URL.revokeObjectURL(currentPrivateDownloadUrl);
  currentPrivateDownloadUrl = URL.createObjectURL(new Blob([bytes],{type:data.mimeType}));
  const makeLink = () => {
    const link = document.createElement('a');
    link.className = 'button primary'; link.href = currentPrivateDownloadUrl; link.download = data.name; link.textContent = `Unduh ${data.name}`;
    return link;
  };
  target.replaceChildren(makeLink());
  const status = tray.querySelector('[data-download-status]');
  status.textContent = `Berkas ${data.name} siap diunduh. Tautan ini tetap tersedia saat pratinjau ditutup.`;
  tray.querySelector('[data-download-link]').replaceChildren(makeLink());
  tray.hidden = false;
  if (dialog?.open) target.querySelector('a')?.focus({preventScroll:true});
}
function ensureDownloadResult() {
  let tray = document.querySelector('#document-download-result');
  if (tray) return tray;
  tray = document.createElement('aside');
  tray.id = 'document-download-result';
  tray.className = 'toast stack';
  tray.setAttribute('role','region');
  tray.setAttribute('aria-label','Hasil dokumen terbaru');
  tray.style.bottom = '5rem';
  tray.style.zIndex = '1301';
  tray.innerHTML = `<p data-download-status role="status" aria-live="polite" aria-atomic="true"></p><div class="controls" data-download-link></div><button class="button small" type="button" data-dismiss-download>Hapus pesan unduhan</button>`;
  document.body.append(tray);
  tray.addEventListener('click',event => {
    if (!event.target.closest('[data-dismiss-download]')) return;
    tray.remove();
  });
  return tray;
}
function setDocumentStatus(body,message) {
  const status = body.querySelector('[data-document-status]');
  if (status) status.textContent = message;
}
function setDocumentDialogBusy(body,busy,message='Memproses permintaan…') {
  const modal = body.closest('dialog');
  if (!modal) return;
  modal.dataset.busy = String(busy);
  if (busy) modal.setAttribute('aria-busy','true');
  else modal.removeAttribute('aria-busy');
  const close = modal.querySelector('[data-document-close]');
  if (close) {
    close.disabled = busy;
    close.textContent = busy ? 'Tunggu…' : 'Tutup';
  }
  if (busy) setDocumentStatus(body,message);
}
async function withDocumentDialogBusy(body,message,task) {
  setDocumentStatus(body,message);
  try { return await task(); }
  catch (error) {
    if (!body.isConnected || !body.closest('dialog')?.open) return;
    body.innerHTML = `${errorHtml(error)}<button type="button" class="button" data-retry-close>Kembali</button>`;
    const alert = body.querySelector('[role="alert"]');
    alert?.setAttribute('tabindex','-1'); alert?.focus();
    body.querySelector('[data-retry-close]')?.addEventListener('click',() => body.closest('dialog')?.close());
  }
}
async function withDocumentFormBusy(form,message,task) {
  if (form.getAttribute('aria-busy') === 'true') return;
  const body = form.closest('[data-document-body]');
  const modal = body?.closest('dialog');
  const controls = [...form.querySelectorAll('button,input,select,textarea')].filter(node => !node.disabled);
  const feedback = form.querySelector('[data-feedback]');
  form.setAttribute('aria-busy','true');
  controls.forEach(node => { node.disabled = true; });
  setDocumentDialogBusy(body,true,message);
  if (feedback) feedback.innerHTML = `<p role="status" aria-live="polite">${esc(message)}</p>`;
  try {
    await task();
    if (feedback) feedback.replaceChildren();
  } catch (error) {
    if (feedback) { feedback.innerHTML = errorHtml(error); feedback.focus(); }
    else showNotice(error.message || 'Permintaan gagal diproses.');
  } finally {
    form.removeAttribute('aria-busy');
    controls.forEach(node => { node.disabled = false; });
    setDocumentDialogBusy(body,false);
  }
}
function documentDialog(title) {
  const modal = document.querySelector('#confirm-dialog');
  if (modal.open) return null;
  if (!modal.dataset.documentCloseGuard) {
    modal.addEventListener('cancel',event => { if (modal.dataset.busy === 'true') event.preventDefault(); });
    modal.dataset.documentCloseGuard = 'true';
  }
  modal.classList.add('wide-dialog');
  modal.dataset.busy = 'false';
  modal.innerHTML = `<div class="split"><h2 id="confirm-title">${esc(title)}</h2><form method="dialog"><button class="button" type="submit" data-document-close autofocus>Tutup</button></form></div><div data-document-body class="stack"><p data-document-status role="status" aria-live="polite" aria-atomic="true">Sedang memuat data…</p></div>`;
  modal.addEventListener('close',() => modal.classList.remove('wide-dialog'),{once:true});
  modal.showModal();
  const dirtyGuard=guardModal(modal);
  const observer=new MutationObserver(()=>{ if(modal.querySelector('input,select,textarea')) { dirtyGuard.capture(); observer.disconnect(); }});
  observer.observe(modal,{childList:true,subtree:true});
  modal.addEventListener('close',()=>observer.disconnect(),{once:true});
  return modal.querySelector('[data-document-body]');
}
async function openDocPreview(query) {
  const body = documentDialog('Pratinjau dokumen');
  if (!body) return;
  await withDocumentDialogBusy(body,'Sedang memuat data…',async () => {
    const data = await rpcCall('document.preview',query);
    if (!body.isConnected || !body.closest('dialog')?.open) return;
    const allowed = !((query.type === 'SPKL' && ui.identity.role === 'KPA') || (query.type === 'DAFTAR_HADIR' && ui.identity.role !== 'ADMIN'));
    const enabled = allowed && ui.identity.documentsEnabled && data.rows.length > 0;
    const formats = ['XLSX'];
    body.innerHTML = `<p data-document-status role="status" aria-live="polite" aria-atomic="true"></p><div class="split"><strong>${esc(data.title)}</strong>${badge(data.status ?? 'DRAFT')}</div><p>${esc(data.detail)}</p><p class="muted">${esc(data.note)}</p>
      ${table(data.headers,data.rows.map(row => row.map(value => esc(typeof value === 'number' ? number.format(value) : value))),data.title,'Tidak ada data untuk filter ini.')}
      ${data.footnote ? '<p class="muted">'+esc(data.footnote)+'</p>' : ''}
      ${data.totals && data.rows.length ? `<p>Bruto ${amount(data.totals.money[2])} · PPh 21 ${amount(data.totals.money[3])} · Netto ${amount(data.totals.money[4])}</p>` : ''}
      ${enabled ? `<form class="stack"><div class="controls">${formats.map(format => `<button type="submit" class="button" value="${format}">Siapkan ${format === 'XLSX' ? 'Excel' : 'PDF'}</button>`).join('')}</div><div data-feedback tabindex="-1"></div><div data-file></div></form>` :
        !data.rows.length ? '' : (!allowed ? '<p class="muted">Pembuatan dokumen ini dilakukan Admin. File yang sudah tersedia dapat diunduh dari daftar dokumen.</p>' : unavailable('Penyimpanan Drive privat perlu dikonfigurasi untuk mengunduh dokumen.'))}`;
    setDocumentStatus(body,data.rows.length ? `Pratinjau ${data.title} siap. ${data.rows.length} baris.` : `Pratinjau ${data.title} siap. Tidak ada data untuk filter ini.`);
    const form = body.querySelector('form');
    form?.addEventListener('submit',event => {
      event.preventDefault();
      const format = event.submitter?.value ?? formats[0];
      withDocumentFormBusy(form,`Menyiapkan ${format === 'XLSX' ? 'file Excel' : 'file PDF'}…`,async () => {
        setDocumentStatus(body,`Menyiapkan ${format === 'XLSX' ? 'file Excel' : 'file PDF'}…`);
        const artifact = await rpcCall('document.generate',{query,format,datasetId:data.datasetId});
        setDocumentStatus(body,'Dokumen siap. Mengambil file dari Drive privat…');
        const file = await rpcCall('document.download',{documentId:artifact.documentId});
        privateDownloadLink(form.querySelector('[data-file]'),file);
        setDocumentStatus(body,`File ${file.name} siap diunduh.`);
      });
    });
  });
}
async function openFile(action,payload) {
  const body = documentDialog('Unduhan privat');
  if (!body) return;
  await withDocumentDialogBusy(body,'Sedang memuat data…',async () => {
    const file = await rpcCall(action,payload);
    if (!body.isConnected || !body.closest('dialog')?.open) return;
    body.innerHTML = `<p data-document-status role="status" aria-live="polite" aria-atomic="true">File siap diunduh.</p><div data-file></div>`;
    privateDownloadLink(body.querySelector('[data-file]'),file);
    setDocumentStatus(body,`File ${file.name} siap diunduh.`);
  });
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
  const action = event.target.closest('[data-spkl],[data-export],[data-download],[data-attachment]');
  if (!action) return;
  if (action.dataset.spkl) openSpklPdf(action);
  else if (action.dataset.export) {
    const query = JSON.parse(action.dataset.export);
    if (query.type === 'LAPORAN_INDIVIDU') openA4PdfViewer(action,() => loadReportPdf(query));
    else openDocPreview(query);
  }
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
function draftRow(line = {}) {
  return `<fieldset class="draft-row"><legend class="sr-only">Jadwal lembur</legend><div class="preview-date-row">
    ${draftRequired('Tanggal',input('date',line.date,'type="date" required'))}
    <label class="preview-holiday"><span>Hari libur</span><span class="preview-holiday-control"><input type="checkbox" name="holiday" ${line.holiday ? 'checked' : ''}></span></label>
    ${draftRequired('Durasi (jam)',input('durationHours',line.durationHours,'type="number" min="1" max="8" step="1" required'))}
    <div class="preview-date-actions">
    <button type="button" class="button danger small preview-icon-button" data-remove aria-label="Hapus tanggal" title="Hapus tanggal">${icon('x',16)}</button></div></div></fieldset>`;
}

function draftParticipant(employees, employeeId, lines = [{}]) {
  return `<section class="draft-participant"><div class="local-participant-person">${draftRequired('Pegawai',employeeSelect(employees,employeeId))}
    <button type="button" class="button small preview-date-add" data-add-date aria-label="Tambah tanggal">${icon('plus',16)}</button></div>
    <div class="preview-participant-dates" data-dates>${lines.map(draftRow).join('')}</div></section>`;
}

function draftParticipants(employees, lines) {
  const byEmployee = new Map();
  for (const line of lines) {
    if (!byEmployee.has(line.employeeId)) byEmployee.set(line.employeeId, []);
    byEmployee.get(line.employeeId).push(line);
  }
  return [...byEmployee].map(([id,schedules])=>draftParticipant(employees,id,schedules)).join('');
}

function rowData(row) {
  return {
    employeeId:row.closest('.draft-participant').querySelector('[name=employeeId]').value,
    date:row.querySelector('[name=date]').value,
    durationHours:row.querySelector('[name=durationHours]').value,
    holiday:row.querySelector('[name=holiday]').checked
  };
}

function validateDraftDates(form) {
  const byEmployee = new Map();
  for (const row of form.querySelectorAll('.draft-row')) {
    const employee=row.closest('.draft-participant').querySelector('[name=employeeId]');
    const date=row.querySelector('[name=date]');
    date.setCustomValidity('');
    date.removeAttribute('aria-invalid');
    if (!employee.value || !date.value) continue;
    if (!byEmployee.has(employee.value)) byEmployee.set(employee.value,new Map());
    const dates=byEmployee.get(employee.value);
    if (!dates.has(date.value)) dates.set(date.value,[]);
    dates.get(date.value).push({date,name:employee.selectedOptions[0].textContent.trim()});
  }
  const duplicates=[];
  for (const dates of byEmployee.values()) for (const [day,fields] of dates) {
    if (fields.length<2) continue;
    const message=`${fields[0].name} · ${dateLabel(day)}`;
    duplicates.push(message);
    for (const {date} of fields) {
      date.setCustomValidity('Pengajuan ganda: '+message);
      date.setAttribute('aria-invalid','true');
    }
  }
  form.querySelector('[data-duplicate-dates]').textContent=duplicates.length ? 'Pengajuan ganda: '+duplicates.join('; ')+'.' : '';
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
  validateDraftDates(form);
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
  const initialEmployees=loaded?.employees || navigationCached('master.employeeOptions') || [];
  const initialRows = draftParticipants(initialEmployees,record?.original?.length ? record.original : [{}]);
  return {html:`${heading('Pengajuan Lembur','Isi kegiatan, peserta, tanggal, dan durasi lembur.',routeButton(list,'Kembali'))}
    <form class="flow-layout compact-request" data-draft novalidate><div class="stack flow-workspace">${section('Informasi kegiatan',`<div class="stack"><p class="visual-required-note"><span class="draft-required" aria-hidden="true">*</span> Wajib diisi.</p><div class="field-grid local-activity-fields">
    ${draftRequired('Tim kegiatan',`<select name="teamId" required>${option('','Pilih tim',record?.teamId)}${teams.map(team => option(team.id,team.name,record?.teamId)).join('')}</select>`)}
    ${draftRequired('Judul kegiatan',input('judul',record?.judul,'required maxlength="4000"'))}</div>
    </div>`)}
    ${section('Jadwal dan peserta',`<div data-employee-status role="status"></div><div class="stack" data-rows>${initialRows}</div><p class="preview-duplicate-dates" data-duplicate-dates role="status"></p>
    <p class="retry-row"><button class="button" type="button" data-add>${icon('plus')} Tambah pegawai</button></p>`)}</div>
    <aside class="stack flow-aside draft-summary">${section('Ringkasan pengajuan',`<div class="stack"><p data-draft-summary aria-live="polite"></p>
    <p class="callout">Pegawai mengisi jam mulai dan selesai WITA pada laporan.</p><div data-feedback tabindex="-1"></div><div class="header-actions">
    <button type="submit" name="intent" value="submit" class="button primary">Kirim pengajuan</button><button type="submit" name="intent" value="save" class="button">Simpan draf</button></div></div>`)}</aside></form>`,
    bind(root) {
      const form = root.querySelector('[data-draft]');
      const host = form.querySelector('[data-rows]');
      const loading = form.querySelector('[data-employee-status]');
      let employees = initialEmployees;
      let current = record ? {submissionId:id,version:record.version} : null;
      const snapshot=()=>JSON.stringify({teamId:form.elements.teamId.value,judul:form.elements.judul.value,rows:[...host.querySelectorAll('.draft-row')].map(rowData)});
      let baseline=snapshot();ui.draftGuard={form,dirty:()=>baseline!==snapshot()};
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
      const appendDate=(participant,line={})=>{
        const dates=participant.querySelector('[data-dates]');
        dates.insertAdjacentHTML('beforeend',draftRow(line));
        return dates.lastElementChild;
      };
      const append=()=>{
        if(!host.querySelector('.draft-participant'))host.replaceChildren();
        host.insertAdjacentHTML('beforeend',draftParticipant(employees));
        setAvailability();syncDraft(form);
        host.lastElementChild.querySelector('[name=employeeId]').focus();
      };
      setAvailability();
      syncDraft(form);
      if (!loaded && !navigationReady) loadParticipants();
      else if (!ready()) participantsUnavailable('Belum ada peserta aktif di CORE.');
      form.addEventListener('input',event => {
        const target = event.target;
        if(target.name==='judul')target.setCustomValidity('');
        if (target.name === 'date') {
          const current = target.closest('fieldset');
          const sameDate = [...host.querySelectorAll('fieldset')].find(row => row !== current && row.querySelector('[name=date]').value === target.value);
          if (sameDate) current.querySelector('[name=holiday]').checked = sameDate.querySelector('[name=holiday]').checked;
        }
        shareHolidaySelection(form,target); syncDraft(form);
      });
      form.querySelector('[data-add]').addEventListener('click',append);
      host.addEventListener('click',async event => {
        const row = event.target.closest('.draft-row');
        const participant=event.target.closest('.draft-participant');
        if(event.target.closest('[data-add-date]')) {
          const durationHours=participant.querySelector('.draft-row:last-child [name=durationHours]')?.value;
          const next=appendDate(participant,{durationHours});
          syncDraft(form);next.querySelector('[name=date]').focus();return;
        }
        if (event.target.closest('[data-remove]') && await confirmation('Hapus jadwal?',
          'Jadwal ini akan dihapus dari formulir pengajuan.','Hapus jadwal','danger')) {
          row.remove();
          if(!participant.querySelector('.draft-row'))participant.remove();
          syncDraft(form);
          (participant.isConnected ? participant.querySelector('[data-add-date]') : form.querySelector('[data-add]')).focus();
        }
      });
      form.addEventListener('submit',async event => {
        event.preventDefault();
        if (!ready() || form.getAttribute('aria-busy') === 'true') return;
        const send = event.submitter?.value === 'submit';
        const details = syncDraft(form);
        const title=form.elements.judul;
        const words=title.value.normalize('NFC').match(/\p{L}+(?:[’'-]\p{L}+)*/gu) || [];
        title.setCustomValidity(words.length>=3 && (words.join('').match(/\p{L}/gu) || []).length>=10?'':'Judul kegiatan harus memuat minimal 3 kata dan 10 huruf.');
        if (!form.reportValidity()) return;
        if (send && !details.length) {
          showNotice('Tambahkan paling sedikit satu jadwal sebelum mengirim.');
          form.querySelector('[data-add]').focus();
          return;
        }
        const {teamId,judul} = formValues(form);
        if (send && !await confirmation('Kirim pengajuan?', 'Admin atau KPA akan menetapkan keputusan untuk jadwal ini.', 'Kirim pengajuan')) return;
        const payload = {header:{teamId,judul},details,...(current ? {submissionId:current.submissionId} : {})};
        whileBusy(form,async () => {
          current = await rpcCall(send ? 'submission.sendDraft' : 'submission.saveDraft',payload,current?.version ?? 0);
          if (!form.isConnected) return;
          baseline=snapshot();
          if (!send) { form.dataset.successLabel='Tersimpan';showNotice('Draf tersimpan.'); return; }
          ui.draftGuard=null;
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
  return '<div class="controls position-actions">' + (period?exportButton({type:'REKAP_SATKER',period},'Unduh Rekap Pegawai'):'<button class="button small" disabled title="Pilih bulan dan tahun">Unduh Rekap Pegawai</button>') +
    (role === 'ADMIN' ? '<button type="button" class="button primary small" data-update-budget>Update Pagu Lembur</button>' : '') + '</div>';
}

async function recordsPage() {
    const docs = await rpcCall('document.list',{type:'SPKL'});
    const rows = docs.map(row=>[esc(row.title),esc(row.number ?? '—'),dateLabel(row.date),badge(row.status),spklViewButton(row)]);
    return {html:heading('SPKL')+section('Surat Perintah Kerja Lembur',
      table(['Pengajuan','Nomor surat','Tanggal SPKL','Status','Aksi'],rows,'Daftar SPKL','Belum ada SPKL'))};
}

async function openRevisedBudget() {
  if (ui.identity?.role !== 'ADMIN') return;
  const body = documentDialog('Update Pagu Lembur');
  try {
    const data = ui.budgetEditor;
    if (!data) throw new Error('Refresh dashboard terlebih dahulu.');
    const min = ui.identity.today;
    const effectiveFrom = data.effectiveFrom && data.effectiveFrom <= min ? data.effectiveFrom : min;
    body.innerHTML = '<p>Tahun anggaran '+esc(data.fiscalYear)+'</p>' +
      '<form class="stack" data-budget-form>' + field('Pagu bruto (rupiah)',input('gross',data.gross ?? '', 'type="number" min="0" step="1" required')) +
      field('Tanggal mulai berlaku WITA', input('effectiveFrom',effectiveFrom,'type="date" min="'+esc(min)+'" required')) +
      
      '<div data-feedback tabindex="-1"></div><div><button class="button primary" type="submit">Simpan pagu</button></div></form>';
    const form = body.querySelector('form');
    form.addEventListener('submit',event => {
      event.preventDefault();
      if (form.getAttribute('aria-busy') === 'true' || !form.reportValidity()) return;
      const values = formValues(form);
      whileBusy(form,async () => {
        await rpcCall('budget.update',{gross:Number(values.gross),effectiveFrom:values.effectiveFrom},data.revision);
        document.querySelector('#confirm-dialog').close(); showNotice('Pagu tersimpan.'); await go('dashboard');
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

async function openDurationAdjustment(route,record,line,refresh = () => go(route,{id:record.submissionId})) {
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
      await refresh();
    });
  });
}

function compactRequestInformation(record,names) {
  const byEmployee=new Map();
  for(const row of record.original) {
    if(!byEmployee.has(row.employeeId))byEmployee.set(row.employeeId,[]);
    byEmployee.get(row.employeeId).push(row);
  }
  const employeeName=id=>names.get(id) ?? id;
  const dates=[...new Set(record.original.map(row=>row.date).filter(Boolean))].sort();
  const dateRange=dates.length>1 ? dateLabel(dates[0])+' – '+dateLabel(dates.at(-1)) : dates.length ? dateLabel(dates[0]) : '—';
  const duration=record.original.length && record.original.every(row=>Number.isFinite(row.durationHours))
    ? actualHoursText(record.original.reduce((total,row)=>total+row.durationHours,0)) : '—';
  const single=record.original.length===1 ? record.original[0] : null;
  const people=byEmployee.size>1 ? byEmployee.size+' pegawai' : byEmployee.size===1 ? employeeName(byEmployee.keys().next().value) : '—';
  const dayKind=row=>row.holiday===true ? 'Hari libur' : row.holiday===false ? 'Hari kerja' : '';
  const time=row=>row.start && row.end ? row.start+'–'+row.end+' WITA' : '';
  const oneDuration=single ? [duration,time(single),dayKind(single)].filter(Boolean).join(' · ') : duration;
  const fields=[
    ['Tim kegiatan',teamName(record.teamId)],['Judul kegiatan',record.judul || '—'],
    ['Diajukan oleh',record.requesterName || '—'],['Pegawai yang terlibat',people],
    ['Tanggal lembur',dateRange],['Total jam lembur',oneDuration]
  ];
  const description=record.uraian?.trim();
  if(description && description!==record.judul?.trim())fields.push(['Uraian',description]);
  const rows=fields.map(([title,value])=>'<div><dt>'+esc(title)+'</dt><dd>'+esc(value)+'</dd></div>').join('');
  const info='<dl class="compact-request-info">'+rows+'</dl>';
  if(record.original.length<=1)return info;

  const schedules=[...byEmployee].map(([id,lines])=>{
    const list='<ul class="compact-request-dates">'+lines.sort((a,b)=>String(a.date).localeCompare(String(b.date))).map(row=>{
      const detail=[actualHoursText(row.durationHours),time(row),dayKind(row)].filter(Boolean).join(' · ');
      return '<li><strong>'+esc(row.date ? dateLabel(row.date) : '—')+'</strong><span>'+esc(detail)+'</span></li>';
    }).join('')+'</ul>';
    if(byEmployee.size===1)return list;
    const count=new Set(lines.map(row=>row.date).filter(Boolean)).size;
    return '<details class="compact-request-employee"><summary><span>'+esc(employeeName(id))+'</span><small>'+
      esc(count ? count+' tanggal' : lines.length+' jadwal')+'</small></summary>'+list+'</details>';
  }).join('');
  return info+'<div class="compact-request-schedules"><h3>Rincian jadwal</h3>'+schedules+'</div>';
}

function renderCompactRequestModal(record,names,titleActions,decisionForm,afterDecision,lock,showHistory) {
  return '<div class="compact-request-detail stack">'+section('Informasi pengajuan',compactRequestInformation(record,names)+
    (titleActions ? '<div class="controls compact-request-actions">'+titleActions+'</div>' : ''))+
    decisionForm+(afterDecision ? section('Keputusan',afterDecision+lock) : '')+
    localProcessReports(record)+(showHistory ? requestHistoryPanel() : '')+'</div>';
}

async function requestDetailPage(route,id,options = {}) {
  const {record,employees} = await localDetail(id);
  const names = new Map(employees.map(row => [row.employeeId,row.name]));
  const role = ui.identity.role;
  const official = role === 'ADMIN' || role === 'KPA';
  const editableDraft = record.isRequester && ['DRAFT','REVISION_REQUIRED'].includes(record.status);
  const canDecide = official && ['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW'].includes(record.status);
  const canAdjust = role === 'ADMIN' && !record.locked && ['APPROVED','PARTIALLY_APPROVED'].includes(record.status);
  const refresh = options.refresh || (() => go(route,{id}));
  const titleActions = (options.modal ? '' : routeButton(route,'Kembali')) +
    (editableDraft ? routeButton('request','Edit draf','primary',id) : '');
  const original = options.modal ? '' : table(['Pegawai','Tanggal WITA','Waktu atau durasi','Jenis hari'],record.original.map(row => [
    esc(names.get(row.employeeId) ?? row.employeeId),dateLabel(row.date),row.start&&row.end ? esc(row.start+'–'+row.end+' WITA')+' · '+actualHoursText(row.durationHours) : actualHoursText(row.durationHours),
    row.holiday ? 'Hari libur' : row.holiday === false ? 'Hari kerja' : '—'
  ]),'Rincian pengajuan');
  const afterDecision = record.final ? table(['Pegawai','Tanggal WITA','Disetujui','Aktual','Diperhitungkan','Status',...(canAdjust ? ['Aksi'] : [])],
    record.final.details.map(row => [esc(names.get(row.employeeId) ?? row.employeeId),row.date ? dateLabel(row.date) : '—',
      actualHoursText(row.durationHours),actualHoursText(row.actualHours),actualHoursText(row.payableHours),
      badge(row.cancelled ? 'CANCELLED' : row.decision)+(row.reason ? `<small class="table-sub">${esc(row.reason)}</small>` : ''),
      ...(canAdjust ? [row.approvalDetailId ? `<button type="button" class="button small" data-adjust="${esc(row.approvalDetailId)}">Edit</button>` : ''] : [])
    ]),'Keputusan') : '';
  const decisionForm = canDecide ? `<form class="compact-decision stack" data-duration-decisions novalidate>
    ${section('Keputusan',durationRows(record,names))}
    ${section('Simpan keputusan',`<div data-preview role="status" aria-live="polite" aria-atomic="true"></div><div data-feedback tabindex="-1"></div>
      <div class="controls">
      <button class="button primary" type="submit" value="commit">Tetapkan keputusan</button></div>`)}</form>` : '';
  const lock = canAdjust ? '<details class="additional-actions"><summary>Tindakan tambahan ⌄</summary><form data-lock class="controls"><button class="button danger">Kunci pengajuan</button><div data-feedback tabindex="-1"></div></form></details>' : '';
  const dates=[...new Set(record.original.map(row=>row.date).filter(Boolean))].sort();
  const span=dates.length>1?dateLabel(dates[0])+' – '+dateLabel(dates.at(-1)):dates.length?dateLabel(dates[0]):'—';
  const people=[...new Set(record.original.map(row=>row.employeeId))].map(id=>names.get(id)??id);
  const meta=[['Tim kegiatan',teamName(record.teamId)],['Judul kegiatan',record.judul],['Diajukan oleh',record.requesterName||'—'],
    ['Pegawai yang terlibat',people.join(', ')||'—'],['Rentang tanggal',span]];
  const status=badge(record.locked ? 'LOCKED' : record.status)+(record.uraian && record.uraian !== record.judul ? '<p>'+esc(record.uraian)+'</p>' : '');
  const information=official ? '<dl class="preview-request-meta">'+meta.map(([label,value])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl>'+status+original : status;
  return {processRecord:record,html:options.modal ? renderCompactRequestModal(record,names,titleActions,decisionForm,afterDecision,lock,record.isRequester || official) : heading(esc(record.judul),esc(teamName(record.teamId)),titleActions)+`<div class="stack">
    ${section('Informasi pengajuan',information)}
    ${decisionForm || (!official ? section('Rincian pengajuan',original) : '')}
    ${afterDecision ? section('Keputusan',afterDecision+lock) : ''}${localProcessReports(record)}${(record.isRequester || official) ? requestHistoryPanel() : ''}</div>`,
    bind(root) {
      bindRequestHistory(root,id);
      for(const heading of root.querySelectorAll('.panel-head h2')) {
        if(heading.textContent==='Informasi pengajuan') heading.closest('.panel').dataset.processTarget='request';
        if(heading.textContent==='Keputusan') heading.closest('.panel').dataset.processTarget='approval';
      }
      root.addEventListener('click',event => {
        const trigger = event.target.closest('[data-adjust]');
        if (trigger && canAdjust) openDurationAdjustment(route,record,record.final.details.find(row => row.approvalDetailId === trigger.dataset.adjust),refresh);
      });
      const lockForm = root.querySelector('[data-lock]');
      lockForm?.addEventListener('submit',async event => {
        event.preventDefault();
        if (!await confirmation('Kunci pengajuan?', 'Durasi dan pembatalan menjadi final.', 'Kunci')) return;
        await whileBusy(lockForm,async () => {
          await rpcCall('submission.lock',{submissionId:id},record.version);
          showNotice('Pengajuan dikunci.');
          await refresh();
        });
      });
      const form = root.querySelector('[data-duration-decisions]');
      if (!form) return;
      const fields = Array.from(form.querySelectorAll('[data-decision]'));
      function decisionSummary(){
        const approved=fields.filter(row=>row.querySelector('[name=choice]').value==='APPROVED');
        const ids=new Set(approved.map(row=>row.dataset.decision));
        const lines=record.original.filter(line=>ids.has(line.detailId));
        return `${new Set(lines.map(line=>line.employeeId)).size} pegawai · ${new Set(lines.map(line=>line.date)).size} tanggal · ${approved.reduce((sum,row)=>sum+(Number(row.querySelector('[name=durationHours]').value)||0),0)} jam disetujui · ${fields.length-approved.length} rincian ditolak`;
      }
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
        form.querySelector('[data-preview]').textContent=decisionSummary();
      }
      sync();
      form.addEventListener('input',event => {
        shareHolidaySelection(form,event.target);
        sync();
      });
      form.addEventListener('submit',async event => {
        event.preventDefault();
        if (!form.reportValidity()) return;

        const decisions = fields.map(row => {
          const values = rowData(row);
          return {detailId:row.dataset.decision,decision:values.choice,holiday:values.holiday,
            ...(values.choice === 'APPROVED' ? {durationHours:Number(values.durationHours)} : {}),reason:values.reason};
        });
        await whileBusy(form,async () => {
          const payload = {submissionId:id,decisions};
          if (!await confirmation('Tetapkan keputusan final?',decisionSummary()+'. Jadwal dan pagu diperiksa saat penyimpanan.','Tetapkan keputusan')) return;
          await rpcCall('approval.finalize',payload,record.version);
          showNotice('Keputusan tersimpan.');
          await refresh();
        });
      });
    }};
}


function reportPhotoData(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}
async function compressReportPhoto(file) {
  if (!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type)) throw new Error('Pilih foto JPG, PNG, atau WebP.');
  const url=URL.createObjectURL(file);
  const img=new Image();
  try {
    img.src=url;
    await img.decode();
    const canvas=document.createElement('canvas');
    let scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
    let blob;
    do {
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
      const ctx=canvas.getContext('2d',{alpha:false});
      ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      for (let quality=.88;quality>=.48;quality-=.08) {
        blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
        if (blob && blob.size<=350*1024) break;
      }
      if (!blob) throw new Error('Foto tidak dapat dikompres.');
      if (blob.size<=350*1024) break;
      scale*=.8;
    }while(scale>.05);
    if (blob.size>350*1024) throw new Error('Ukuran hasil kompresi belum sesuai.');
    return {name:file.name,base64:await reportPhotoData(blob),size:blob.size,originalSize:file.size};
  }finally {URL.revokeObjectURL(url);}
}

async function reportGroupPhotos(group) {
  if (!group.photos.length) return [];
  return rpcCall('report.photos',{approvalId:group.approvalId,employeeId:group.employeeId,version:group.version});
}
async function reportGroupPreview(group,rows=group.rows,photos=null) {
  if (photos===null && (group.signatures?.employee || group.signatures?.head)) {
    return rpcCall('report.previewPdf',{...reportGroupPayload(group),version:group.version});
  }
  const engine=await loadSharedPdfEngine();
  const layout=engine.reportLayout(rows,group.dates[0].slice(0,7),true);
  layout.photos=photos ?? await reportGroupPhotos(group);
  layout.date=group.printDate ?? group.expectedReportDate;
  layout.draft=true;
  const name=(group.employee||'Pegawai').replace(/[^\p{L}\p{N}-]+/gu,'_');
  return {base64:engine.base64(engine.render('LAPORAN_INDIVIDU',layout)),mimeType:'application/pdf',
    name:'Laporan_Lembur_'+name+'_'+(group.number||group.reportId).replace(/[^\d\p{L}-]+/gu,'_')+'.pdf',title:'Pratinjau laporan lembur'};
}
function dialogSnapshot(dialog) {
  return JSON.stringify([...dialog.querySelectorAll('input,select,textarea')].filter(el=>el.type!=='button' && el.type!=='submit')
    .map(el=>[el.name,el.type==='checkbox'?el.checked:el.type==='file'?[...el.files].map(file=>[file.name,file.size,file.lastModified]):el.value]));
}
function guardModal(dialog) {
  let baseline=null,asking=false;
  function capture(){baseline=dialogSnapshot(dialog);}
  const isDirty=()=>baseline!==null && (dialogSnapshot(dialog)!==baseline || dialog.dataset.photoDirty==='true');
  async function close(){
    if (asking || dialog.dataset.busy==='true' || dialog.querySelector('form[aria-busy="true"]')) return;
    if (isDirty()) {
      asking=true;
      const discard=await confirmation('Buang perubahan?','Perubahan yang belum disimpan akan hilang.','Buang perubahan','danger');
      asking=false;
      if (!discard) return;
    }
    if (dialog.open) await closeLocalDialog(dialog);
  }
  const onClick=event=>{
    if (event.target===dialog || event.target.closest('[data-visual-close],[data-document-close],[data-report-modal-close]')) {
      event.preventDefault();event.stopImmediatePropagation();close();
    }
  };
  const onCancel=event=>{event.preventDefault();close();};
  dialog.addEventListener('click',onClick,true);
  dialog.addEventListener('cancel',onCancel);
  dialog.addEventListener('close',()=>{
    dialog.removeEventListener('click',onClick,true);dialog.removeEventListener('cancel',onCancel);
    delete dialog.dataset.photoDirty;
  },{once:true});
  return {capture,close,isDirty};
}

function reportIconButton(action,label,path,disabled=false) {
  return '<button class="button small report-icon-action" type="button" data-report-action="'+action+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" '+(disabled?'disabled':'')+'><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg></button>';
}
function reportSendReason(group){
  if(group.status==='SUBMITTED')return 'Sudah terkirim';
  if(group.rows.some(row=>row.actualMinutes==null||!row.start||!row.end))return 'Lengkapi jam pelaksanaan';
  if(group.rows.some(row=>reportWordCountUi(row.outcome)<10))return 'Lengkapi hasil pekerjaan';
  if(!group.printDate || group.printDate!==group.expectedReportDate)return 'Pilih tanggal cetak laporan';
  if(group.rows.some(row=>reportClockMinutes(row.end)-reportClockMinutes(row.start)>row.approvedMinutes))return 'Durasi melewati persetujuan';
  if(!group.photos.length)return 'Tambahkan minimal 1 foto';
  if(group.rows.some(row=>Date.parse(row.date+'T'+row.end+':00+08:00')>Date.now()))return 'Waktu selesai belum lewat';
  return '';
}
function reportGroupTable(groups) {
  return table(['Kegiatan','No. SPKL','Pegawai','Tanggal pelaksanaan','Dokumentasi','Status','Aksi'],groups.map(group=>{
    const submitted=group.status==='SUBMITTED',canEdit=!submitted,admin=ui.identity.role==='ADMIN';
    const reason=reportSendReason(group),ready=!reason;
    const send=admin && submitted ? reportIconButton('return','Kembalikan laporan','M9 10H4V5m0 5 4-4a8 8 0 1 1 0 12') :
      reportIconButton('send','Kirim laporan','m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13',submitted||!ready);
    const edit=reportIconButton('edit',group.status==='INCOMPLETE'?'Buat laporan':'Edit laporan','m15 5 4 4M4 20l4-1 12-12-4-4L4 15z',!canEdit);
    const canView=Boolean(group.archive)||group.rows.some(row=>row.actualMinutes!=null&&row.outcome);
    const view=reportIconButton('view','Lihat PDF laporan','M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6',!canView);
    const status='<span class="status report-group-status report-status-'+esc(group.status.toLowerCase())+'">'+esc(statusNames[group.status]||group.status)+'</span>'+(!submitted&&reason?'<small class="report-send-reason">'+esc(reason)+'</small>':'');
    return ['<strong>'+esc(group.title)+'</strong>',esc(group.number||'—'),esc(group.employee),
      group.dates.map(dateLabel).map(esc).join('<br>'),group.photos.length?esc(group.photos.length)+' foto':'<span class="muted">Belum ada</span>',status,
      '<div class="controls report-actions" data-report-group="'+esc(group.reportId)+'">'+send+edit+view+'</div>'];
  }),'Laporan per SPKL','Belum ada laporan sesuai filter.');
}
function reportGroupPayload(group) {return {approvalId:group.approvalId,employeeId:group.employeeId};}

async function openReportGroupEditor(group,onSaved) {
  const dialog=document.createElement('dialog');
  dialog.className='tool-dialog wide-dialog report-group-dialog';
  dialog.setAttribute('aria-label','Buat atau edit laporan');
  dialog.innerHTML='<header class="split"><div><h2>'+esc(group.title)+'</h2><p>'+esc(group.employee)+' · '+esc(group.number || 'SPKL')+'</p></div><button class="button" type="button" data-report-modal-close>'+icon('x')+' Tutup</button></header>'+
    '<form class="stack" data-report-group-form><div class="local-report-date">'+
    field('Tanggal cetak laporan',input('printDate',group.printDate,'type="date" required min="'+esc(group.expectedReportDate)+'" max="'+esc(group.expectedReportDate)+'"'))+
    '<p class="muted">H+3 · <button class="button small" type="button" data-use-report-date>'+dateLabel(group.expectedReportDate)+'</button></p></div>'+
    group.rows.map(row=>'<section class="panel report-date-panel" data-report-line="'+esc(row.approvalDetailId)+'" data-approved-minutes="'+row.approvedMinutes+'"><div class="split"><strong>'+dateLabel(row.date)+'</strong></div><div class="field-grid report-times compact-report-times">'+
    field('Jam mulai WITA',input('start',row.start,'type="time" required step="60"'))+field('Jam selesai WITA',input('end',row.end,'type="time" required step="60"'))+'</div><small class="muted" data-duration-summary aria-live="polite"></small>'+field('Hasil pekerjaan aktual','<textarea name="outcome" rows="3" maxlength="4000" required>'+esc(row.outcome)+'</textarea><small data-outcome-count class="muted"></small>')+'</section>').join('')+
    '<section class="panel report-date-panel"><strong>Tanda tangan PDF</strong><div class="report-signature-toggles">'+
    '<label class="report-signature-toggle"><input type="checkbox" name="employeeSignature" '+(group.signatures?.employee?'checked':'')+'><span aria-hidden="true"></span><strong>Sertakan TTD pegawai</strong></label>'+
    '<label class="report-signature-toggle"><input type="checkbox" name="headSignature" '+(group.signatures?.head?'checked':'')+'><span aria-hidden="true"></span><strong>Sertakan TTD Kepala BPS</strong></label></div></section>'+
    '<section class="panel report-date-panel"><strong>Dokumentasi <span class="draft-required">*</span></strong><p data-existing-photos>'+group.photos.length+' foto tersimpan</p><label class="field">Tambah foto<input name="photos" type="file" multiple accept="image/jpeg,image/png,image/webp"></label><div data-selected-photos class="report-photo-preview"></div></section>'+
    '<div data-feedback tabindex="-1"></div><div class="controls"><button type="button" class="button" data-report-preview>'+icon('file')+' Pratinjau PDF</button><button class="button primary" type="submit">Simpan laporan</button></div></form>';
  document.body.append(dialog);
  const guard=guardModal(dialog);
  const form=dialog.querySelector('form'),photoInput=form.elements.photos,photoPreview=form.querySelector('[data-selected-photos]');
  form.querySelector('[data-use-report-date]').addEventListener('click',()=>{
    form.elements.printDate.value=group.expectedReportDate;
    form.elements.printDate.focus();
  });
  let pendingPhotos=[],compressing=false;
  const removedPhotos=new Set();
  const existingPhotos=form.querySelector('[data-existing-photos]');
  const getRows=()=>[...form.querySelectorAll('[data-report-line]')].map(row=>({
    approvalDetailId:row.dataset.reportLine,start:row.querySelector('[name=start]').value,end:row.querySelector('[name=end]').value,outcome:row.querySelector('[name=outcome]').value
  }));
  const getSignatures=()=>({employee:form.elements.employeeSignature.checked,head:form.elements.headSignature.checked});
  function validateRows(){
    for (const line of form.querySelectorAll('[data-report-line]')) {
      const outcome=line.querySelector('[name=outcome]'), start=line.querySelector('[name=start]'),end=line.querySelector('[name=end]');
      const count=reportWordCountUi(outcome.value);line.querySelector('[data-outcome-count]').textContent=count+'/10 kata minimum';
      outcome.setCustomValidity(count>=10?'':'Isi minimal 10 kata.');
      const minutes=reportRoundedMinutes(start.value,end.value);
      const max=Number(line.dataset.approvedMinutes),over=minutes!==null && reportClockMinutes(end.value)-reportClockMinutes(start.value)>max;
      const limit='Maksimal '+minutesText(max);
      end.setCustomValidity(over?limit+' sesuai persetujuan.':minutes>0?'':'Durasi aktual minimal satu jam bulat.');
      const summary=line.querySelector('[data-duration-summary]');
      summary.textContent=limit;
      summary.toggleAttribute('data-invalid',over);
    }
  }
  form.addEventListener('input',validateRows);validateRows();
  let photoSequence=0;
  const renderPhotos=()=>{
    existingPhotos.innerHTML=group.photos.filter(photo=>!removedPhotos.has(photo.attachmentId)).map((photo,index)=>'<span class="report-existing-photo">'+esc(photo.name)+' · '+Math.round(photo.size/1024)+' KB <button type="button" class="button small" data-remove-saved-photo="'+esc(photo.attachmentId)+'" aria-label="Hapus foto tersimpan '+(index+1)+'">Hapus</button></span>').join('') || 'Belum ada foto tersimpan';
    photoPreview.innerHTML=pendingPhotos.map((photo,index)=>'<div class="report-photo-tile"><img alt="Foto '+(index+1)+'" src="data:image/jpeg;base64,'+photo.base64+'"><small>'+Math.round(photo.originalSize/1024)+' → '+Math.round(photo.size/1024)+' KB</small><button type="button" class="button small" data-remove-photo="'+photo.localId+'">Hapus</button></div>').join('');
    dialog.dataset.photoDirty=pendingPhotos.length||removedPhotos.size?'true':'false';
  };
  renderPhotos();
  existingPhotos.addEventListener('click',async event=>{
    const remove=event.target.closest('[data-remove-saved-photo]');
    if(remove){removedPhotos.add(remove.dataset.removeSavedPhoto);dialog.dataset.photoDirty='true';const tile=remove.closest('.report-existing-photo');remove.disabled=true;const animation=localAnimate(tile,[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.95)'}],130);if(animation)await animation.finished.catch(()=>{});if(form.isConnected)renderPhotos();}
  });
  photoInput.addEventListener('change',async()=>{
    const files=[...photoInput.files];photoInput.value='';
    if (!files.length) return;
    compressing=true;photoInput.disabled=true;form.setAttribute('aria-busy','true');
    try {
      const retainedBytes=group.photos.filter(photo=>!removedPhotos.has(photo.attachmentId)).reduce((total,photo)=>total+photo.size,0);
      let total=retainedBytes+pendingPhotos.reduce((sum,photo)=>sum+photo.size,0);
      for (const file of files) {
        const photo=await compressReportPhoto(file);
        total+=photo.size;
        if (total>6*1024*1024) throw new Error('Total foto setelah kompresi melebihi 6 MB.');
        photo.localId=++photoSequence;pendingPhotos.push(photo);
      }
    }catch(error){form.querySelector('[data-feedback]').innerHTML=errorHtml(error);}
    finally{renderPhotos();compressing=false;photoInput.disabled=false;form.removeAttribute('aria-busy');}
  });
  photoPreview.addEventListener('click',async event=>{
    const remove=event.target.closest('[data-remove-photo]');
    if(remove){const index=pendingPhotos.findIndex(photo=>photo.localId===Number(remove.dataset.removePhoto));if(index<0)return;pendingPhotos.splice(index,1);dialog.dataset.photoDirty=pendingPhotos.length||removedPhotos.size?'true':'false';remove.disabled=true;const animation=localAnimate(remove.closest('.report-photo-tile'),[{opacity:1,transform:'none'},{opacity:0,transform:'scale(.95)'}],130);if(animation)await animation.finished.catch(()=>{});if(form.isConnected)renderPhotos();}
  });
  form.querySelector('[data-report-preview]').addEventListener('click',async event=>{
    if (compressing) return;
    validateRows();if (!form.reportValidity()) return;
    const inputRows=getRows(),rows=group.rows.map(row=>{
      const value=inputRows.find(item=>item.approvalDetailId===row.approvalDetailId);
      return {...row,...value,actualMinutes:reportRoundedMinutes(value.start,value.end)};
    });
    openA4PdfViewer(event.currentTarget,async()=>{
      const signatures=getSignatures();
      if(signatures.employee||signatures.head) {
        if(!guard.isDirty())return reportGroupPreview(group);
        return rpcCall('report.previewPdf',{...reportGroupPayload(group),version:group.version,draft:{rows:inputRows,signatures,printDate:form.elements.printDate.value,
          photos:pendingPhotos.map(({name,base64})=>({name,base64})),removedPhotoIds:[...removedPhotos]}});
      }
      const photos=[...(await reportGroupPhotos(group)).filter(photo=>!removedPhotos.has(photo.attachmentId)),...pendingPhotos];
      return reportGroupPreview({...group,printDate:form.elements.printDate.value},rows,photos);
    });
  });
  form.addEventListener('submit',event=>{
    event.preventDefault();if(compressing)return;
    validateRows();if(!form.reportValidity())return;
    if (!guard.isDirty()) {dialog.close();return;}
    whileBusy(form,async()=>{
      const previous=cachedReportPhotos(group);
      const payload={...reportGroupPayload(group),rows:getRows(),printDate:form.elements.printDate.value,photos:pendingPhotos.map(({name,base64})=>({name,base64})),removedPhotoIds:[...removedPhotos],signatures:getSignatures()};
      const updated=await rpcCall('report.save',payload,group.version);
      const added=updated.photos.filter(photo=>!group.photos.some(old=>old.attachmentId===photo.attachmentId));
      await rememberReportPhotos(updated,[...previous,...added.map((photo,index)=>({...photo,base64:pendingPhotos[index]?.base64})).filter(photo=>photo.base64)]);
      dialog.close();showNotice('Laporan tersimpan.');onSaved?.(updated);
    });
  });
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();guard.capture();
}

async function reportPage() {
  let groups=await rpcCall('report.list');
  const f=filters('report',{month:'',year:'',status:''});
  const years=[...new Set(groups.flatMap(group=>group.dates.map(date=>date.slice(0,4))))].sort().reverse();
  const monthNames=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const filter=filterForm(field('Bulan pelaksanaan','<select name="month">'+option('','Semua bulan',f.month)+monthNames.map((month,index)=>option(String(index+1).padStart(2,'0'),month,f.month)).join('')+'</select>')+
    field('Tahun','<select name="year">'+option('','Semua tahun',f.year)+years.map(year=>option(year,year,f.year)).join('')+'</select>')+
    field('Status','<select name="status">'+option('','Semua status',f.status)+[['INCOMPLETE','Belum lengkap'],['DRAFT','Draf'],['READY','Siap dikirim'],['SUBMITTED','Terkirim'],['REVISION_REQUIRED','Dikembalikan']].map(([value,label])=>option(value,label,f.status)).join('')+'</select>'));
  const visible=()=>groups.filter(group=>group.dates.some(date=>(!f.month||date.slice(5,7)===f.month)&&(!f.year||date.slice(0,4)===f.year))&&(!f.status||(f.status==='READY'?!reportSendReason(group):group.status===f.status)));
  return {html:heading('Laporan lembur','Satu laporan dan dokumentasi untuk setiap pegawai per SPKL.')+'<div class="stack">'+filter+'<section class="panel"><div class="panel-head"><h2>Laporan per SPKL</h2></div><div class="panel-body" data-report-list>'+reportGroupTable(visible())+'</div></section></div>',
    bind(root){
      const list=root.querySelector('[data-report-list]');
      const refresh=(updated)=>{if(updated)groups=groups.map(group=>group.reportId===updated.reportId?updated:group);list.innerHTML=reportGroupTable(visible());};
      root.querySelector('[data-filter]').addEventListener('submit',event=>{event.preventDefault();Object.assign(f,formValues(event.currentTarget));refresh();});
      list.addEventListener('click',async event=>{
        const button=event.target.closest('[data-report-action]');if(!button||button.disabled)return;
        const group=groups.find(item=>item.reportId===button.closest('[data-report-group]').dataset.reportGroup);
        if (button.dataset.reportAction==='edit') {openReportGroupEditor(group,refresh);return;}
        if (button.dataset.reportAction==='view') {
          openA4PdfViewer(button,()=>openSavedReportPdf(group));return;
        }
        const returning=button.dataset.reportAction==='return';
        if (!await confirmation(returning?'Kembalikan laporan?':'Kirim laporan?',returning?'Laporan '+group.employee+' dapat diedit kembali.':'PDF final atas nama '+group.employee+' akan diarsipkan. Pastikan seluruh tanggal dan dokumentasi sudah lengkap.',returning?'Kembalikan':'Kirim'))return;
        const original=button.innerHTML;button.disabled=true;button.innerHTML='<span class="silembur-spinner small" aria-hidden="true"></span>';
        try {const updated=await rpcCall(returning?'report.return':'report.send',reportGroupPayload(group),group.version);refresh(updated);showNotice(returning?'Laporan dikembalikan.':'Laporan terkirim.');}
        catch(error){showNotice(error.message||'Laporan belum dapat diproses.');}
        finally{button.disabled=false;if(button.isConnected)button.innerHTML=original;}
      });
    }};
}
async function reportArchivePage(){return reportPage();}
function reportMonitorPanel(rows) {
  if (!Array.isArray(rows)) return '';
  const groups=new Set((navigationCached('report.list')||[]).map(group=>group.reportId));
  const hasActions=rows.some(row=>groups.has(row.reportId));
  const check=value=>value?'<span class="report-monitor-check" data-sort-value="1" aria-label="Lengkap">'+icon('check',16)+'</span>':'<span class="report-monitor-missing" data-sort-value="0" aria-label="Belum lengkap">'+icon('x',16)+'</span>';
  return section('Monitoring laporan dan dokumentasi',table(['Pegawai','No. SPKL','Kegiatan','Laporan','Foto','Kirim',...(hasActions?['Aksi']:[])],
    rows.map(row=>[esc(row.employee),esc(row.number||'—'),esc(row.title),check(row.hasReport),check(row.hasPhoto),check(row.sent),
      ...(hasActions?[groups.has(row.reportId)?'<button type="button" class="button small preview-report-open" data-monitor-report="'+esc(row.reportId)+'" aria-label="Buka laporan '+esc(row.employee)+'" title="Buka laporan">Buka</button>':'—']:[])])
    ,'Monitoring SPKL','Belum ada pengajuan disetujui pada periode ini.'));
}

app.addEventListener('click',event=>{
  const button=event.target.closest('[data-monitor-report]');
  if(!button)return;
  const group=(navigationCached('report.list')||[]).find(row=>row.reportId===button.dataset.monitorReport);
  if(!group){showNotice('Laporan tidak tersedia. Gunakan Refresh untuk memperbarui data.');return;}
  if(group.status!=='SUBMITTED'){openReportGroupEditor(group);return;}
  openA4PdfViewer(button,()=>openSavedReportPdf(group));
});

const dashboardMonths=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
function dashboardPeriodMatches(date,f){return (!f.year||date.slice(0,4)===f.year)&&(!f.month||date.slice(5,7)===f.month);}
function dashboardPeriodFields(data,f){
  const dates=[...(data.scope?.requests||[]).flatMap(row=>row.months),...(data.scope?.approved||[]).map(row=>row.date),
    ...(data.reportMonitor||[]).flatMap(row=>row.dates||[])];
  const years=[...new Set([String(ui.identity.fiscalYear),...dates.map(date=>date.slice(0,4))])].sort().reverse();
  return field('Bulan pelaksanaan','<select name="month">'+option('','Semua bulan',f.month)+dashboardMonths.map((name,index)=>option(String(index+1).padStart(2,'0'),name,f.month)).join('')+'</select>')+
    field('Tahun','<select name="year">'+option('','Semua tahun',f.year)+years.map(year=>option(year,year,f.year)).join('')+'</select>');
}
function dashboardPeriodLabel(f){return (f.month?dashboardMonths[Number(f.month)-1]:'Semua bulan')+' · '+(f.year||'Semua tahun');}
function dashboardFilteredData(data,f){
  if (!data.scope) return data;
  const requests=data.scope.requests.filter(row=>row.months.some(date=>dashboardPeriodMatches(date,f)));
  const pendingStatuses=['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW'];
  const reportMonitor=data.reportMonitor.filter(row=>row.dates.some(date=>dashboardPeriodMatches(date,f)));
  const approved=data.scope.approved.filter(row=>dashboardPeriodMatches(row.date,f));
  const employees=Array.from({length:12},()=>new Set()),activities=Array.from({length:12},()=>new Set());
  for(const row of approved){const month=Number(row.date.slice(5,7))-1;employees[month].add(row.employeeId);activities[month].add(row.submissionId);}
  const pending=requests.filter(row=>pendingStatuses.includes(row.status));
  const approvedCount=requests.filter(row=>['APPROVED','PARTIALLY_APPROVED'].includes(row.status)).length;
  const rejected=requests.filter(row=>row.status==='REJECTED').length;
  const requestStats={total:requests.length,pending:pending.length,approved:approvedCount,rejected,other:requests.length-pending.length-approvedCount-rejected};
  return {...data,requestStats,pending:pending.length,recent:requests.slice(0,10),queue:(ui.identity.role==='PEGAWAI'?requests:pending).slice(0,8),
    approvedMinutes:approved.reduce((sum,row)=>sum+row.minutes,0),net:ui.identity.role==='PEGAWAI'&&approved.every(row=>row.net!=null)?approved.reduce((sum,row)=>sum+row.net,0):null,
    reportMonitor,reportsDue:reportMonitor.filter(row=>!row.hasReport||!row.hasPhoto).length,
    reportCounts:{submitted:reportMonitor.filter(row=>row.sent).length,remaining:reportMonitor.filter(row=>!row.sent).length},
    monthlyEmployeeCounts:employees.map(set=>set.size),monthlyActivityCounts:activities.map(set=>set.size)};
}

function navigationActiveRoute(route) {
  const role = ui.identity.role;
  if (route === 'request' || (role === 'ADMIN' && ['history','personal'].includes(route))) {
    return role === 'ADMIN' ? 'records' : 'history';
  }
  if (route === 'reportArchive') return 'report';
  if (route === 'reportArchive' && role === 'PEGAWAI') return 'report';
  return route;
}

function dashboardPayload(period) {
  return period === boardMonth() ? {} : {period};
}

function submissionListPayload(route,f) {
  return {page:Number(f.page),pageSize:20,query:f.query,...(f.status ? {status:f.status} : {}),
    ...(f.period ? {period:f.period} : {})};
}



/* Lonceng notifikasi memakai snapshot yang sudah ada di browser. */
function silemburNotificationMenu() {
  return `<details class="silembur-notifications"><summary class="button quiet notification-trigger" aria-label="Notifikasi" title="Notifikasi">
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>
    <span class="notification-count" hidden></span></summary><div class="silembur-notification-panel"><h2>Notifikasi</h2><ul class="silembur-notification-list"></ul></div></details>`;
}

function renderSilemburNotices() {
  const menu=app.querySelector('.silembur-notifications');
  if(!menu)return;
  const count=menu.querySelector('.notification-count');
  const unread=navigationNotices.unread;
  count.hidden=!unread; count.textContent=unread>99?'99+':String(unread);
  menu.querySelector('summary').setAttribute('aria-label',unread?'Notifikasi · '+unread+' belum dibaca':'Notifikasi');
  const list=menu.querySelector('.silembur-notification-list');
  const entries=navigationNotices.items.map(item=>`<li><button type="button" class="notification-item${item.baru?' unread':''}" data-notification-id="${esc(item.id)}">
    <strong>${esc(item.teks)}</strong><span>${esc(item.judul)}</span><small>${esc(dateLabel(item.waktu))} · ${esc(new Intl.DateTimeFormat('id-ID',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Makassar'}).format(new Date(item.waktu)))} WITA</small></button></li>`).join('') || '<li class="notification-empty">Belum ada notifikasi.</li>';
  list.innerHTML=navigationErrors.notifications || navigationErrors.submissions || navigationErrors.reports ?
    '<li class="notification-empty">Sebagian notifikasi belum tersedia. Gunakan Refresh.</li>'+entries : entries;
}

function bindSilemburNotices() {
  const menu=app.querySelector('.silembur-notifications');
  if(!menu)return;
  renderSilemburNotices();
  menu.addEventListener('toggle',()=>{
    if(menu.open){app.querySelector('.profile-menu')?.removeAttribute('open');markSilemburNoticesRead();}
  });
  app.querySelector('.profile-menu')?.addEventListener('toggle',event=>{if(event.currentTarget.open)menu.open=false;});
  menu.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&menu.open){event.preventDefault();menu.open=false;menu.querySelector('summary').focus();}
  });
  menu.addEventListener('click',async event=>{
    const button=event.target.closest('[data-notification-id]');
    if(!button)return;
    const item=navigationNotices.items.find(row=>row.id===button.dataset.notificationId);
    if(!item)return;
    menu.open=false;
    if(item.jenis==='pengajuan') {
      const route=ui.identity.role==='PEGAWAI'?'history':'records';
      await go(route,{});
      if(ui.route!==route || ui.params?.id)return;
      const root=app.querySelector('#page');
      if(!root)return;
      const trigger=document.createElement('button');
      trigger.dataset.id=item.submissionId;
      await openVisualDetail(root,route,trigger);
    } else if(item.jenis==='laporan') {
      await go('report',{}, {notificationReportId:item.reportId,keepScroll:true});
    }
  });
}

document.addEventListener('pointerdown',event=>{
  const menu=app.querySelector('.silembur-notifications[open]');
  if(menu&&!menu.contains(event.target))menu.open=false;
});

const localDetailSnapshot=new Map();
const localPdfReads=new Map();

function localDetail(id) {
  const payload={submissionId:id,detailOnly:true};
  const data=localDetailSnapshot.get(id);
  if (!data) return rpcCall('submission.form',payload);
  const account=pagesActiveReadAccount(),version=versionedPageReads?.submissions.get(id);
  if (account && account===pagesReadAccount && version && !pagesWritesPending) {
    const key=pagesReadKey(account,'submission.form',payload);
    if (pagesReadIndex.get(key)?.readVersion!==version) {
      setPageEntry(key,'submission.form',data,false,version);
      persistPageReads([key]).catch(()=>{});
    }
  }
  return data;
}

function clearLocalWarmData() {
  localDetailSnapshot.clear();
  localPdfReads.clear();
}

function reuseLocalPdf(key,load) {
  if (!localPdfReads.has(key)) {
    const pending=Promise.resolve().then(load).catch(error=>{
      if(localPdfReads.get(key)===pending)localPdfReads.delete(key);
      throw error;
    });
    localPdfReads.set(key,pending);
    if(localPdfReads.size>4)localPdfReads.delete(localPdfReads.keys().next().value);
  }
  return localPdfReads.get(key);
}

function openSavedReportPdf(group) {
  const key='report:'+group.reportId+':'+group.version+':'+(group.archive?.attachmentId || 'draft');
  return reuseLocalPdf(key,()=>group.archive
    ? rpcCall('report.archiveFile',{attachmentId:group.archive.attachmentId}).then(file=>({...file,title:'Laporan kegiatan lembur'}))
    : reportGroupPreview(group));
}

function installSubmissionDetails(snapshot) {
  clearLocalWarmData();
  for (const [id,data] of Object.entries(snapshot.submissionDetails || {})) localDetailSnapshot.set(id,data);
}

function requestSpklPrintDate(expected) {
  const dialog=document.createElement('dialog');
  dialog.className='tool-dialog local-spkl-date';
  dialog.innerHTML=`<form method="dialog" class="stack"><h2>Tanggal cetak SPKL</h2>
    ${field('Tanggal SPKL',input('printDate','','type="date" min="'+esc(expected)+'" max="'+esc(expected)+'" required'))}
    <p class="muted">H−7 dari awal lembur · ${dateLabel(expected)}</p>
    <div class="controls"><button class="button" type="button" data-use-spkl-date>Pilih ${dateLabel(expected)}</button>
    <button class="button" value="cancel" formnovalidate>Batal</button><button class="button primary" value="view">Lihat SPKL</button></div></form>`;
  document.body.append(dialog);
  const date=dialog.querySelector('[name=printDate]');
  dialog.querySelector('[data-use-spkl-date]').addEventListener('click',()=>{date.value=expected;date.focus();});
  return new Promise(resolve=>{
    dialog.addEventListener('close',()=>{
      resolve(dialog.returnValue==='view' && date.value===expected ? date.value : null);
      dialog.remove();
    },{once:true});
    dialog.showModal();
  });
}

function overtimeDateRange(row) {
  const dates=row.overtimeDates || [];
  const text=dates.length>1?dateLabel(dates[0])+' – '+dateLabel(dates.at(-1)):dates.length?dateLabel(dates[0]):'—';
  return dates.length?`<span data-sort-value="${esc(dates[0])}" title="${esc(dates.map(dateLabel).join(', '))}">${esc(text)}</span>`:text;
}

function addLocalButtonTips(root) {
  for(const button of root.querySelectorAll('button:not([title])')) {
    const label=(button.getAttribute('aria-label') || button.textContent).trim();
    if(label && !button.matches('[data-add-date]'))button.title=label;
  }
}

const localButtonObserver=new MutationObserver(records=>{
  for (const record of records) for (const node of record.addedNodes) {
    if(node.nodeType!==1)continue;
    if(node.matches('button:not([title],[data-add-date])')){
      const label=(node.getAttribute('aria-label') || node.textContent).trim();
      if(label)node.title=label;
    } else addLocalButtonTips(node);
  }
});
localButtonObserver.observe(document.body,{childList:true,subtree:true});

const localProcessStages = [
  ['request','Pengajuan','file'],
  ['approval','Persetujuan','shield'],
  ['spkl','SPKL terbit','file'],
  ['work','Pelaksanaan lembur','clock'],
  ['report','Laporan','inbox']
];
const localPendingDecisions = new Set(['SUBMITTED','ADMIN_REVIEW','KPA_REVIEW']);
const localSubmissionListDefaults = {status:'',query:'',period:'',page:1,sortIndex:null,sortDirection:'ascending'};

function localRequestProgress(record) {
  const draft = ['DRAFT','REVISION_REQUIRED'].includes(record.status);
  if (draft) return {active:'request',done:[],spkl:null,reports:[]};
  if (localPendingDecisions.has(record.status)) return {active:'approval',done:['request'],spkl:null,reports:[]};
  const approved = (record.final?.details || []).filter(row=>row.decision==='APPROVED' && !row.cancelled);
  if (record.status==='REJECTED' || record.status==='CANCELLED' || (record.final && !approved.length)) {
    const closed = record.status==='CANCELLED' || record.final?.details.some(row=>row.cancelled) ? 'Dibatalkan' : 'Ditolak';
    return {done:['request'],closed,spkl:null,reports:[]};
  }
  if (!approved.length) return {active:'approval',done:['request'],spkl:null,reports:[]};

  const spkl=(navigationCached('document.list',{type:'SPKL'}) || []).find(row=>row.submissionId===record.submissionId);
  const approvedIds=new Set(approved.map(row=>row.approvalDetailId));
  const reports=(navigationCached('report.list') || []).filter(group=>group.rows.some(row=>approvedIds.has(row.approvalDetailId)));
  const done=['request','approval'];
  if (!spkl?.number && !reports.some(group=>group.number)) {
    return {active:spkl?'spkl':null,done,spkl,reports};
  }
  done.push('spkl');

  const submitted=new Set(reports.filter(group=>group.status==='SUBMITTED').flatMap(group=>group.rows.map(row=>row.approvalDetailId)));
  const monitor=(navigationCached('ui.bootstrap')?.reportMonitor || []).filter(row=>spkl?.number && row.number===spkl.number);
  const allReported=approved.every(row=>submitted.has(row.approvalDetailId)) || (monitor.length>0 && monitor.every(row=>row.sent));
  if (allReported) return {done:[...done,'work','report'],spkl,reports};

  const finished=new Set(reports.flatMap(group=>group.rows.filter(row=>row.finished).map(row=>row.approvalDetailId)));
  const snapshotTime=Date.parse(navigationCached('ui.bootstrap')?.updatedAt);
  const now=Number.isFinite(snapshotTime) ? snapshotTime : Date.now();
  const scheduleEnded=approved.every(row=>{
    const end=row.end ? row.end+':00' : '23:59:59';
    return finished.has(row.approvalDetailId) || Date.parse(`${row.date}T${end}+08:00`)<=now;
  });
  return scheduleEnded ? {active:'report',done:[...done,'work'],spkl,reports} : {active:'work',done,spkl,reports};
}

function localRouteStage(route) {
  if (['history','records','personal'].includes(route)) {
    return ui.filters.get(route)?.status==='PENDING' ? 'approval' : 'request';
  }
  return ['request','spkl','report'].includes(route) ? route : null;
}

function localStepAction(key, progress) {
  if (!progress) {
    const canReport=roleRoutes[ui.identity.role]?.includes('report');
    if (key==='report' && !canReport) return null;
    const labels = {request:'Buka daftar pengajuan',approval:'Lihat pengajuan menunggu keputusan',spkl:'Buka daftar SPKL',
      work:canReport?'Lihat tanggal pelaksanaan di Laporan':'Lihat jadwal dalam SPKL',report:'Buka daftar laporan'};
    return {attribute:`data-process-route="${key}"`,label:labels[key]};
  }
  if (key==='spkl' && progress.spkl?.number) {
    return {attribute:`data-spkl="${esc(JSON.stringify(progress.spkl))}"`,label:'Lihat SPKL pengajuan ini'};
  }
  if (key==='request' || (key==='approval' && (progress.hasDecision || progress.active==='approval')) || (key==='work' && progress.done.includes('spkl'))) {
    return {attribute:`data-process-jump="${key==='request'?'request':'approval'}"`,
      label:key==='request'?'Lihat informasi pengajuan':key==='work'?'Lihat jadwal lembur disetujui':'Lihat bagian keputusan'};
  }
  if (key==='report' && progress.reports.length) return {attribute:'data-process-jump="report"',label:'Lihat laporan terkait'};
  return null;
}

function localProcessMarkup({route=ui.route, stage, record, modal=false}={}) {
  const progress=record ? {...localRequestProgress(record),hasDecision:!!record.final} : null;
  const active=progress ? progress.active : stage ?? localRouteStage(route);
  const canReport=roleRoutes[ui.identity.role]?.includes('report');
  const menus=[
    ['Pengajuan',['request','approval']],
    ['SPKL',canReport?['spkl']:['spkl','work']],
    ['Laporan',canReport?['work','report']:['report']]
  ];
  const steps=new Map(localProcessStages.map(([key,label,symbol])=>{
    const closed=key==='approval' && !!progress?.closed;
    const done=progress?.done.includes(key);
    const state=closed?'closed':done?'done':active===key?'active':'next';
    const description=closed?progress.closed:done?'Selesai':state==='active'?'Tahap aktif':progress?'Belum sampai tahap ini':'';
    const action=localStepAction(key,progress);
    const name=[label,description,action?.label].filter(Boolean).join(' · ');
    const contents=`<span class="local-step-icon">${icon(closed?'x':done?'check':symbol,13)}</span><span>${label}</span>`;
    const current=state==='active'?' aria-current="step"':'';
    return [key,`<li data-step-key="${key}" data-step-state="${state}">${action
      ? `<button type="button" class="local-step" ${action.attribute}${current} aria-label="${esc(name)}" title="${esc(action.label)}">${contents}</button>`
      : `<span class="local-step"${current}${description?` title="${esc(description)}"`:''}>${contents}${description?`<span class="sr-only"> · ${esc(description)}</span>`:''}</span>`}</li>`];
  }));
  const groups=menus.map(([label,stages])=>`<div class="local-process-group" data-process-menu="${label}">
    <ol aria-label="Menu ${label}">${stages.map(key=>steps.get(key)).join('')}</ol></div>`).join('');
  return `<nav class="local-process${modal?' local-process-modal':''}" aria-label="Tahap proses lembur" data-process-strip${modal?' data-modal-process':''}><div class="local-process-track">${groups}</div></nav>`;
}

function revealActiveLocalStep(strip) {
  const current=strip?.querySelector('[aria-current=step]');
  if (!current || strip.scrollWidth <= strip.clientWidth) return;
  const rail=strip.getBoundingClientRect(),item=current.getBoundingClientRect();
  if (item.left<rail.left || item.right>rail.right) strip.scrollLeft += (item.left+item.right-rail.left-rail.right)/2;
}

function syncLocalProcessStrip(route,stage,record) {
  const strip=app.querySelector('.workspace > [data-process-strip]');
  if (!strip) return;
  strip.outerHTML=localProcessMarkup({route,stage,record});
  revealActiveLocalStep(app.querySelector('.workspace > [data-process-strip]'));
}

function localProcessReports(record) {
  const {reports}=localRequestProgress(record);
  if (!reports.length) return '';
  return `<details class="panel local-process-reports" data-process-target="report"><summary>Laporan terkait</summary><ul>${reports.map(group=>
    `<li><span>${esc(group.employee)} · ${group.status==='SUBMITTED'?'Terkirim':'Belum terkirim'}</span>
      <button type="button" class="button small" data-monitor-report="${esc(group.reportId)}">Buka laporan</button></li>`).join('')}</ul></details>`;
}

app.addEventListener('click',event=>{
  const action=event.target.closest('[data-process-route],[data-process-jump]');
  if (!action) return;
  const jump=action.dataset.processJump;
  if (jump) {
    const screen=action.closest('.visual-detail-dialog') || app.querySelector('#page');
    const target=screen?.querySelector(`[data-process-target="${jump}"]`) ||
      (jump==='approval'?screen?.querySelector('[data-process-target=request]'):null);
    if (!target) return;
    if (target.tagName==='DETAILS') target.open=true;
    const heading=target.querySelector('h2,summary') || target;
    heading.tabIndex=-1;
    heading.focus({preventScroll:true});
    heading.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    return;
  }
  const key=action.dataset.processRoute;
  const list=ui.identity.role==='PEGAWAI'?'history':'records';
  if (key==='request' || key==='approval') {go(list,{},{processStatus:key==='approval'?'PENDING':''});return;}
  if (key==='work') {go(roleRoutes[ui.identity.role].includes('report')?'report':'spkl',{},{processStage:'work'});return;}
  if (key==='spkl' || key==='report') go(key);
});

function showDashboardStartup(profile) {
  const role=String(profile?.role || '').toUpperCase();
  const previous=ui.identity;
  ui.identity={role:roleRoutes[role]?role:'PEGAWAI',name:profile?.nama || profile?.name || profile?.username || 'SILEMBUR'};
  try {shell('dashboard');} finally {ui.identity=previous;}
  for(const menu of app.querySelectorAll('.topbar,[data-process-strip]'))menu.inert=true;
  const screen=app.querySelector('#page');
  screen.setAttribute('aria-busy','true');
  screen.dataset.startupDashboard='';
  const labels=['Pengajuan','Menunggu keputusan','Disetujui','Laporan belum terkirim','Laporan Terkirim'];
  const kpis=labels.map(label=>`<article class="panel startup-kpi"><span>${label}</span><span class="startup-line" aria-hidden="true"></span></article>`).join('');
  const lines='<div class="startup-panel-lines" aria-hidden="true"><span class="startup-line"></span><span class="startup-line"></span><span class="startup-line"></span></div>';
  screen.innerHTML=heading('Ringkasan lembur','Pengajuan, keputusan, laporan & SPKL')+
    `<p class="inline-loading startup-status" role="status"><span class="silembur-spinner small" aria-hidden="true"></span> Memuat data Dasbor…</p><div class="visual-dashboard compact-dashboard">
      <div class="visual-kpis">${kpis}</div><div class="visual-dashboard-grid">
      <div class="visual-dashboard-main">${section('Daftar Pengajuan',lines)}${section('Monitoring laporan dan dokumentasi',lines)}</div>
      <div class="visual-dashboard-side">${section('Lembur per bulan',lines)}${section('SPKL',lines)}</div></div></div>`;
}

function prepareMasterAfterDashboard() {
  if(ui.identity?.role!=='ADMIN' || navigator.connection?.saveData)return;
  const account=pagesActiveReadAccount(),epoch=navigationEpoch;
  const idle=window.requestIdleCallback?.bind(window) || (task=>setTimeout(task,500));
  idle(()=>{
    if(document.hidden || ui.route!=='dashboard' || ui.rpcActive || account!==pagesActiveReadAccount() || epoch!==navigationEpoch)return;
    rpcCall('master.list',{category:'employees',query:''}).catch(()=>{});
  });
}

function requestHistoryPanel() {
  return '<details class="panel request-history" data-request-history><summary>Riwayat perubahan</summary><div class="panel-body" data-history-body></div></details>';
}

function bindRequestHistory(root,id) {
  const panel=root.querySelector('[data-request-history]');
  if(!panel)return;
  const body=panel.querySelector('[data-history-body]');
  let loaded=false,inFlight=false;
  async function load() {
    if(!panel.open || loaded || inFlight)return;
    inFlight=true;
    body.setAttribute('aria-busy','true');
    body.innerHTML='<p class="muted" role="status">Memuat riwayat…</p>';
    try {
      const record=await rpcCall('submission.get',{submissionId:id});
      if(!body.isConnected)return;
      body.innerHTML=table(['Versi','Revisi','Status','Tanggal'],(record.history || []).map(row=>[
        esc(row.version),esc(row.revision),badge(row.status),dateLabel(row.at)
      ]),'Riwayat perubahan','Belum ada riwayat perubahan.');
      loaded=true;
    } catch(error) {
      if(!body.isConnected)return;
      body.innerHTML=errorHtml(error)+'<p class="retry-row"><button type="button" class="button" data-retry-history>Coba lagi</button></p>';
      body.querySelector('[data-retry-history]').addEventListener('click',load,{once:true});
    } finally {
      inFlight=false;
      if(body.isConnected)body.removeAttribute('aria-busy');
    }
  }
  panel.addEventListener('toggle',load);
}

bootstrapPages();
