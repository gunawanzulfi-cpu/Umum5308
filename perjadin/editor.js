const activePerjadinYear = perjadinDashboard.year;
const signatureAvailability = new Map();
const listWorkingPerjadin = () => perjadinEditor.drafts();
let perjadinDataRevision = 0;
let detailOwner;
let detailRequest;

function hasPerjadinDetails() {
  return detailOwner === currentUser && Boolean(currentUser);
}

function ensurePerjadinDetails() {
  const user = currentUser;
  if (!user || !portalOn() || hasPerjadinDetails()) return Promise.resolve();
  if (detailRequest?.user === user) return detailRequest.promise;
  const promise = portal.callApp(API_URL,'getAll',{}).then(data => {
    if (currentUser !== user) throw Error('Sesi PERJADIN berubah.');
    if (!Array.isArray(data.reports) || !Array.isArray(data.pegawai) || !data.me) throw Error('Data laporan tidak tersedia.');
    state.pegawai = data.pegawai;
    state.reports = data.reports;
    user.nip = data.me.nip || '';
    user.profileMedia = data.me.profileMedia === true;
    if (!state.currentId) state.currentId = state.reports.find(report => !report.deleted)?.id || null;
    detailOwner = user;
    renderDash();
  }).finally(() => { if (detailRequest?.promise === promise) detailRequest = undefined; });
  detailRequest = {user,promise};
  return promise;
}

function perjadinBookings(report) {
  if (report?.pegawai_idx == null || report.pegawai_idx < 0) return [];
  return state.reports.filter(row => !row.deleted && row.id !== report.id &&
    String(row.pegawai_idx) === String(report.pegawai_idx) && row.tgl_berangkat)
    .map(row => ({id:row.id,start:row.tgl_berangkat,end:row.tgl_kembali || row.tgl_berangkat,
      type:row.jenis,title:row.judul_kegiatan || 'Laporan perjalanan dinas'}));
}

function editablePerjadin() {
  return Boolean(currentUser && ['admin','pegawai'].includes(currentUser.portalRole || currentUser.role));
}

function sharedSignatureAccount(index) {
  const employee = getPeg(index);
  return portalOn() && currentUser?.profileMedia && employee.nip && String(employee.nip) === String(currentUser.nip)
    ? String(employee.nip) : '';
}

function canSignPerjadin(index) {
  if (!currentUser?.profileMedia) return Boolean(getPeg(index).ttd);
  return signatureAvailability.get(sharedSignatureAccount(index)) === true;
}

function signaturePending(index) {
  const account = sharedSignatureAccount(index);
  return Boolean(account && signatureAvailability.get(account) !== true && signatureAvailability.get(account) !== false);
}

function requestPerjadinSignature(index) {
  const account = sharedSignatureAccount(index);
  if (!account || signatureAvailability.has(account) || !window.PortalProfileMedia) return;
  signatureAvailability.set(account, null);
  window.PortalProfileMedia.get('signature').then(result => {
    if (String(currentUser?.nip) !== account) return;
    signatureAvailability.set(account, Boolean(result?.source));
    perjadinEditor.syncSignature();
  }).catch(() => {
    if (String(currentUser?.nip) !== account) return;
    signatureAvailability.set(account, false);
    perjadinEditor.syncSignature();
  });
}

async function savePerjadinReport(report) {
  if (!editablePerjadin()) throw Error('Akun Anda hanya dapat melihat laporan.');
  const missing = getMissingReportFields(report);
  if (missing.length) throw Error('Lengkapi laporan dahulu. ' + missing[0]);
  const ordinaryIssue = perjadinOrdinary.issues(report)[0];
  if (ordinaryIssue) throw Error(ordinaryIssue[1]);
  if (report.ttd_enabled && !canSignPerjadin(report.pegawai_idx)) throw Error('Tanda tangan elektronik belum tersedia.');
  const conflict = perjadinBookings(report).find(row => row.start <= report.tgl_kembali && row.end >= report.tgl_berangkat);
  if (conflict) throw Error('Tanggal bertabrakan dengan ' + conflict.title + '. Pilih rentang lain.');
  const payload = JSON.parse(JSON.stringify({...report,status:'final',updated:Date.now()}, (key,value) => key.startsWith('_') ? undefined : value));
  const owner = currentUser;
  setSaveStatus('saving');
  let result;
  try { result = await apiPostNet({action:'saveReport',report:payload},0,true); }
  catch (error) {
    if (owner === currentUser) setSaveStatus('error');
    throw error;
  }
  if (currentUser !== owner) throw Error('Sesi berubah saat laporan disimpan.');
  const saved = result?.report;
  if (!saved || saved.id !== report.id) {
    setSaveStatus('error');
    throw Error('Server belum mengonfirmasi penyimpanan laporan.');
  }
  const index = state.reports.findIndex(row => row.id === saved.id);
  if (index < 0) state.reports.push(saved);
  else state.reports[index] = saved;
  perjadinDataRevision++;
  setSaveStatus('saved');
  perjadinDashboard.dataChanged();
  prefetchReportImages(saved);
  return saved;
}

function savedPerjadinReport(id) {
  return state.reports.find(item => item.id === id && !item.deleted);
}

function printPerjadinReport(id) {
  const report = savedPerjadinReport(id);
  if (!report) return;
  return perjadinOrdinary.print(report).catch(error => toast(error.message,'error'));
}

function leavePerjadinForPortal() {
  if (perjadinEditor.busy()) { toast('Tunggu hingga proses laporan selesai.', 'warn'); return; }
  const go = () => location.assign(PORTAL_BASE + 'portal/');
  if (document.getElementById('v-editor').classList.contains('on')) {
    openModal('Kembali ke Portal?', 'Anda akan meninggalkan editor laporan.', go, 'Kembali ke Portal');
  } else go();
}

const perjadinEditor = (() => {
  const {icon,bindBackdropDismissal,nameWithoutTitle,createComboboxes} = perjadinDashboard;
  const employeeCombobox = createComboboxes(icon('down'),icon('check'));
  const supervisionLabel = 'Supervisi >8 jam';
  const originalCurrentReport = currentReport;
  const originalPersist = persist;
  const originalSetView = setView;
  const originalNavTo = navTo;
  const drafts = new Map();
  let working = null;
  let preparingPhotos = 0;
  currentReport = () => working?.id === state.currentId ? working : originalCurrentReport();

    const field = id => document.getElementById(id);
    const originalCloseModal = closeModal;
    const editorReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const editableModalFields = {
      'keg-modal-bg': ['keg-w1','keg-w2','keg-tgl','keg-mas','keg-sol'],
      'self-edit-bg': ['se-username','se-password','se-password2']
    };
    const modalInitialValues = new Map();
    const originalRenderEditor = renderEditor;
    const originalOnForm = onForm;
    const originalAutofill = autofill;
    const originalRenderPegSelect = renderPegSelect;
    const originalUpdateOptionalSectionsUI = updateOptionalSectionsUI;
    const originalExportWord = exportWord;
    const originalNewReportObj = newReportObj;
    const originalPilihJenis = pilihJenis;
    const originalOpenKegModal = openKegModal;
    const originalSaveKegModal = saveKegModal;
    const printIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11h1"/></svg>';
    const saveIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M5 3h12l4 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M7 3v6h9V3 M7 21v-8h10v8"/></svg>';
    document.body.classList.add('local-editor');
    let officialSaved = false;
    let dirty = false;
    let restoring = false;
    let saving = false;
    let editorDetailsState = '';
    let revision = 0;
    let saveError = '';
    let activeSection = 2;
    let stepJumpTimer;
    let returnAfterDiscard;
    let validationRequested = false;
    let requestedDateWithoutEmployee = false;
    let validationSequence = 0;
    const markedFields = new Map();
    const sections = [
      [2, 'Data perjalanan'], [5, 'Rincian kegiatan'], [1, 'Dokumentasi']
    ];
    newReportObj = () => ({ ...originalNewReportObj(), kegiatan: [], include_hasil: false, include_saran: false });

    function availableSchedule(report = currentReport()) { return perjadinBookings(report); }

    function scheduleIssue(report = currentReport()) {
      if (!report?.tgl_berangkat || !report.tgl_kembali) return '';
      const overlap = availableSchedule(report).find(trip => trip.start <= report.tgl_kembali && trip.end >= report.tgl_berangkat);
      return overlap ? 'Tanggal bertabrakan dengan ' + overlap.title + '. Pilih rentang lain.' : '';
    }

    function canPrint() {
      return officialSaved && !dirty && !saving && !preparingPhotos;
    }

    function celebrateSave() {
      if (editorReducedMotion.matches) return;
      const button = field('local-save-report');
      const burst = document.createElement('span');
      burst.className = 'local-save-burst';
      burst.setAttribute('aria-hidden', 'true');
      button.querySelector('.local-save-burst')?.remove();
      button.append(burst);
      button.classList.add('is-celebrating');
      const offsets = [[-12,-9], [-5,-14], [6,-12], [13,-7], [15,4], [7,12], [-4,12], [-12,8]];
      const animations = offsets.map(([x, y]) => {
        const spark = document.createElement('span');
        spark.className = 'local-save-spark';
        burst.append(spark);
        return spark.animate([
          { translate:'0 -50%', scale:'.4', opacity:0 },
          { scale:'1.15', opacity:1, offset:.2 },
          { translate:x + 'px ' + (y - 1.5) + 'px', scale:'.4', opacity:0 }
        ], { duration:520, easing:'cubic-bezier(.2,.75,.25,1)' }).finished;
      });
      Promise.allSettled(animations).then(() => {
        if (!burst.isConnected) return;
        burst.remove();
        button.classList.remove('is-celebrating');
      });
    }

    function updateCommands() {
      const save = field('local-save-report');
      if (!save) return;
      save.disabled = saving || Boolean(preparingPhotos || editorDetailsState) || canPrint();
      save.setAttribute('aria-busy', String(saving));
      save.querySelector('.local-save-icon').hidden = saving;
      save.querySelector('.local-spinner').hidden = !saving;
      field('local-save-label').textContent = saving ? 'Menyimpan…' : 'Simpan Laporan';
      field('local-print-report').hidden = !canPrint();
      field('local-word-report').hidden = !canPrint();
      field('local-view-pdf').hidden = !canPrint();
      field('local-download-pdf').hidden = !canPrint();
      field('local-remove-report').hidden = !officialSaved;
      field('local-more-actions').hidden = !officialSaved;
      const label = field('local-save-state');
      label.classList.toggle('is-error', Boolean(saveError || markedFields.size));
      if (saveError) label.textContent = saveError;
      else if (markedFields.size) label.textContent = 'Periksa isian yang ditandai.';
      else if (saving) label.textContent = 'Menyimpan laporan…';
      else if (editorDetailsState === 'error') label.textContent = 'Data pegawai dan jadwal belum termuat.';
      else if (preparingPhotos) label.textContent = 'Menyiapkan dokumentasi…';
      else if (canPrint()) label.textContent = 'Laporan tersimpan';
      else label.textContent = dirty ? 'Isian sementara' : 'Laporan belum disimpan';
    }

    persist = function () {
      if (!working) { if (currentReport()) originalPersist(); return; }
      if (restoring || state.currentId !== working.id) return;
      dirty = true;
      saveError = '';
      revision++;
      drafts.set(working.id, working);
      setSaveStatus('draft');
      updateDateField();
      updateCommands();
    };

    const reportFieldNotes = {
      'Jenis perjalanan dinas': ['jenis-grid', 'Pilih jenis perjalanan.'],
      'Judul kegiatan': ['f-judul', 'Isi judul kegiatan.'],
      'Nama pegawai': ['local-employee-trigger', 'Pilih nama pegawai.'],
      'Tempat asal': ['f-dari', 'Isi tempat asal.'],
      'Tempat tujuan': ['f-tujuan', 'Isi tempat tujuan.'],
      'Tanggal berangkat': ['local-trip-trigger', 'Pilih tanggal berangkat.'],
      'Tanggal kembali': ['local-trip-trigger', 'Pilih tanggal kembali.'],
      'Tanggal kembali tidak boleh lebih awal dari tanggal berangkat': ['local-trip-trigger', 'Tanggal kembali harus sama atau setelah tanggal berangkat.'],
      'Hasil / capaian': ['f-hasil', 'Isi rangkuman hasil.'],
      'Saran / rekomendasi': ['f-saran', 'Isi saran atau rekomendasi.']
    };

    function reportErrors(report) {
      const errors = new Map();
      function add(mark, focus, placement, message, after = false) {
        if (!mark || !focus || !placement) return;
        if (!errors.has(mark)) errors.set(mark, { focus, placement, messages: [], after });
        const messages = errors.get(mark).messages;
        if (!messages.includes(message)) messages.push(message);
      }
      const list = field('keg-list');
      const rows = [...list.querySelectorAll('.keg-card')];
      const addRow = field('sec-5').querySelector('.keg-add-btn');
      for (const original of getMissingReportFields(report)) {
        const message = original.replace(/\s*\(Step \d+[^)]*\)$/, '');
        if (Object.hasOwn(reportFieldNotes, message)) {
          const [id, note] = reportFieldNotes[message];
          if (editorDetailsState && (id === 'local-employee-trigger' || id === 'local-trip-trigger')) continue;
          const target = field(id);
          const wrapper = target.closest('.field, .local-date-field, .local-kind-field');
          const singleDay = report.jenis !== 'c' && (message === 'Tanggal berangkat' || message === 'Tanggal kembali');
          add(target, id === 'jenis-grid' ? target.querySelector('button') : target, wrapper,
            singleDay ? 'Pilih tanggal perjalanan.' : note);
        } else if (message.startsWith('TTD pegawai belum diunggah')) {
          const toggle = field('f-ttd-enable');
          const wrapper = toggle.closest('.ttd-toggle-field');
          add(wrapper, toggle, wrapper, 'Pilih pegawai yang memiliki TTD atau nonaktifkan tanda tangan elektronik.');
        } else {
          const rowNumber = /^Baris kegiatan (\d+):/.exec(message);
          const row = rowNumber && rows[Number(rowNumber[1]) - 1];
          const needed = message.startsWith('Rincian kegiatan:');
          const partial = needed && rows[0];
          const mark = row || partial || list;
          const focus = (row || partial || rows[0])?.querySelector('.keg-card-act') || addRow;
          const note = !needed ? message : rows.length
            ? 'Lengkapi uraian dan tindak lanjut pada minimal satu rincian kegiatan.'
            : 'Tambahkan minimal satu rincian dengan uraian dan tindak lanjut.';
          add(mark, focus, mark, note, mark === list);
        }
      }
      for (const [id,message] of perjadinOrdinary.issues(report)) {
        const target = field(id);
        const schedule = id === 'local-524-days';
        let invalidRow = null;
        if (id === 'keg-list') {
          const index = (report.kegiatan || []).findIndex(row => !row.tgl || row.tgl < report.tgl_berangkat || row.tgl > report.tgl_kembali);
          invalidRow = rows[index] || rows[0];
        }
        const focus = schedule ? target?.querySelector('button:not(.is-complete)') : invalidRow?.querySelector('.keg-card-act') || target;
        add(invalidRow || target, focus, invalidRow || (schedule ? target?.closest('.card-h') : target?.closest('.field')), message, schedule);
      }
      const overlap = scheduleIssue(report);
      if (overlap) {
        const date = field('local-trip-trigger');
        add(date, date, date.closest('.local-date-field'), overlap);
      }
      return errors;
    }

    function updateReportValidation(errors, moveFocus) {
      for (const [mark, entry] of markedFields) {
        if (errors.has(mark) && entry.focus === errors.get(mark).focus) continue;
        mark.removeAttribute('aria-invalid');
        const ids = (entry.focus.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== entry.note.id);
        if (ids.length) entry.focus.setAttribute('aria-describedby', ids.join(' '));
        else entry.focus.removeAttribute('aria-describedby');
        entry.note.remove();
        markedFields.delete(mark);
      }
      for (const [mark, { focus, placement, messages, after }] of errors) {
        let entry = markedFields.get(mark);
        if (!entry) {
          const note = document.createElement('p');
          note.className = 'local-field-note';
          note.id = 'local-field-note-' + (++validationSequence);
          if (after) placement.after(note);
          else placement.append(note);
          focus.setAttribute('aria-describedby', [focus.getAttribute('aria-describedby'), note.id].filter(Boolean).join(' '));
          mark.setAttribute('aria-invalid', 'true');
          entry = { focus, note };
          markedFields.set(mark, entry);
        }
        const message = messages.join(' ');
        if (entry.note.textContent !== message) entry.note.textContent = message;
      }
      if (moveFocus && markedFields.size) {
        const [first] = [...markedFields.keys()].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
        const { focus } = markedFields.get(first);
        const details = focus.closest('details');
        if (details) details.open = true;
        focus.focus({ preventScroll: true });
        focus.scrollIntoView({ block:'center', behavior:'instant' });
        if (!editorReducedMotion.matches) first.animate(
          [{ translate:'0' }, { translate:'-3px' }, { translate:'3px' }, { translate:'-2px' }, { translate:'0' }],
          { duration:210, easing:'ease-out' }
        );
      }
      updateCommands();
      return Boolean(markedFields.size);
    }

    async function saveOfficially() {
      if (saving || preparingPhotos || editorDetailsState || canPrint() || !working) return;
      validationRequested = true;
      updateDateField();
      if (renderStepNav(true)) return;
      validationRequested = false;
      const report = working;
      const owner = currentUser;
      const version = revision;
      saveError = '';
      saving = true;
      setSaveStatus('saving');
      field('v-editor').inert = true;
      updateCommands();
      let savedSuccessfully = false;
      try {
        const saved = await savePerjadinReport(report);
        officialSaved = true;
        dirty = revision !== version;
        if (dirty) {
          syncReportPhotoUrls(report,saved);
        } else {
          working = structuredClone(saved);
          drafts.delete(saved.id);
          renderDokumentasi();
          perjadinOrdinary.refresh(working);
        }
        savedSuccessfully = true;
        toast('Laporan tersimpan.');
      } catch (error) {
        if (currentUser === owner) {
          saveError = error.message;
          drafts.set(report.id,report);
          setSaveStatus('error');
        }
      } finally {
        saving = false;
        field('v-editor').inert = false;
        updateCommands();
        if (savedSuccessfully && working?.id === report.id) celebrateSave();
      }
    }

    function printSaved() {
      if (canPrint() && working) printPerjadinReport(working.id);
    }

    function viewSavedPdf(download = false) {
      if (!canPrint() || !working) return;
      const report = savedPerjadinReport(working.id);
      if (!report) return;
      field('local-more-actions').open = false;
      Promise.resolve(perjadinOrdinary.view(report,download)).catch(error => toast(error.message,'error'));
    }

    function updateDateField() {
      const trigger = field('local-trip-trigger');
      const report = currentReport();
      if (!trigger || !report) return;
      const loading = editorDetailsState === 'loading';
      trigger.disabled = Boolean(editorDetailsState);
      trigger.setAttribute('aria-busy', String(loading));
      if (report.pegawai_idx >= 0) requestedDateWithoutEmployee = false;
      const employeeHint = requestedDateWithoutEmployee ? 'Pilih pegawai sebelum memilih tanggal.' : '';
      const first = report.tgl_berangkat;
      const last = report.tgl_kembali;
      const dateLabel = first && last && last !== first ? fmtTglShort(first) + ' – ' + fmtTglShort(last)
        : first ? fmtTgl(first) : (report.jenis === 'c' ? 'Pilih tanggal realisasi' : 'Tanggal perjalanan');
      field('local-trip-range').textContent = loading ? 'Memuat jadwal…' : employeeHint || dateLabel;
      field('local-trip-required').hidden = Boolean(editorDetailsState || (first && last) || employeeHint);
      const fieldLabel = report.jenis === 'c' ? 'Realisasi pelaksanaan' : 'Tanggal perjalanan';
      trigger.setAttribute('aria-label', loading ? 'Memuat jadwal perjalanan' : fieldLabel + ', wajib diisi' + (first && !employeeHint ? '. ' + dateLabel : ''));
      const days = first && last ? Math.round((Date.parse(last) - Date.parse(first)) / 86400000) + 1 : 0;
      field('local-trip-duration').textContent = days > 0 && !employeeHint ? days + ' hari' : '';
      const issue = scheduleIssue(report);
      if (!validationRequested) trigger.setAttribute('aria-invalid', Boolean(issue));
      trigger.classList.toggle('needs-employee', Boolean(employeeHint));
      const feedback = field('local-trip-error');
      feedback.classList.toggle('sr-only', Boolean(employeeHint));
      feedback.textContent = employeeHint || (validationRequested ? '' : issue);
    }

    function closeCalendar() {
      perjadinOrdinary.closePicker();
    }

    function combineTravelFields(dates) {
      const card = field('sec-2');
      const body = card.querySelector('.card-b');
      const title = field('f-judul').closest('.field');
      const employeeSelect = field('sel-peg');
      const employee = employeeSelect.closest('.field');
      const employeeLabel = employee.querySelector('label');
      const identity = document.createElement('details');
      identity.className = 'local-identity local-travel-wide';
      identity.innerHTML = '<summary>Rincian identitas pegawai</summary><div class="g3"></div>';
      const identityFields = identity.lastElementChild;
      ['af-nip', 'af-jbt', 'af-gol'].forEach(id => identityFields.append(field(id).closest('.field')));
      const signature = field('sec-3').querySelector('.ttd-toggle-field');
      signature.removeAttribute('style');
      signature.classList.add('local-trip-signature','local-travel-third');
      signature.firstElementChild.remove();
      const signatureText = signature.querySelector('.ttd-toggle-txt');
      signatureText.textContent = 'TTD';
      signatureText.parentElement.prepend(signatureText);
      const signatureToggle = field('f-ttd-enable');
      signatureToggle.setAttribute('role', 'switch');
      signatureToggle.setAttribute('aria-label', 'TTD elektronik');
      signatureToggle.addEventListener('change', () => renderStepNav());
      dates.classList.add('local-travel-third');
      const kind = field('jenis-grid');
      kind.setAttribute('role', 'group');
      kind.setAttribute('aria-label', 'Jenis perjalanan dinas');
      const kindField = document.createElement('div');
      kindField.className = 'local-kind-field';
      kindField.append(kind);
      card.querySelector('.card-h').innerHTML = '<h2>1. Data perjalanan</h2>';
      body.classList.add('local-travel-grid');
      title.style.marginTop = '';
      title.classList.add('local-travel-wide');
      employee.classList.add('local-travel-third', 'local-employee');
      employeeLabel.classList.add('sr-only');
      employeeLabel.textContent = 'Nama pegawai';
      employeeSelect.setAttribute('aria-label', 'Nama pegawai, wajib diisi');
      employeeSelect.dataset.editable = '';
      employeeSelect.dataset.inlineSearch = '';
      employeeSelect.dataset.wide = '';
      field('f-judul').removeAttribute('placeholder');
      field('f-tujuan').removeAttribute('placeholder');
      const moved = ['f-dari', 'f-tujuan', 'f-moda', 'f-lama', 'f-tgl-brg', 'f-tgl-kmb'].map(id => {
        const input = field(id);
        const wrapper = input.closest('.field');
        wrapper.querySelector('label').htmlFor = id;
        return wrapper;
      });
      moved[3].hidden = true;
      [title, employee, ...identityFields.children].forEach(wrapper => {
        wrapper.querySelector('label').htmlFor = wrapper.querySelector('input, select').id;
      });
      body.append(title, kindField, employee, dates, signature, ...moved, identity);
      const employeeTrigger = employeeCombobox.mount(employeeSelect);
      employeeTrigger.id = 'local-employee-trigger';
      employeeLabel.htmlFor = employeeTrigger.id;
      const transport = field('f-moda');
      transport.setAttribute('aria-label','Moda transportasi');
      const transportField = transport.closest('.field');
      transportField.classList.add('local-transport');
      const transportTrigger = employeeCombobox.mount(transport);
      transportTrigger.id = 'local-transport-trigger';
      transportField.querySelector('label').htmlFor = transportTrigger.id;
      transport.addEventListener('change',() => transportField.toggleAttribute('data-empty',!transport.value));
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.id = 'local-employee-retry';
      retry.textContent = 'Coba muat ulang pegawai dan jadwal';
      retry.hidden = true;
      retry.onclick = () => { if (working && editorDetailsState === 'error') loadEditorDetails(working); };
      employee.append(retry);
      field('sec-3').remove();
      field('sec-4').remove();
      employeeSelect.addEventListener('change', closeCalendar);
    }

    renderJenisGrid = function () {
      const grid = field('jenis-grid');
      if (grid.firstElementChild) return;
      Object.entries(JENIS_MAP).forEach(([key, item]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'jcard';
        button.dataset.j = key;
        button.title = item.desc;
        button.innerHTML = '<div class="jcode">MAK ' + escHtml(item.kode) + '</div><div class="jtitle">' +
          escHtml(key === 'a' ? 'Translok ≤ 8 jam' : key === 'b' ? supervisionLabel : item.title) + '</div>';
        button.onclick = () => pilihJenis(key);
        grid.append(button);
      });
    };

    function updateTransport(report) {
      if (!report) return;
      const select = field('f-moda');
      const ordinary = perjadinOrdinary.isC(report);
      const values = ordinary ? ['Laut','Udara','Darat','Kombinasi'] : ['Darat','Laut','Udara','Kombinasi'];
      if (select.dataset.ordinary !== String(ordinary)) {
        select.dataset.ordinary = String(ordinary);
        const placeholder = new Option('Pilih moda transportasi','');
        placeholder.hidden = true;
        select.replaceChildren(...(ordinary ? [placeholder] : []), ...values.map(value => new Option(value,value)));
      }
      report.moda = values.includes(report.moda) ? report.moda : ordinary ? '' : 'Darat';
      select.value = report.moda;
      select.closest('.local-transport').toggleAttribute('data-empty',!select.value);
      employeeCombobox.sync(select);
      field('local-transport-trigger').setAttribute('aria-required', String(ordinary));
    }

    function changeTripType(report, key, acrossCodes) {
      if (acrossCodes) {
        report.kegiatan = [];
        delete report.surat_tugas;
        delete report.kronologi;
        delete report.tanpa_hotel;
        delete report.realisasi_dari_surat;
        delete report.perjalanan_dikecualikan;
        report.moda = key === 'c' ? '' : report.moda || 'Darat';
      }
      originalPilihJenis(key);
      updateTransport(report);
      if (perjadinOrdinary.syncTrips(report)) { renderKegBody(); buildPv(); }
      perjadinOrdinary.refresh(report);
      renderStepNav();
      closeCalendar();
      updateDateField();
    }

    pilihJenis = function (key) {
      const report = currentReport();
      if (!report || report.jenis === key || saving) return;
      if (preparingPhotos) { toast('Tunggu hingga foto selesai diproses.', 'warn'); return; }
      const ordinary = perjadinOrdinary.isC(report);
      const acrossCodes = (key === 'c') !== ordinary;
      const hasRange = ordinary && report.tgl_berangkat && report.tgl_kembali && report.tgl_berangkat !== report.tgl_kembali;
      const hasAssignment = ordinary && (Object.values(report.surat_tugas || {}).some(Boolean) ||
        report.kronologi?.alasan?.trim() || report.kronologi?.rute?.trim() || report.kronologi?.bukti?.length ||
        report.tanpa_hotel?.aktif || hasRange);
      if (acrossCodes && (report.kegiatan?.length || hasAssignment)) {
        closeCalendar();
        const message = ordinary
          ? 'Rincian kegiatan dan isian khusus 524111 akan dihapus dari editor.' +
            (hasRange ? ' Tanggal perjalanan akan menjadi satu hari mengikuti tanggal berangkat.' : '')
          : 'Rincian kegiatan yang sudah diisi akan dihapus dari editor.';
        openModal('Ganti jenis perjalanan?', message, () => {
          if (currentReport() === report && !saving && !preparingPhotos) changeTripType(report,key,true);
        }, 'Ganti jenis', {destructive:true});
        return;
      }
      changeTripType(report,key,acrossCodes);
    };

    function installUnitCombobox(units) {
      const shell = field('local-unit');
      const input = field('local-keg-unit');
      const trigger = field('local-unit-trigger');
      const menu = field('local-unit-menu');
      const search = field('local-unit-search');
      const list = field('local-unit-options');
      let active = -1;
      function sync() {
        trigger.firstElementChild.textContent = input.value || 'Pilih satuan';
        trigger.setAttribute('aria-label', 'Satuan, ' + (input.value || 'Pilih satuan'));
      }
      function close(restoreFocus = false) {
        if (menu.hidden) return;
        menu.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
        search.setAttribute('aria-expanded', 'false');
        search.removeAttribute('aria-activedescendant');
        if (restoreFocus) trigger.focus({ preventScroll: true });
      }
      function setActive(index) {
        const options = [...list.children];
        if (!options.length) return;
        active = (index + options.length) % options.length;
        options.forEach((option, i) => option.toggleAttribute('data-active', i === active));
        const option = options[active];
        search.setAttribute('aria-activedescendant', option.id);
        if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
        else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
          list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
        }
      }
      function choose(value) {
        input.value = value;
        sync();
        close(true);
        input.dispatchEvent(new Event('input', { bubbles:true }));
      }
      function render() {
        const value = search.value.trim();
        const normalized = value.toLocaleLowerCase('id');
        const options = units.filter(unit => unit.toLocaleLowerCase('id').includes(normalized))
          .map(unit => [unit, unit]);
        if (value && !units.some(unit => unit.toLocaleLowerCase('id') === normalized)) options.push([value, 'Gunakan “' + value + '”']);
        if (!value && input.value && !units.includes(input.value)) options.unshift([input.value, input.value]);
        if (!value && input.value) options.push(['', 'Kosongkan satuan']);
        list.replaceChildren(...options.map(([unit, label], index) => {
          const option = document.createElement('button');
          option.type = 'button';
          option.tabIndex = -1;
          option.id = 'local-unit-option-' + index;
          option.role = 'option';
          option.textContent = label;
          option.setAttribute('aria-selected', unit === input.value);
          option.onclick = () => choose(unit);
          return option;
        }));
        list.scrollTop = 0;
        active = Math.max(0, options.findIndex(([unit]) => unit === input.value));
        setActive(active);
      }
      function open() {
        search.value = '';
        menu.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        search.setAttribute('aria-expanded', 'true');
        render();
        search.focus({ preventScroll:true });
      }
      trigger.onclick = () => menu.hidden ? open() : close(true);
      trigger.onkeydown = event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        open();
      };
      search.oninput = render;
      search.onkeydown = event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          event.preventDefault();
          close(true);
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          setActive(active + (event.key === 'ArrowDown' ? 1 : -1));
        } else if (event.key === 'Enter') {
          event.preventDefault();
          list.children[active]?.click();
        }
      };
      shell.addEventListener('focusout', event => { if (!shell.contains(event.relatedTarget)) close(); });
      document.addEventListener('pointerdown', event => { if (!shell.contains(event.target)) close(); }, true);
      return { trigger, setValue(value) { input.value = value; sync(); close(); } };
    }

    const activityScopes = {
      ...perjadinOrdinary.scopes,
      pendataan: {
        label: 'Pendataan',
        volume: [
          amount => `Hasil pendataan di lapangan meliputi ${amount}.`,
          amount => `Hasil pendataan mencakup keterangan yang diperoleh dari ${amount}.`,
          amount => `Hasil pendataan yang dihimpun selama kegiatan ini mencakup keterangan dari ${amount}.`
        ],
        activity: [
          { key: 'kunjungan', label: 'Wawancara responden', lines: [
            'Mewawancarai responden dan mencatat jawaban pada kuesioner sesuai pertanyaan survei.',
            'Mewawancarai responden secara langsung dan mencatat jawaban sesuai butir pada kuesioner.',
            'Mewawancarai responden secara langsung untuk memperoleh keterangan yang dibutuhkan dalam pendataan. Pertanyaan yang belum dipahami dijelaskan kembali, lalu jawaban responden dicatat pada bagian kuesioner yang sesuai.'
          ], action: ['Periksa kelengkapan jawaban', [
            'Memeriksa kelengkapan jawaban pada kuesioner.',
            'Meninjau kelengkapan jawaban dan menandai isian yang masih perlu dikonfirmasi.',
            'Meninjau kembali jawaban yang tercatat pada kuesioner. Butir yang belum lengkap atau masih memerlukan penjelasan ditandai untuk dikonfirmasi pada tindak lanjut berikutnya.'
          ]] },
          { key: 'kunjungan_lapangan', label: 'Kunjungan lapangan', lines: [
            'Mengunjungi lokasi sampel untuk mengumpulkan data langsung dari responden.',
            'Mengunjungi lokasi sampel untuk menemui responden dan mengumpulkan keterangan sesuai butir pertanyaan pada kuesioner.',
            'Mendatangi lokasi sampel untuk menemui responden dan menghimpun keterangan secara langsung. Informasi yang disampaikan dicatat pada bagian kuesioner yang sesuai agar hasil kunjungan dapat ditinjau kembali.'
          ], action: ['Catat hasil kunjungan', [
            'Mencatat hasil kunjungan lapangan pada catatan pendataan.',
            'Mencatat hasil kunjungan dan merangkum informasi yang masih perlu dikonfirmasi.',
            'Merangkum keterangan yang diperoleh selama kunjungan pada catatan lapangan. Informasi yang masih memerlukan penjelasan dicatat agar dapat dikonfirmasi kembali.'
          ]] },
          { key: 'kunjungan_ulang', label: 'Kunjungan ulang', lines: [
            'Melakukan kunjungan ulang untuk melengkapi isian pada kuesioner.',
            'Kembali menemui responden untuk mengonfirmasi jawaban dan melengkapi isian yang masih kosong.',
            'Melakukan kunjungan ulang ke lokasi sampel untuk menindaklanjuti pendataan sebelumnya. Wawancara lanjutan difokuskan pada jawaban yang memerlukan konfirmasi dan pertanyaan yang belum terisi pada kuesioner.'
          ], action: ['Perbarui catatan kunjungan', [
            'Memperbarui catatan kunjungan dengan keterangan tambahan.',
            'Memperbarui catatan kunjungan berdasarkan informasi yang diperoleh dari responden.',
            'Memasukkan keterangan dari kunjungan ulang ke catatan pendataan. Jawaban yang telah dikonfirmasi dicocokkan dengan isian sebelumnya agar perubahan dapat ditelusuri.'
          ]] }
        ],
        obstacles: [
          { key: 'k_responden', label: 'Responden sulit ditemui', lines: [
            'Responden belum dapat ditemui saat kunjungan ke lokasi sampel.',
            'Wawancara belum dapat dilaksanakan karena responden belum dapat ditemui pada waktu kunjungan.',
            'Responden belum dapat ditemui saat kunjungan ke lokasi sampel. Wawancara belum terlaksana, sehingga keterangan yang diperlukan masih perlu diperoleh.'
          ], action: ['Jadwalkan kunjungan ulang', [
            'Menjadwalkan kunjungan ulang bersama responden.',
            'Menjadwalkan kunjungan ulang sesuai waktu yang disepakati dengan responden.',
            'Menghubungi responden untuk menyepakati waktu kunjungan berikutnya. Jadwal yang disepakati dicatat agar wawancara dapat dilanjutkan pada kesempatan tersebut.'
          ]] },
          { key: 'k_akses', label: 'Akses lokasi sulit', lines: [
            'Akses menuju lokasi pendataan sulit dijangkau saat kunjungan lapangan.',
            'Kendala akses menuju lokasi sampel menghambat pelaksanaan kunjungan lapangan.',
            'Kendala akses muncul dalam perjalanan menuju lokasi sampel. Kondisi tersebut memengaruhi pelaksanaan kunjungan dan perlu dipertimbangkan dalam pengaturan perjalanan berikutnya.'
          ], action: ['Tinjau rute kunjungan', [
            'Meninjau rute kunjungan menuju lokasi sampel.',
            'Meninjau rute yang dapat digunakan untuk kunjungan berikutnya.',
            'Meninjau akses menuju lokasi sampel dan kemungkinan rute yang dapat dilalui. Rute yang layak digunakan dipertimbangkan saat menyusun rencana kunjungan berikutnya.'
          ]] }
        ]
      },
      pengawasan: {
        label: 'Pengawasan',
        volume: [
          amount => `Hasil pengawasan di lapangan mencakup pendataan ${amount}.`,
          amount => `Hasil pengawasan didasarkan pada pemantauan pendataan terhadap ${amount}.`,
          amount => `Hasil pengawasan dirangkum dari pemantauan tahapan pendataan terhadap ${amount} selama pelaksanaan kegiatan tersebut.`
        ],
        activity: [
          { key: 'awasi_petugas', label: 'Pendampingan pencacahan', lines: [
            'Mendampingi petugas saat wawancara dengan responden sampel.',
            'Mendampingi pencacah saat wawancara dan mengamati penerapan prosedur pendataan.',
            'Mendampingi pencacah selama wawancara berlangsung. Pengamatan difokuskan pada cara menyampaikan pertanyaan, menggali jawaban, dan mencatat keterangan responden sesuai pedoman pendataan.'
          ], action: ['Bahas hasil pengamatan', [
            'Membahas hasil pengamatan wawancara bersama pencacah di lapangan.',
            'Membahas hasil pengamatan wawancara dengan pencacah untuk menyamakan penerapan prosedur pencacahan.',
            'Meninjau kembali bagian wawancara yang diamati bersama pencacah. Pembahasan difokuskan pada penerapan pedoman ketika menyampaikan pertanyaan dan mencatat jawaban.'
          ]] },
          { key: 'pantau_progres', label: 'Pemantauan progres dan kendala', lines: [
            'Memantau capaian dan kendala pencacahan di lokasi sampel.',
            'Meninjau capaian pendataan dan mencatat kendala yang disampaikan petugas lapangan.',
            'Meninjau perkembangan pendataan berdasarkan catatan petugas lapangan. Catatan tersebut digunakan untuk mengidentifikasi bagian pekerjaan yang masih tertunda dan kendala yang perlu ditindaklanjuti.'
          ], action: ['Tindak lanjuti kendala', [
            'Menyepakati tindak lanjut atas kendala bersama petugas lapangan.',
            'Menyepakati langkah tindak lanjut atas kendala yang dicatat selama pemantauan.',
            'Meninjau kendala yang dicatat selama pemantauan bersama petugas lapangan. Langkah penanganan disepakati sesuai jenis kendala dan pekerjaan pendataan yang masih tertunda.'
          ]] },
          { key: 'arahan_teknis', label: 'Arahan teknis', lines: [
            'Memberikan arahan teknis kepada petugas lapangan terkait pengisian kuesioner.',
            'Memberikan arahan teknis kepada pencacah mengenai penerapan konsep dan pencatatan jawaban pada kuesioner.',
            'Membahas pertanyaan teknis yang dihadapi pencacah selama pendataan. Arahan mencakup penerapan konsep dan cara mencatat keterangan responden pada bagian kuesioner yang sesuai.'
          ], action: ['Catat arahan', [
            'Mencatat arahan teknis bagi petugas lapangan.',
            'Mencatat arahan yang telah diberikan sebagai acuan bagi petugas lapangan.',
            'Merangkum arahan teknis yang diberikan selama pengawasan. Catatan difokuskan pada konsep atau bagian pengisian kuesioner yang perlu dijadikan acuan oleh petugas lapangan.'
          ]] }
        ],
        obstacles: [
          { key: 'prosedur', label: 'Prosedur belum seragam', lines: [
            'Penerapan prosedur belum seragam di antara pencacah.',
            'Pengawasan menemukan perbedaan penerapan prosedur di antara petugas lapangan.',
            'Pengamatan terhadap kegiatan lapangan menunjukkan bahwa petugas menerapkan bagian tertentu dari prosedur dengan cara yang berbeda. Bagian tersebut perlu dibahas bersama agar pelaksanaannya mengacu pada pedoman yang sama.'
          ], action: ['Samakan penerapan prosedur', [
            'Menyamakan penerapan prosedur berdasarkan pedoman pendataan.',
            'Membahas kembali bagian prosedur yang diterapkan berbeda oleh petugas lapangan.',
            'Membahas kembali perbedaan penerapan prosedur bersama petugas lapangan. Pedoman kegiatan digunakan sebagai acuan untuk menyepakati cara kerja yang seragam.'
          ]] },
          { key: 'jadwal', label: 'Jadwal pencacahan bergeser', lines: [
            'Jadwal pencacahan di lokasi sampel bergeser dari rencana awal.',
            'Waktu pencacahan berubah sehingga jadwal pengawasan perlu disesuaikan.',
            'Waktu pelaksanaan pencacahan berubah dari jadwal yang telah direncanakan. Perubahan ini perlu diperhitungkan dalam penjadwalan pendampingan dan pemantauan kegiatan berikutnya.'
          ], action: ['Koordinasikan jadwal baru', [
            'Mengoordinasikan penyesuaian jadwal dengan petugas lapangan.',
            'Mengoordinasikan jadwal pengawasan yang telah disesuaikan dengan petugas lapangan.',
            'Mencocokkan waktu pengawasan dengan perubahan jadwal pencacahan di lapangan. Jadwal hasil koordinasi kemudian disampaikan kepada petugas yang terlibat.'
          ]] }
        ]
      },
      pemeriksaan: {
        label: 'Pemeriksaan',
        volume: [
          amount => `Hasil pemeriksaan mencakup penelaahan atas isian dari ${amount}.`,
          amount => `Hasil pemeriksaan didasarkan pada penelaahan isian yang diperoleh dari ${amount}.`,
          amount => `Hasil pemeriksaan dirangkum berdasarkan penelaahan terhadap isian dari ${amount} yang masuk dalam cakupan kegiatan ini.`
        ],
        activity: [
          { key: 'periksa_dok', label: 'Cek kelengkapan', lines: [
            'Memeriksa kelengkapan isian kuesioner hasil pendataan.',
            'Memeriksa kelengkapan isian kuesioner dan menandai bagian yang masih perlu dilengkapi.',
            'Menelaah seluruh bagian kuesioner yang wajib diisi. Isian yang masih kosong atau belum lengkap ditandai agar petugas pendataan dapat menindaklanjutinya.'
          ], action: ['Minta dilengkapi', [
            'Meminta petugas melengkapi isian yang masih kosong.',
            'Mengembalikan isian yang belum lengkap kepada petugas pendataan untuk ditindaklanjuti.',
            'Menyampaikan bagian kuesioner yang belum lengkap kepada petugas pendataan. Butir yang perlu ditindaklanjuti ditandai agar petugas mengetahui informasi yang masih diperlukan.'
          ]] },
          { key: 'periksa_konsistensi', label: 'Cek kewajaran dan konsistensi', lines: [
            'Menelaah kewajaran dan konsistensi isian pada kuesioner.',
            'Memeriksa kewajaran jawaban dan membandingkan isian pada butir yang saling berkaitan.',
            'Menelaah jawaban berdasarkan konsep dan kondisi yang dicatat dalam kuesioner. Jawaban yang saling berkaitan dibandingkan untuk menandai perbedaan atau isian yang perlu dikonfirmasi kembali.'
          ], action: ['Klarifikasi isian', [
            'Meminta klarifikasi atas isian yang belum wajar.',
            'Meminta klarifikasi kepada petugas pendataan atas isian yang masih perlu dikonfirmasi.',
            'Menyampaikan isian yang memerlukan klarifikasi kepada petugas pendataan. Keterangan yang diperoleh digunakan untuk meninjau kembali kewajaran jawaban dan kesesuaiannya dengan butir yang berkaitan.'
          ]] },
          { key: 'konfirmasi_isian', label: 'Konfirmasi isian', lines: [
            'Mengonfirmasi isian yang meragukan kepada petugas pendataan.',
            'Mengonfirmasi isian yang meragukan kepada petugas pendataan dan mencatat klarifikasinya.',
            'Menindaklanjuti isian yang belum dapat dipastikan dengan meminta klarifikasi kepada petugas pendataan. Keterangan hasil konfirmasi dicatat sebagai dasar penelaahan kembali pada bagian isian yang bersangkutan.'
          ], action: ['Catat hasil klarifikasi', [
            'Mencatat hasil klarifikasi isian yang diperiksa.',
            'Mencatat hasil klarifikasi pada bagian isian yang diperiksa.',
            'Mendokumentasikan keterangan hasil klarifikasi pada butir yang diperiksa. Catatan tersebut menjadi rujukan apabila isian perlu ditelaah kembali.'
          ]] }
        ],
        obstacles: [
          { key: 'isian_kurang', label: 'Isian belum lengkap', lines: [
            'Sebagian isian kuesioner hasil pendataan belum lengkap.',
            'Pemeriksaan menemukan bagian kuesioner yang masih kosong atau belum lengkap.',
            'Pada saat penelaahan kuesioner, petugas menemukan butir yang belum terisi lengkap. Bagian tersebut masih memerlukan informasi tambahan sebelum dapat ditelaah lebih lanjut.'
          ], action: ['Lengkapi isian', [
            'Meminta kelengkapan isian pada butir terkait.',
            'Meminta petugas pendataan menindaklanjuti butir yang belum terisi lengkap.',
            'Menyerahkan daftar butir yang belum terisi lengkap kepada petugas pendataan. Informasi tambahan dapat dikonfirmasi kembali sebelum kuesioner diperiksa lebih lanjut.'
          ]] },
          { key: 'k_data', label: 'Data tidak konsisten', lines: [
            'Terdapat isian yang belum konsisten pada butir terkait.',
            'Pemeriksaan menemukan ketidaksesuaian di antara beberapa butir isian yang saling berkaitan.',
            'Saat membandingkan butir kuesioner yang saling berkaitan, petugas menemukan jawaban yang belum sejalan. Bagian tersebut perlu diklarifikasi sebelum hasil pemeriksaan dilanjutkan.'
          ], action: ['Konfirmasi perbedaan', [
            'Mengonfirmasi perbedaan isian kepada pihak terkait.',
            'Mengonfirmasi perbedaan isian kepada petugas pendataan atau pihak terkait.',
            'Menunjukkan butir yang belum konsisten kepada petugas pendataan atau pihak yang memiliki informasi terkait. Keterangan hasil konfirmasi dicatat sebagai dasar penelaahan ulang.'
          ]] }
        ]
      }
    };

    function installLocalActivityEditor() {
      const panel = field('keg-modal-bg');
      const surveyUnits = ['Responden', 'Rumah tangga', 'Keluarga', 'SLS', 'BS'];
      const units = [...surveyUnits];
      const bullet = '• ';
      const variants = ['Ringkas', 'Standar', 'Lengkap'];
      const topicsByKey = new Map(Object.values(activityScopes).flatMap(scope => [...scope.activity, ...scope.obstacles])
        .map(topic => [topic.key, topic]));
      const selectedTopics = new Set();
      let editRow;
      let detachedVolume;

      const time = field('keg-time-wrap');
      const controls = document.createElement('div');
      controls.className = 'local-keg-controls';
      controls.innerHTML = '<fieldset id="local-keg-scope" class="local-keg-scope"><legend>Cakupan kegiatan</legend>' +
        '<div class="local-keg-choices">' + Object.entries(activityScopes).map(([key, scope]) =>
          '<label><input type="radio" name="local-keg-scope" value="' + key + '"> ' + scope.label + '</label>'
        ).join('') + '</div></fieldset>' +
        '<div class="local-keg-volume-grid"><label>Volume<input id="local-keg-count" type="number" step="1" min="0" inputmode="numeric"></label>' +
        '<div id="local-unit" class="local-unit"><label for="local-unit-trigger">Satuan</label><input id="local-keg-unit" type="hidden">' +
        '<button id="local-unit-trigger" class="local-unit-trigger" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="local-unit-options"><span></span>' +
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>' +
        '<div id="local-unit-menu" class="local-unit-menu" hidden><input id="local-unit-search" type="text" role="combobox" aria-label="Cari atau ketik satuan" aria-autocomplete="list" ' +
        'aria-expanded="false" aria-controls="local-unit-options" autocomplete="off" maxlength="60" placeholder="Cari atau ketik satuan">' +
        '<div id="local-unit-options" class="local-unit-options" role="listbox" aria-label="Pilihan satuan"></div></div></div></div>' +
        '<p id="local-keg-error" role="alert"></p>';
      time.before(controls);
      controls.prepend(time);
      perjadinOrdinary.installActivityPicker();
      field('keg-w1').setAttribute('aria-label', 'Jam mulai');
      field('keg-w2').setAttribute('aria-label', 'Jam selesai');
      field('keg-tgl').setAttribute('aria-label', 'Tanggal kegiatan');

      const scopeRadios = [...field('local-keg-scope').querySelectorAll('input')];
      const chosenScope = () => scopeRadios.find(radio => radio.checked)?.value || '';
      const currentScope = () => activityScopes[chosenScope()];
      const volumeInput = field('local-keg-count');
      const unitInput = field('local-keg-unit');
      const unitControl = installUnitCombobox(units);
      const volumePreview = field('local-keg-volume-line');
      const error = field('local-keg-error');
      const editors = {};

      function createPointEditor(target, texts) {
        const input = field('keg-' + target);
        const group = field('local-' + target + '-variants');
        const editor = { input, group, texts, points: new Map(), variant: 1, radios: [] };
        editor.radios = variants.map((label, index) => {
          const choice = document.createElement('label');
          const radio = document.createElement('input');
          radio.type = 'radio';
          radio.name = 'local-' + target + '-variant';
          radio.value = String(index);
          const caption = document.createElement('span');
          caption.textContent = label;
          choice.append(radio, caption);
          group.append(choice);
          radio.onchange = () => applyVariant(editor, index);
          return radio;
        });
        group.hidden = false;
        input.addEventListener('input', () => {
          if (forgetEditedPoints(editor)) renderChips();
          error.textContent = '';
        });
        input.addEventListener('keydown', event => {
          if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
          event.preventDefault();
          const index = input.selectionStart;
          if (!input.value) input.setRangeText(bullet, 0, 0, 'end');
          else input.setRangeText('\n' + bullet, index, input.selectionEnd, 'end');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        return editor;
      }

      function uniqueIndex(lines, value) {
        const index = lines.indexOf(value);
        return index >= 0 && index === lines.lastIndexOf(value) ? index : -1;
      }

      function forgetEditedPoints(editor) {
        const lines = editor.input.value.split('\n');
        let changed = false;
        for (const [key, text] of editor.points) {
          if (uniqueIndex(lines, text) >= 0) continue;
          editor.points.delete(key);
          changed = true;
        }
        return changed;
      }

      function applyVariant(editor, index) {
        forgetEditedPoints(editor);
        const lines = editor.input.value.split('\n');
        const before = lines.slice();
        for (const [key, text] of editor.points) {
          const next = bullet + editor.texts(topicsByKey.get(key))[index];
          lines[uniqueIndex(before, text)] = next;
          editor.points.set(key, next);
        }
        const scroll = editor.input.scrollTop;
        editor.variant = index;
        editor.input.value = lines.join('\n');
        editor.input.scrollTop = scroll;
        if (editor === editors.mas) updateVolumePreview();
        renderChips();
      }

      function togglePoint(editor, topic) {
        forgetEditedPoints(editor);
        const lines = editor.input.value.split('\n');
        const previous = editor.points.get(topic.key);
        if (previous) {
          lines.splice(uniqueIndex(lines, previous), 1);
          editor.input.value = lines.join('\n');
          editor.points.delete(topic.key);
          return false;
        }
        const text = bullet + editor.texts(topic)[editor.variant];
        if (lines.includes(text)) return null;
        const source = editor.input.value;
        const separator = source && !source.endsWith('\n') ? '\n' : '';
        editor.input.value = source + separator + text;
        editor.input.scrollTop = editor.input.scrollHeight;
        editor.points.set(topic.key, text);
        return true;
      }

      function chip(topic, editor, label, warning) {
        const selected = editor.points.has(topic.key);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'keg-chip' + (warning ? ' keg-chip-warn' : '');
        button.setAttribute('aria-pressed', String(selected));
        button.dataset.topicKey = topic.key;
        if (warning && editor === editors.sol) button.setAttribute('aria-label', label + ', saran untuk kendala');
        const mark = document.createElement('span');
        mark.className = 'local-keg-chip-mark';
        mark.setAttribute('aria-hidden', 'true');
        mark.textContent = selected ? '✓' : '+';
        const caption = document.createElement('span');
        caption.textContent = label;
        button.append(mark, caption);
        button.onclick = () => {
          const added = togglePoint(editor, topic);
          if (editor === editors.mas) {
            if (added === true) selectedTopics.add(topic.key);
            if (added === false) selectedTopics.delete(topic.key);
          }
          error.textContent = '';
          renderChips();
        };
        return button;
      }

      function replaceChips(container, buttons) {
        const focusedKey = container.contains(document.activeElement) ? document.activeElement.dataset.topicKey : '';
        container.replaceChildren(...buttons);
        buttons.find(button => button.dataset.topicKey === focusedKey)?.focus({ preventScroll: true });
      }

      function renderChips() {
        const scope = currentScope();
        const activities = scope?.activity || [];
        const obstacles = scope?.obstacles || [];
        const activityPanel = field('local-keg-activities');
        const obstaclePanel = field('local-keg-obstacles');
        activityPanel.hidden = !activities.length;
        obstaclePanel.hidden = !obstacles.length;
        replaceChips(activityPanel.lastElementChild, activities.map(topic => chip(topic, editors.mas, topic.label, false)));
        replaceChips(obstaclePanel.lastElementChild, obstacles.map(topic => chip(topic, editors.mas, topic.label, true)));
        const suggestions = [...activities, ...obstacles].filter(topic => selectedTopics.has(topic.key) || editors.sol.points.has(topic.key));
        replaceChips(field('local-keg-actions'), suggestions.map(topic => chip(topic, editors.sol, topic.action[0], obstacles.includes(topic))));
        field('local-keg-topics-hint').hidden = Boolean(scope);
        field('local-keg-actions-hint').hidden = Boolean(suggestions.length);
      }

      function getVolumeSentence() {
        const scope = currentScope();
        const count = volumeInput.valueAsNumber;
        if (!scope || !Number.isSafeInteger(count) || count <= 0) return '';
        const unit = unitInput.value.trim() || units[0];
        if (editRow?.kalimat_volume && !detachedVolume && Number(editRow.volume) === count &&
            editRow.satuan === unit && editRow.cakupan === chosenScope() &&
            (editRow.variasi_kegiatan?.mas?.index ?? 1) === editors.mas.variant) return '';
        const displayUnit = units.includes(unit) && unit !== 'SLS' && unit !== 'BS' ? unit.toLocaleLowerCase('id') : unit;
        return scope.volume[editors.mas.variant](count.toLocaleString('id-ID') + ' ' + displayUnit);
      }

      function updateVolumePreview() {
        const sentence = getVolumeSentence();
        volumePreview.hidden = !sentence;
        volumePreview.lastElementChild.textContent = sentence ? bullet + sentence : '';
      }

      function restorePoints(editor, lines, saved) {
        const index = [0, 1, 2].includes(saved?.index) ? saved.index : 1;
        const keys = Array.isArray(saved?.keys) ? saved.keys : [];
        editor.input.value = lines.map(text => bullet + text).join('\n');
        editor.points.clear();
        editor.variant = index;
        editor.radios[index].checked = true;
        editor.input.scrollTop = 0;
        for (const topicKey of keys) {
          const topic = topicsByKey.get(topicKey);
          if (!topic) continue;
          const text = editor.texts(topic)[index];
          if (uniqueIndex(lines, text) >= 0) editor.points.set(topic.key, bullet + text);
        }
      }

      editors.mas = createPointEditor('mas', topic => topic.lines);
      editors.sol = createPointEditor('sol', topic => topic.action[1]);
      volumeInput.addEventListener('beforeinput', event => {
        if (event.data && /\D/.test(event.data)) event.preventDefault();
      });
      scopeRadios.forEach(radio => {
        radio.onchange = () => {
          error.textContent = '';
          renderChips();
          updateVolumePreview();
        };
      });
      for (const input of [volumeInput, unitInput]) {
        input.addEventListener('input', () => {
          error.textContent = '';
          updateVolumePreview();
        });
      }

      function showRowScope(timeLabel, scope) {
        if (!timeLabel || !scope) return;
        const badge = document.createElement('span');
        badge.className = 'local-keg-card-scope';
        badge.textContent = scope.label;
        timeLabel.after(badge);
      }
      const originalRenderRows = renderKegBody;
      renderKegBody = function () {
        originalRenderRows();
        perjadinOrdinary.renderDays(currentReport());
        const rows = currentReport()?.kegiatan || [];
        field('keg-list').querySelectorAll('.keg-card-time').forEach((timeLabel, index) => {
          showRowScope(timeLabel, activityScopes[rows[index]?.cakupan]);
        });
      };

      openKegModal = rememberModalValues(function (index, requestedDate) {
        originalOpenKegModal(index);
        if (!panel.classList.contains('on')) return;
        const rows = currentReport().kegiatan;
        editRow = rows[index];
        if (!editRow && !rows.length && currentReport().jenis !== 'c') {
          field('keg-w1').value = '08:00';
          field('keg-w2').value = '12:00';
        }
        const report = currentReport();
        const ordinary = perjadinOrdinary.isC(report);
        const travelLeg = editRow?.cakupan === 'perjalanan';
        units.splice(0,units.length,...(ordinary ? ['Sesi','Materi','Topik','Dokumen'] : surveyUnits));
        controls.querySelector('.local-keg-volume-grid').hidden = ordinary && travelLeg;
        field('keg-tgl').min = ordinary ? report.tgl_berangkat || '' : '';
        field('keg-tgl').max = ordinary ? report.tgl_kembali || '' : '';
        if (ordinary && !editRow) {
          const firstOpenDay = field('local-524-days').querySelector('button:not(.is-complete)')?.dataset.addDate;
          field('keg-tgl').value = requestedDate || perjadinOrdinary.activeDay(report) || firstOpenDay || report.tgl_berangkat || '';
        }
        perjadinOrdinary.refreshActivityPicker(report);
        if (ordinary && field('keg-tgl').value) perjadinOrdinary.selectDay(report,field('keg-tgl').value);
        scopeRadios.forEach(radio => {
          const ordinaryScope = Object.hasOwn(perjadinOrdinary.scopes,radio.value);
          const visible = ordinary === ordinaryScope && (radio.value !== 'perjalanan' || travelLeg);
          radio.closest('label').hidden = !visible;
          radio.checked = visible && radio.value === editRow?.cakupan;
        });
        volumeInput.value = editRow?.volume ?? '';
        unitControl.setValue(editRow?.satuan || units[0]);
        selectedTopics.clear();
        if (Array.isArray(editRow?.topik_kegiatan)) {
          editRow.topik_kegiatan.forEach(key => { if (topicsByKey.has(key)) selectedTopics.add(key); });
        }
        const description = _kegItems(editRow?.mas);
        const volumeIndex = uniqueIndex(description, editRow?.kalimat_volume);
        detachedVolume = volumeIndex >= 0;
        if (detachedVolume) description.splice(volumeIndex, 1);
        restorePoints(editors.mas, description, editRow?.variasi_kegiatan?.mas);
        restorePoints(editors.sol, _kegItems(editRow?.sol), editRow?.variasi_kegiatan?.sol);
        editors.mas.points.forEach((_, key) => selectedTopics.add(key));
        field('local-keg-activities').open = true;
        field('local-keg-obstacles').open = false;
        error.textContent = '';
        renderChips();
        updateVolumePreview();
        panel.querySelector('.keg-modal-body').scrollTop = 0;
      }, 'keg-modal-bg');

      saveKegModal = function () {
        if (!currentReport()) return;
        const scope = chosenScope();
        if (!scope) {
          error.textContent = 'Pilih satu cakupan kegiatan.';
          scopeRadios[0].focus();
          return;
        }
        const hasVolume = volumeInput.value !== '';
        const count = volumeInput.valueAsNumber;
        const validCount = Number.isSafeInteger(count) && count >= 0;
        const unit = unitInput.value.trim() || (count > 0 ? units[0] : '');
        if (volumeInput.validity.badInput || (hasVolume && !validCount)) {
          error.textContent = 'Isi volume dengan bilangan bulat 0 atau lebih.';
          volumeInput.focus();
          return;
        }
        error.textContent = '';
        const previous = editors.mas.input.value;
        const sentence = getVolumeSentence();
        const addVolume = Boolean(sentence && !_kegItems(previous).includes(sentence));
        if (addVolume) editors.mas.input.value = [previous.trimEnd(), bullet + sentence].filter(Boolean).join('\n');
        const savedVariants = Object.fromEntries(Object.entries(editors).map(([key, editor]) => [
          key, { index: editor.variant, keys: [...editor.points.keys()] }
        ]));
        originalSaveKegModal({
          cakupan: scope, volume: hasVolume ? count : null, satuan: unit,
          perjalanan_diubah: editRow?.perjalanan_otomatis ? true : undefined,
          topik_kegiatan: [...selectedTopics], variasi_kegiatan: savedVariants,
          kalimat_volume: addVolume ? sentence : (editRow?.kalimat_volume && !detachedVolume && count > 0 ? editRow.kalimat_volume : '')
        });
        if (panel.classList.contains('on')) editors.mas.input.value = previous;
      };
    }


    function installLocalForm() {
      const bar = field('bottom-action-bar');
      bar.innerHTML = '<div class="local-commands"><button id="local-back" type="button" class="btn btn-secondary">← Kembali</button>' +
        '<span id="local-save-state" class="local-save-status" role="status"></span><div>' +
        '<button id="local-save-report" type="button" class="btn"><span class="local-save-icon">' + saveIcon +
        '</span><span class="local-spinner" aria-hidden="true" hidden></span><span id="local-save-label">Simpan Laporan</span></button>' +
        '<button id="local-print-report" type="button" class="btn local-primary" hidden>' + printIcon + 'Cetak PDF</button>' +
        '<details id="local-more-actions" hidden><summary aria-label="Aksi lain" title="Aksi lain" class="btn btn-secondary">⋯</summary>' +
        '<div class="local-more-menu"><button id="local-word-report" type="button" class="btn preview-outline">' + icon('document') + ' Ekspor Word</button>' +
        '<button id="local-view-pdf" type="button" class="btn preview-outline">' + icon('eye') + ' Lihat PDF</button>' +
        '<button id="local-download-pdf" type="button" class="btn preview-outline">' + icon('download') + ' Download PDF</button>' +
        '<button id="local-remove-report" type="button" class="btn preview-outline">' + icon('trash') + ' Hapus</button></div></details></div></div>';
      field('local-back').onclick = leaveEditorToDash;
      field('local-save-report').onclick = saveOfficially;
      field('local-print-report').onclick = printSaved;
      field('local-word-report').onclick = exportWord;
      field('local-view-pdf').onclick = () => viewSavedPdf();
      field('local-download-pdf').onclick = () => viewSavedPdf(true);
      field('local-remove-report').onclick = () => { field('local-more-actions').open = false; confirmDelete(); };
      const editor = field('v-editor');
      const syncBarHeight = () => {
        if (bar.offsetHeight) editor.style.setProperty('--perjadin-action-height',bar.offsetHeight + 'px');
      };
      new ResizeObserver(syncBarHeight).observe(bar);
      syncBarHeight();
      field('final-view-banner').hidden = true;
      sections.forEach(([id], index) => {
        const card = field('sec-' + id);
        const title = card.querySelector('.card-h h2');
        title.textContent = (index + 1) + '. ' + title.textContent.replace(/^\d+\.\s*/, '');
        bar.before(card);
      });
      document.querySelector('.nav-tab[data-view="editor"]').lastChild.textContent = ' Laporan';
      field('sec-5').querySelector('.card-h p')?.remove();
      field('sec-1').querySelector('.dok-hint')?.remove();
      const resultsCard = field('sec-6');
      const outcomes = document.createElement('details');
      outcomes.className = 'local-outcomes';
      outcomes.innerHTML = '<summary>Rangkuman dan saran</summary>';
      outcomes.append(resultsCard.querySelector('.card-b'));
      field('sec-5').querySelector('.card-b').append(outcomes);
      resultsCard.remove();
      for (const id of ['f-hasil', 'f-saran']) field(id).closest('.field').querySelector('label').htmlFor = id;
      const startInput = field('f-tgl-brg');
      const endInput = field('f-tgl-kmb');
      const dates = document.createElement('div');
      dates.className = 'local-date-field';
      dates.innerHTML = '<button type="button" class="btn btn-secondary" id="local-trip-trigger" aria-expanded="false" aria-controls="local-trip-popup" aria-describedby="local-trip-error local-trip-duration">' +
        '<span><span id="local-trip-range"></span><span id="local-trip-required" aria-hidden="true"> *</span></span>' +
        '<span id="local-trip-duration" class="local-trip-duration"></span></button>' +
        '<div id="local-trip-popup" class="local-calendar-popup" hidden></div><p id="local-trip-error" class="local-date-error" role="status"></p>';
      startInput.closest('.field').hidden = true;
      endInput.closest('.field').hidden = true;
      combineTravelFields(dates);
      perjadinOrdinary.install();
      installLocalActivityEditor();
      field('local-trip-trigger').onclick = () => {
        const report = currentReport();
        const popup = field('local-trip-popup');
        if (!popup.hidden) { closeCalendar(); return; }
        if (report.pegawai_idx < 0) {
          requestedDateWithoutEmployee = true;
          updateDateField();
          return;
        }
        perjadinOrdinary.openCalendar(field('local-trip-trigger'),popup,{
          start: report.tgl_berangkat, end: report.tgl_kembali || (report.jenis === 'c' ? '' : report.tgl_berangkat),
          anchor: activePerjadinYear() + '-' + new Date().toISOString().slice(5, 10), ranged: report.jenis === 'c',
          bookings: availableSchedule,
          confirm: report.jenis === 'c',
          change(start, end) {
            if (perjadinOrdinary.isC(report)) report.realisasi_dari_surat = false;
            startInput.value = start;
            endInput.value = end;
            hitungLama();
            onForm();
          }
        });
      };
      document.addEventListener('click', event => {
        const more = field('local-more-actions');
        if (more.open && !more.contains(event.target)) more.open = false;
      }, true);
    }

    renderStepNav = function (moveFocus = false) {
      const report = currentReport();
      if (!report) return;
      field('jenis-grid').querySelectorAll('[data-j]').forEach(button => {
        button.setAttribute('aria-pressed', button.dataset.j === report.jenis);
      });
      const errors = reportErrors(report);
      const travel = field('sec-2');
      for (const mark of travel.querySelectorAll('.local-field-error')) {
        if (!errors.has(mark)) mark.classList.remove('local-field-error');
      }
      const invalidSections = new Set();
      if (editorDetailsState) invalidSections.add(travel.id);
      for (const mark of errors.keys()) {
        invalidSections.add(mark.closest('.card[id^="sec-"]')?.id);
        if (travel.contains(mark) && !mark.classList.contains('ttd-toggle-field')) mark.classList.add('local-field-error');
      }
      const nav = field('step-nav');
      if (!nav.firstElementChild) {
        nav.setAttribute('role', 'navigation');
        nav.setAttribute('aria-label', 'Progres laporan');
        nav.innerHTML = sections.map(([id, label], index) =>
          '<button type="button" class="step-btn" data-local-step="' + id + '" onclick="scrollToSec(' + id + ')">' +
          '<span class="step-n" aria-hidden="true"><span class="step-n-num">' + (index + 1) + '</span></span><span>' + label + '</span></button>'
        ).join('');
      }
      nav.querySelectorAll('[data-local-step]').forEach((button, index) => {
        const id = Number(button.dataset.localStep);
        const invalid = invalidSections.has('sec-' + id);
        const completed = id === 1 ? report.dokumentasi?.length > 0 : !invalid;
        button.classList.toggle('done', completed);
        button.classList.toggle('on', id === activeSection);
        button.setAttribute('aria-label', 'Langkah ' + (index + 1) + ', ' + sections[index][1] + (completed ? ', selesai' : ''));
        if (invalid) button.setAttribute('aria-description', 'Ada isian yang perlu dilengkapi atau diperbaiki.');
        else button.removeAttribute('aria-description');
        if (id === activeSection) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
      });
      return validationRequested && updateReportValidation(errors, moveFocus);
    };
    function syncStep() {
      if (!working) return;
      if (stepJumpTimer) { holdProgressSelection(); return; }
      const threshold = field('step-nav').offsetHeight + 24;
      const current = sections.filter(([id]) => field('sec-' + id).getBoundingClientRect().top <= threshold).at(-1);
      const id = current?.[0] || sections[0][0];
      if (id !== activeSection) { activeSection = id; renderStepNav(); }
    }
    function holdProgressSelection() {
      clearTimeout(stepJumpTimer);
      stepJumpTimer = setTimeout(() => { stepJumpTimer = null; }, 150);
    }
    window.addEventListener('scroll', syncStep, { passive:true, capture:true });
    scrollToSec = id => {
      const card = field('sec-' + id);
      if (!card) return;
      activeSection = id;
      renderStepNav();
      holdProgressSelection();
      card.style.scrollMarginTop = (field('step-nav').offsetHeight + 12) + 'px';
      card.scrollIntoView({ block:'start', behavior:editorReducedMotion.matches ? 'instant' : 'smooth' });
    };
    function updateDocumentationTitle() {
      const title = currentReport()?.judul_kegiatan?.trim();
      const heading = field('dok-judul');
      heading.hidden = !title;
      heading.textContent = title ? 'Judul kegiatan: ' + title : '';
    }
    onForm = function () {
      originalOnForm();
      const report = currentReport();
      const changed = perjadinOrdinary.syncTrips(report);
      if (changed) { renderKegBody(); buildPv(); }
      perjadinOrdinary.refresh(report);
      if (perjadinOrdinary.isC(report)) renderStepNav();
      updateDocumentationTitle();
    };
    autofill = function () {
      const report = currentReport();
      if (working && report) {
        const employeeIndex = Number.parseInt(field('sel-peg').value, 10);
        const toggle = field('f-ttd-enable');
        toggle.disabled = !canSignPerjadin(employeeIndex);
        if (toggle.disabled && !signaturePending(employeeIndex)) report.ttd_enabled = false;
        toggle.closest('label').title = !toggle.disabled ? '' : employeeIndex >= 0
          ? 'Pegawai ini belum memiliki TTD tersimpan.'
          : 'Pilih pegawai untuk menggunakan TTD.';
      }
      originalAutofill();
    };
    renderPegSelect = function () {
      originalRenderPegSelect();
      for (const option of field('sel-peg').options) {
        const empty = option.value === '-1';
        option.toggleAttribute('data-placeholder', empty);
        option.textContent = empty ? 'Pilih pegawai *' : nameWithoutTitle(option.textContent);
      }
    };
    updateOptionalSectionsUI = function () {
      originalUpdateOptionalSectionsUI();
      const report = currentReport();
      if (!report) return;
      field('field-hasil').hidden = !includeHasil(report);
      field('field-saran').hidden = !includeSaran(report);
    };
    renderEditor = function () {
      restoring = true;
      try { originalRenderEditor(); } finally { restoring = false; }
      updateTransport(currentReport());
      perjadinOrdinary.refresh(currentReport());
      updateEditorDetailsControls();
      updateDocumentationTitle();
      updateDateField();
      updateCommands();
    };

    applyViewMode = () => {};
    updateFinalUI = updateCommands;
    saveDraft = toggleFinalStatus = saveOfficially;
    exportWord = () => { if (canPrint()) originalExportWord(); };

    function leaveThrough(view) {
      if (saving) return;
      if (preparingPhotos) { toast('Tunggu hingga foto selesai diproses.', 'warn'); return; }
      let message = 'Anda akan meninggalkan editor laporan.';
      if (dirty) {
        message = officialSaved
          ? 'Dasbor akan membuka versi terakhir yang tersimpan. Isian sementara dapat dilanjutkan lewat menu Laporan.'
          : 'Isian sementara dapat dilanjutkan lewat menu Laporan.';
      }
      openModal('Kembali dari editor?', message, () => setView(view), 'Ya, kembali');
    }
    leaveEditorToDash = () => leaveThrough('dash');
    navTo = view => working && view !== 'editor' ? leaveThrough(view) : originalNavTo(view);
    setView = function (view) {
      if (view !== 'editor' && working) {
        if (saving || preparingPhotos) return;
        if (dirty) drafts.set(working.id,working);
        const active = state.reports.find(report => report.id === working.id && !report.deleted)
          || state.reports.find(report => !report.deleted);
        working = null;
        state.currentId = active?.id || null;
        employeeCombobox.close();
        closeCalendar();
        setSaveStatus('saved');
      }
      originalSetView(view);
      perjadinDashboard.show(view);
    };

    closeModal = function () {
      originalCloseModal();
      field('modal-bg').querySelector('.btn-row .btn-secondary').style.display = '';
      if (returnAfterDiscard?.closest('.modal-bg')?.classList.contains('on')) returnAfterDiscard.focus();
      returnAfterDiscard = null;
    };

    function readModalFields(id) {
      const values = editableModalFields[id].map(key => field(key).value.trim());
      if (id === 'keg-modal-bg') {
        values.push(field('local-keg-scope')?.querySelector(':checked')?.value || '');
        ['local-keg-count', 'local-keg-unit'].forEach(key => values.push(field(key)?.value.trim() || ''));
      }
      return JSON.stringify(values);
    }

    function rememberModalValues(open, id) {
      return function (...args) {
        open(...args);
        if (field(id).classList.contains('on')) modalInitialValues.set(id, readModalFields(id));
      };
    }

    function dismissEditorModal(id) {
      const modal = topModal();
      if (!modal || modal.id !== id) return;
      if (modalInitialValues.has(id) && modalInitialValues.get(id) !== readModalFields(id)) {
        const panel = field(id);
        returnAfterDiscard = panel.contains(document.activeElement) ? document.activeElement : panel.querySelector('textarea, input, select');
        const detail = id === 'keg-modal-bg';
        openModal(detail ? 'Buang perubahan kegiatan?' : 'Buang perubahan profil?',
          'Isian yang belum disimpan akan dibuang.', modal.close, 'Ya, buang');
        field('modal-bg').querySelector('.btn-row .btn-secondary').focus();
        return;
      }
      modal.close();
    }

    openSelfEdit = rememberModalValues(openSelfEdit, 'self-edit-bg');
    Object.entries({ 'keg-modal-bg': 'closeKegModal()', 'self-edit-bg': 'closeSelfEdit()' }).forEach(([id, handler]) => {
      field(id).querySelectorAll('[onclick="' + handler + '"]').forEach(button => {
        button.onclick = () => dismissEditorModal(id);
      });
    });
    closeTopModal = function () {
      const modal = topModal();
      if (modal) dismissEditorModal(modal.id);
      return Boolean(modal);
    };
    bindBackdropDismissal(document, () => {
      const modal = topModal();
      const target = modal && field(modal.id);
      return target ? { target, content: target.querySelector('.modal') } : null;
    }, target => dismissEditorModal(target.id));

    function resetValidation() {
      for (const [mark, {focus,note}] of markedFields) {
        mark.removeAttribute('aria-invalid');
        const described = (focus.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== note.id);
        if (described.length) focus.setAttribute('aria-describedby',described.join(' '));
        else focus.removeAttribute('aria-describedby');
        note.remove();
      }
      markedFields.clear();
      validationRequested = requestedDateWithoutEmployee = false;
    }

    function updateEditorDetailsControls() {
      const trigger = field('local-employee-trigger');
      const pending = editorDetailsState === 'loading';
      trigger.disabled = Boolean(editorDetailsState);
      trigger.setAttribute('aria-busy', String(pending));
      field('local-employee-retry').hidden = editorDetailsState !== 'error';
      if (editorDetailsState) {
        const label = pending ? 'Memuat pegawai…' : 'Pegawai belum termuat';
        trigger.querySelector('.drop-text > span').textContent = label;
        trigger.setAttribute('aria-label', label);
      } else employeeCombobox.sync(field('sel-peg'));
    }

    async function loadEditorDetails(report) {
      const owner = currentUser;
      const isCurrent = () => currentUser === owner && working === report;
      editorDetailsState = 'loading';
      updateEditorDetailsControls();
      updateDateField();
      updateCommands();
      try {
        await ensurePerjadinDetails();
        if (!isCurrent()) return;
        editorDetailsState = '';
        if (report.pegawai_idx < 0 && owner.role === 'pegawai' && owner.nip) {
          report.pegawai_idx = state.pegawai.findIndex(pegawai => String(pegawai.nip) === String(owner.nip));
        }
        renderPegSelect();
        field('sel-peg').value = report.pegawai_idx;
        restoring = true;
        try { autofill(); } finally { restoring = false; }
      } catch (error) {
        if (!isCurrent()) return;
        editorDetailsState = 'error';
        toast('Gagal memuat pegawai dan jadwal. ' + error.message, 'error');
      } finally {
        if (isCurrent()) {
          updateEditorDetailsControls();
          updateDateField();
          renderStepNav();
          updateCommands();
        }
      }
    }

    function open(id, { resume = false } = {}) {
      if (!editablePerjadin() || saving || preparingPhotos) return;
      const saved = savedPerjadinReport(id);
      const draft = resume ? drafts.get(id) : null;
      if (id && !(resume ? draft : saved)) {
        toast(resume ? 'Isian sementara tidak ditemukan.' : 'Laporan tidak ditemukan.', 'error');
        return;
      }
      working = draft || (saved ? structuredClone(saved) : newReportObj());
      if (!id && currentUser?.role === 'pegawai' && currentUser.nip) {
        working.pegawai_idx = state.pegawai.findIndex(pegawai => String(pegawai.nip) === String(currentUser.nip));
      }
      officialSaved = Boolean(saved);
      dirty = Boolean(draft || (saved && saved.status !== 'final'));
      saveError = '';
      editorDetailsState = portalOn() && !hasPerjadinDetails() ? 'loading' : '';
      activeSection = 2;
      state.currentId = working.id;
      viewMode = false;
      if (!field('local-save-report')) installLocalForm();
      resetValidation();
      _allowEditorOpen = true;
      try { setView('editor'); } finally { _allowEditorOpen = false; }
      if (editorDetailsState) loadEditorDetails(working);
      else requestPerjadinSignature(working.pegawai_idx);
      if (!editorReducedMotion.matches) field('v-editor').animate(
        [{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'});
    }
    ensureCurrent = () => { if (working) renderEditor(); };
    newReport = () => open();
    openReport = openReportEditable = open;
    confirmEdit = id => {
      if (!editablePerjadin()) return;
      openModal('Edit laporan?', 'Buka laporan ini untuk diperbarui?', async () => {
        const owner = currentUser;
        const button = field('modal-ok');
        const handler = button.onclick;
        const isCurrent = () => owner === currentUser && button.onclick === handler && field('modal-bg').classList.contains('on');
        if (portalOn() && !hasPerjadinDetails()) {
          button.disabled = true;
          button.setAttribute('aria-busy', 'true');
          button.innerHTML = '<span class="local-spinner" aria-hidden="true"></span> Memuat laporan…';
        }
        try {
          await ensurePerjadinDetails();
          if (isCurrent()) { closeModal(); open(id); }
        } catch (error) {
          if (isCurrent()) toast(error.message,'error');
        } finally {
          if (button.onclick === handler) {
            button.disabled = false;
            button.removeAttribute('aria-busy');
            button.textContent = 'Edit laporan';
          }
        }
      }, 'Edit laporan', {keepOpen:true});
    };
    function syncSignature() {
      if (!working) return;
      const toggle = field('f-ttd-enable');
      toggle.disabled = !canSignPerjadin(working.pegawai_idx);
      if (toggle.disabled && !signaturePending(working.pegawai_idx)) working.ttd_enabled = false;
      toggle.checked = Boolean(working.ttd_enabled && !toggle.disabled);
      toggle.closest('label').title = toggle.disabled ? 'Tanda tangan belum tersedia.' : '';
      renderStepNav();
    }
    const updateEmployee = autofill;
    autofill = function () {
      updateEmployee();
      if (!working) return;
      requestPerjadinSignature(working.pegawai_idx);
      const toggle = field('f-ttd-enable');
      if (toggle.disabled) toggle.checked = false;
    };
    const renderAllEmployees = renderPegSelect;
    renderPegSelect = function () {
      renderAllEmployees();
      if (currentUser?.role !== 'pegawai' || !currentUser.nip) return;
      const select = field('sel-peg');
      for (const option of [...select.options]) {
        if (option.value !== '-1' && String(getPeg(option.value).nip) !== String(currentUser.nip)) option.remove();
      }
    };
    async function prepareImages(task) {
      if (!working || saving) return;
      preparingPhotos++;
      updateCommands();
      try { await task(working); }
      finally { preparingPhotos--; updateCommands(); }
    }
    const prepareDocumentation = addDokumentasi;
    addDokumentasi = async function (event) {
      if (!event.target.files?.length) return;
      try { await prepareImages(() => prepareDocumentation(event)); }
      catch (error) { toast('Gagal menyiapkan dokumentasi: ' + error.message,'error'); }
    };
    return {
      prepareImages,
      drafts: () => [...drafts.values()],
      resumeDraft: id => open(id,{resume:true}),
      openCopy(report) {
        const copy = {...report,surat_tugas:{},kronologi:{},tanpa_hotel:{aktif:false},realisasi_dari_surat:false};
        drafts.set(copy.id,copy);
        open(copy.id,{resume:true});
      },
      discard: id => {
        drafts.delete(id);
        if (working?.id === id) dirty = false;
      },
      busy: () => saving || preparingPhotos > 0,
      syncSignature,
      clear: () => { drafts.clear(); working = null; resetValidation(); perjadinOrdinary.clearMedia(); }
    };
})();

function updatePerjadinAfterMutation() {
  perjadinDashboard.dataChanged();
  updateTrashBadge();
  if (document.getElementById('v-trash').classList.contains('on')) renderTrash();
}

function changePerjadinTrash(id, deleted) {
  if (!editablePerjadin()) return;
  const report = state.reports.find(item => item.id === id);
  if (!report) return;
  if (!deleted) {
    const conflict = perjadinBookings(report).find(row => row.start <= (report.tgl_kembali || report.tgl_berangkat) && row.end >= report.tgl_berangkat);
    if (conflict) { toast('Tanggal sudah dipakai oleh ' + conflict.title + '.', 'error'); return; }
  }
  openModal(deleted ? 'Hapus laporan' : 'Pulihkan laporan',
    deleted ? 'Apakah Anda yakin akan menghapus laporan ini?' : 'Laporan akan dikembalikan ke daftar.',
    async () => {
      const owner = currentUser;
      const finish = deleted ? startToastProgress('Menghapus laporan…') : toast;
      setSaveStatus('saving');
      try {
        await apiPostNet({action:deleted ? 'softDeleteReport' : 'restoreReport',id},0,true);
        if (owner !== currentUser) return;
        report.deleted = deleted;
        report.deletedAt = deleted ? Date.now() : null;
        report.updated = Date.now();
        perjadinDataRevision++;
        if (deleted) {
          perjadinEditor.discard(id);
          if (document.getElementById('v-editor').classList.contains('on')) setView('dash');
        }
        updatePerjadinAfterMutation();
        setSaveStatus('saved');
        finish(deleted ? 'Laporan dipindahkan ke Sampah.' : 'Laporan dipulihkan.', 'success');
      } catch (error) {
        if (owner === currentUser) {
          setSaveStatus('error');
          finish(deleted ? 'Gagal menghapus laporan. ' + error.message : error.message, 'error');
        }
      } finally {
        if (deleted && owner !== currentUser) finish();
      }
    }, deleted ? 'Hapus' : 'Pulihkan', {destructive:deleted});
}
deleteReport = id => changePerjadinTrash(id,true);
restoreReport = id => changePerjadinTrash(id,false);
confirmDelete = () => { const report = currentReport(); if (report) deleteReport(report.id); };

const showPerjadinReport = openReportView;
openReportView = function (id) {
  showPerjadinReport(id);
  const foot = document.querySelector('#view-modal-bg .view-modal-foot, #view-modal-bg .view-modal-footer');
  if (!foot || _viewId !== id) return;
  foot.innerHTML = '<button type="button" class="btn view-modal-close">Tutup</button>' +
    (editablePerjadin() ? '<button type="button" class="btn preview-outline">Edit laporan</button>' : '') +
    '<button type="button" class="btn local-primary" data-print>' + perjadinDashboard.icon('print') + ' Cetak PDF</button>';
  foot.firstElementChild.onclick = closeReportView;
  if (editablePerjadin()) foot.children[1].onclick = editFromView;
  foot.querySelector('[data-print]').onclick = () => printPerjadinReport(id);
};

renderDash = function () {
  perjadinDashboard.render();
  updateTrashBadge();
};
const originalPerjadinStatus = setSaveStatus;
setSaveStatus = function (status) {
  originalPerjadinStatus(status === 'draft' ? 'saving' : status);
  perjadinDashboard.status(status);
};
const originalPerjadinLogout = doLogout;
let leavingPerjadinSession = false;

function resetPerjadinSessionView() {
  document.querySelector('.app').style.display = 'none';
  for (const modal of _modalStack()) {
    if (document.getElementById(modal.id).classList.contains('on')) modal.close();
  }
  perjadinEditor.clear();
  perjadinDashboard.clear();
  signatureAvailability.clear();
  detailOwner = detailRequest = undefined;
  state.reports = [];
  state.pegawai = [];
  state.currentId = null;
  currentUser = null;
  setView('dash');
}

doLogout = function () {
  if (perjadinEditor.busy()) { toast('Tunggu hingga proses laporan selesai.', 'warn'); return; }
  leavingPerjadinSession = Boolean(currentUser?.portal);
  originalPerjadinLogout();
  resetPerjadinSessionView();
  if (leavingPerjadinSession) showLoginOverlay();
};
portal?.onChange?.(session => {
  if (leavingPerjadinSession) return;
  const profile = session?.profile;
  const available = profile && !session.mustChangePassword;
  if (!currentUser?.portal) {
    if (available) initLogin();
    return;
  }
  if (available && String(profile.user_id || profile.username) === currentUser.portalId &&
      profile.role === currentUser.portalRole) return;
  resetPerjadinSessionView();
  if (available) initLogin();
  else showLoginOverlay();
});
window.addEventListener('online', () => {
  if (!leavingPerjadinSession && currentUser?.portal && portalOn()) perjadinDashboard.load();
});
initLogin();
