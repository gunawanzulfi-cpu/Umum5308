/* Portal Terpadu · perilaku tampilan saja (dokumen desain bagian 4).
 * Tidak memanggil API dan tidak mengubah sesi: hanya membaca PortalSession.current() yang sudah diisi portal.js.
 * Semua teks dari data ditulis dengan textContent. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const ROLE = { admin: 'Admin', kpa: 'KPA', pegawai: 'Pegawai' };
  const DESC = {
    SIPERBA: 'Permintaan barang persediaan dan stok',
    PERJADIN: 'Laporan perjalanan dinas',
    SILEMBUR: 'Pengajuan dan laporan lembur'
  };
  const session = () => (window.PortalSession && PortalSession.current()) || null;
  const watch = (node, attrs, fn) => node && new MutationObserver(fn).observe(node, attrs ? { attributes: true, attributeFilter: attrs } : { childList: true });

  // ---------- Skeleton awal: hilang begitu portal.js menampilkan login atau beranda
  function settle() {
    if (!$('login').hidden || !$('app').hidden) $('boot').hidden = true;
  }
  watch($('login'), ['hidden'], settle);
  watch($('app'), ['hidden'], settle);
  settle();
  setTimeout(() => { $('boot').hidden = true; }, 4000);

  // ---------- Login: tampil/sembunyikan password, status Memeriksa pada tombol, server lambat
  const pw = $('password');
  const toggle = $('pw-toggle');
  toggle.addEventListener('click', () => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    toggle.setAttribute('aria-pressed', String(show));
    toggle.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
    pw.focus();
  });
  $('login-form').addEventListener('submit', () => { pw.type = 'password'; toggle.setAttribute('aria-pressed', 'false'); }, true);
  const button = $('login-button');
  let slowTimer = null;
  watch(button, ['disabled'], () => {
    clearTimeout(slowTimer);
    if (button.disabled) {
      button.textContent = 'Memeriksa…';
      slowTimer = setTimeout(() => {
        if (button.disabled) $('login-status').textContent = 'Server sedang lambat. Mohon tunggu, jangan muat ulang halaman.';
      }, 8000);
    } else {
      button.textContent = 'Masuk';
    }
  });
  const status = $('login-status');
  watch(status, null, () => { status.classList.toggle('info', /^(Memeriksa|Server sedang lambat|Anda sudah keluar)/.test(status.textContent)); });

  // Datang dari aplikasi (sesi habis atau belum masuk): beri tahu tujuan setelah login.
  const next = new URLSearchParams(location.search).get('next') || '';
  const target = Object.keys(DESC).find(name => next.toLowerCase().indexOf('/' + name.toLowerCase() + '/') >= 0);
  if (next) {
    $('next-note').textContent = 'Sesi berakhir atau Anda belum masuk. Setelah masuk, Anda kembali ke ' + (target || 'halaman sebelumnya') + '.';
    $('next-note').hidden = false;
  }

  // ---------- Beranda: sambutan, profil di menu Akun, deskripsi dan slot badge pada kartu
  function initials(name) {
    return String(name || '').replace(/^DEMO\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  }
  function greet() {
    const s = session();
    if (!s || !s.profile) return;
    const p = s.profile;
    const role = ROLE[p.role] || p.role || '';
    $('hello-name').textContent = p.nama || p.username || '';
    $('hello-meta').textContent = [p.jabatan, role, p.tim].filter(Boolean).join(' · ');
    $('avatar').textContent = initials(p.nama);
    const card = $('profile-card');
    const name = document.createElement('strong'); name.textContent = p.nama || '';
    const line = document.createElement('span'); line.textContent = [p.jabatan, role].filter(Boolean).join(' · ');
    const user = document.createElement('span'); user.textContent = [p.username, p.tim].filter(Boolean).join(' · ');
    card.replaceChildren(name, line, user);
  }
  function decorate() {
    document.querySelectorAll('#apps .app-card').forEach(card => {
      if (card.dataset.ui) return;
      card.dataset.ui = '1';
      const title = card.querySelector('strong');
      const key = title ? title.textContent.trim().toUpperCase() : '';
      if (DESC[key]) {
        const desc = document.createElement('span');
        desc.className = 'desc';
        desc.textContent = DESC[key];
        title.after(desc);
      }
      // Slot badge antrean: tersembunyi sampai prototipe menyediakan datanya (tanpa panggilan API baru).
      const badge = document.createElement('span');
      badge.className = 'app-badge';
      badge.hidden = true;
      badge.setAttribute('aria-label', 'Antrean');
      card.append(badge);
    });
  }
  watch($('apps'), null, decorate);
  watch($('app'), ['hidden'], () => { if (!$('app').hidden) greet(); });
  if (window.PortalSession) PortalSession.onChange(greet);
  greet();
  decorate();

  // ---------- Menu Akun dan navigasi bawah (mobile)
  const account = $('account');
  const navHome = $('nav-home');
  const navAccount = $('nav-account');
  function markNav(which) {
    navHome.toggleAttribute('aria-current', which === 'home');
    navAccount.toggleAttribute('aria-current', which === 'account');
    if (which === 'home') navHome.setAttribute('aria-current', 'page');
    if (which === 'account') navAccount.setAttribute('aria-current', 'page');
  }
  navHome.addEventListener('click', () => {
    account.open = false;
    const tab = document.querySelector('.tab[data-view="apps"]');
    if (tab) tab.click();
    markNav('home');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  navAccount.addEventListener('click', () => {
    account.open = !account.open;
    markNav(account.open ? 'account' : 'home');
  });
  account.addEventListener('toggle', () => { if (!account.open) markNav('home'); });
  document.addEventListener('click', event => {
    if (account.open && !account.contains(event.target) && !navAccount.contains(event.target)) account.open = false;
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && account.open) { account.open = false; account.querySelector('summary').focus(); }
  });
  account.querySelectorAll('.menu button').forEach(item => item.addEventListener('click', () => { account.open = false; }));

  // ---------- Koneksi
  function net() {
    const box = $('net-status');
    box.hidden = navigator.onLine;
    box.textContent = navigator.onLine ? '' : 'Anda sedang offline. Periksa koneksi internet; halaman akan bisa dipakai lagi saat tersambung.';
  }
  window.addEventListener('online', net);
  window.addEventListener('offline', net);
  net();
})();
