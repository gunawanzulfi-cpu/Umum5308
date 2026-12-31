const activePerjadinYear = perjadinDashboard.year;
const signatureAvailability = new Map();
const listWorkingPerjadin = () => perjadinEditor.drafts();
let perjadinDataRevision = 0;

async function refreshPerjadinData() {
  const user = currentUser;
  const revision = perjadinDataRevision;
  const records = state.reports;
  if (!user) return;
  const data = portalOn() ? await portal.callApp(API_URL,'getAll',{}) : await apiGet('getAll');
  if (currentUser !== user || revision !== perjadinDataRevision || state.reports !== records) return;
  if (!Array.isArray(data.reports) || !Array.isArray(data.pegawai)) throw Error('Data terbaru tidak tersedia.');
  state.pegawai = data.pegawai;
  state.reports = user.role === 'pegawai' && user.portalRole !== 'kpa' && user.nip
    ? data.reports.filter(report => String(getPeg(report.pegawai_idx).nip) === String(user.nip))
    : data.reports;
  renderDash();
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
  if (report.ttd_enabled && !canSignPerjadin(report.pegawai_idx)) throw Error('Tanda tangan elektronik belum tersedia.');
  const conflict = perjadinBookings(report).find(row => row.start <= report.tgl_kembali && row.end >= report.tgl_berangkat);
  if (conflict) throw Error('Tanggal bertabrakan dengan ' + conflict.title + '. Pilih rentang lain.');
  const payload = JSON.parse(JSON.stringify({...report,status:'final',updated:Date.now()}, (key,value) => key.startsWith('_') ? undefined : value));
  const owner = currentUser;
  const result = await apiPostNet({action:'saveReport',report:payload},0,true);
  if (currentUser !== owner) throw Error('Sesi berubah saat laporan disimpan.');
  const saved = result?.report;
  if (!saved || saved.id !== report.id) throw Error('Server belum mengonfirmasi penyimpanan laporan.');
  const index = state.reports.findIndex(row => row.id === saved.id);
  if (index < 0) state.reports.push(saved);
  else state.reports[index] = saved;
  perjadinDataRevision++;
  setSaveStatus('saved');
  perjadinDashboard.render();
  prefetchReportImages(saved);
  return saved;
}

const originalPerjadinPrint = printPdfDoc;
function printPerjadinReport(id) {
  const report = state.reports.find(item => item.id === id && !item.deleted);
  if (!report) return;
  const previous = state.currentId;
  state.currentId = id;
  try { return originalPerjadinPrint(); } finally { state.currentId = previous; }
}

function leavePerjadinForPortal() {
  if (perjadinEditor.busy()) { toast('Tunggu hingga proses laporan selesai.', 'warn'); return; }
  const go = () => location.assign(PORTAL_BASE + 'portal/');
  if (document.getElementById('v-editor').classList.contains('on')) {
    openModal('Kembali ke Portal?', 'Anda akan meninggalkan editor laporan.', go, 'Kembali ke Portal');
  } else go();
}

const perjadinEditor = (() => {
  const {icon,tripCalendar,bindBackdropDismissal,nameWithoutTitle,createComboboxes} = perjadinDashboard;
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
      Promise.allSettled(animations).then(() => burst.remove());
    }

    function updateCommands() {
      const save = field('local-save-report');
      if (!save) return;
      save.disabled = saving || Boolean(preparingPhotos) || canPrint();
      field('local-print-report').hidden = !canPrint();
      field('local-word-report').hidden = !canPrint();
      field('local-remove-report').hidden = !officialSaved;
      field('local-more-actions').hidden = !officialSaved;
      const label = field('local-save-state');
      label.classList.toggle('is-error', Boolean(saveError || markedFields.size));
      if (saveError) label.textContent = saveError;
      else if (markedFields.size) label.textContent = 'Periksa isian yang ditandai.';
      else if (saving) label.textContent = 'Menyimpan laporan…';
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
      setSaveStatus('saving');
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
      if (saving || preparingPhotos || canPrint() || !working) return;
      validationRequested = true;
      updateDateField();
      if (renderStepNav(true)) return;
      validationRequested = false;
      const report = working;
      const version = revision;
      saveError = '';
      saving = true;
      field('v-editor').inert = true;
      updateCommands();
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
          celebrateSave();
        }
        toast('Laporan tersimpan.');
      } catch (error) {
        saveError = error.message;
        drafts.set(report.id,report);
        setSaveStatus('saving');
      } finally {
        saving = false;
        field('v-editor').inert = false;
        updateCommands();
      }
    }

    function printSaved() {
      if (canPrint() && working) printPerjadinReport(working.id);
    }

    function updateDateField() {
      const trigger = field('local-trip-trigger');
      const report = currentReport();
      if (!trigger || !report) return;
      if (report.pegawai_idx >= 0) requestedDateWithoutEmployee = false;
      const employeeHint = requestedDateWithoutEmployee ? 'Pilih pegawai sebelum memilih tanggal.' : '';
      const first = report.tgl_berangkat;
      const last = report.tgl_kembali;
      const dateLabel = first && last && last !== first ? fmtTglShort(first) + ' – ' + fmtTglShort(last)
        : first ? fmtTgl(first) : 'Tanggal perjalanan';
      field('local-trip-range').textContent = employeeHint || dateLabel;
      field('local-trip-required').hidden = Boolean((first && last) || employeeHint);
      trigger.setAttribute('aria-label', first && !employeeHint ? 'Tanggal perjalanan, wajib diisi. ' + dateLabel : 'Tanggal perjalanan, wajib diisi');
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
      field('local-trip-popup').hidden = true;
      field('local-trip-trigger').setAttribute('aria-expanded', 'false');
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
      signature.classList.add('local-trip-signature');
      signature.firstElementChild.remove();
      const signatureText = signature.querySelector('.ttd-toggle-txt');
      signatureText.textContent = 'TTD';
      signatureText.parentElement.prepend(signatureText);
      const signatureToggle = field('f-ttd-enable');
      signatureToggle.setAttribute('role', 'switch');
      signatureToggle.setAttribute('aria-label', 'TTD elektronik');
      signatureToggle.addEventListener('change', () => renderStepNav());
      const tripAndSignature = document.createElement('div');
      tripAndSignature.className = 'local-trip-and-signature local-travel-half';
      tripAndSignature.append(dates, signature);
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
      employee.classList.add('local-travel-half', 'local-employee');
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
      body.append(title, kindField, employee, tripAndSignature, ...moved, identity);
      const employeeTrigger = employeeCombobox.mount(employeeSelect);
      employeeTrigger.id = 'local-employee-trigger';
      employeeLabel.htmlFor = employeeTrigger.id;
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
    pilihJenis = function (key) {
      originalPilihJenis(key);
      closeCalendar();
      updateDateField();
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

    function installLocalActivityEditor() {
      const panel = field('keg-modal-bg');
      const scopeDefinitions = {
        pendataan: {
          label: 'Pendataan', phrase: 'Melakukan pendataan terhadap', zero: 'yang berhasil didata',
          topics: ['kunjungan', 'mutakhir', 'koord_desa', 'evaluasi', 'k_responden', 'isian_kurang', 'k_akses', 'k_cuaca']
        },
        pengawasan: {
          label: 'Pengawasan', phrase: 'Melakukan pengawasan kegiatan yang mencakup', zero: 'yang tercakup dalam pengawasan',
          topics: ['awasi_petugas', 'supervisi', 'observasi', 'evaluasi', 'qc', 'prosedur', 'jadwal', 'k_akses', 'k_cuaca']
        },
        pemeriksaan: {
          label: 'Pemeriksaan', phrase: 'Melakukan pemeriksaan terhadap', zero: 'yang selesai diperiksa',
          topics: ['periksa_dok', 'cocok', 'duplikat', 'qc', 'evaluasi', 'k_data', 'isian_kurang', 'bukti']
        }
      };
      const defaults = {
        koord_desa: ['Konfirmasi rencana kunjungan', 'Melakukan koordinasi dengan aparat setempat mengenai pelaksanaan pendataan.', 'Mengonfirmasi jadwal dan wilayah yang akan dikunjungi.'],
        awasi_petugas: ['Berikan arahan teknis', 'Mengawasi pelaksanaan tugas petugas di lapangan.', 'Memberikan arahan teknis kepada petugas berdasarkan hasil pengawasan.'],
        supervisi: ['Bahas temuan supervisi', 'Melaksanakan supervisi terhadap proses pencacahan di lapangan.', 'Membahas temuan supervisi bersama petugas untuk menentukan tindak lanjut.'],
        periksa_dok: ['Periksa kembali isian', 'Memeriksa kelengkapan dokumen atau kuesioner pendataan.', 'Memeriksa kembali bagian isian yang perlu diklarifikasi.'],
        qc: ['Catat temuan untuk pengecekan', 'Melakukan pengecekan kualitas isian sesuai pedoman kegiatan.', 'Mencatat temuan untuk pengecekan lanjutan.'],
        evaluasi: ['Susun rekap temuan', 'Melakukan evaluasi atas pelaksanaan kegiatan dan meninjau catatan lapangan.', 'Menyusun rekap temuan sebagai bahan tindak lanjut.'],
        k_responden: ['Jadwalkan kunjungan ulang', 'Responden belum berhasil ditemui pada saat kunjungan.', 'Menjadwalkan kunjungan ulang untuk menemui responden.'],
        k_data: ['Klarifikasi data', 'Terdapat isian yang belum konsisten antarbagian dokumen.', 'Mengklarifikasi isian yang belum konsisten kepada pihak terkait.'],
        k_akses: ['Sesuaikan rute', 'Akses menuju lokasi kegiatan sulit dijangkau.', 'Menyesuaikan rute menuju lokasi kegiatan.'],
        k_cuaca: ['Sesuaikan jadwal', 'Kondisi cuaca atau kondisi lapangan menghambat pelaksanaan kegiatan.', 'Menyesuaikan jadwal kegiatan berdasarkan kondisi lapangan.']
      };
      const bank = Object.fromEntries(Object.entries(KEG_CATS).map(([key, item]) => {
        const [action, description, solution] = defaults[key];
        return [key, { ...item, action, uraian: [description, ...item.uraian], solusi: [solution, ...item.solusi] }];
      }));
      function addTopic(key, label, grup, action, uraian, solusi) {
        bank[key] = { label, grup, action, uraian, solusi };
      }
      addTopic('kunjungan', 'Kunjungan responden', 'keg', 'Catat hasil kunjungan',
        ['Melakukan kunjungan untuk memperoleh informasi dari responden.', 'Mengunjungi responden untuk melaksanakan pendataan sesuai jadwal.'],
        ['Mencatat hasil kunjungan pada catatan lapangan.', 'Memperbarui catatan kunjungan berdasarkan informasi yang diperoleh.']);
      addTopic('mutakhir', 'Pemutakhiran daftar', 'keg', 'Verifikasi perubahan daftar',
        ['Memutakhirkan daftar berdasarkan informasi yang diperoleh di lapangan.', 'Meninjau dan memperbarui daftar pendataan sesuai kondisi di lapangan.'],
        ['Memeriksa kembali perubahan pada daftar sebelum digunakan.', 'Meneliti entri yang berubah dan mencatat sumber informasinya.']);
      addTopic('observasi', 'Observasi prosedur', 'keg', 'Berikan umpan balik',
        ['Mengamati penerapan prosedur kerja selama kegiatan berlangsung.', 'Meninjau pelaksanaan prosedur pada kegiatan yang diamati.'],
        ['Menyampaikan umpan balik berdasarkan hasil pengamatan.', 'Membahas penerapan prosedur dengan petugas yang bersangkutan.']);
      addTopic('cocok', 'Pencocokan data', 'keg', 'Tandai perbedaan',
        ['Mencocokkan isian dengan data atau dokumen pendukung yang tersedia.', 'Membandingkan isian pendataan dengan sumber pembanding.'],
        ['Menandai perbedaan isian yang perlu diperiksa kembali.', 'Mencatat bagian yang belum cocok untuk pemeriksaan lanjutan.']);
      addTopic('duplikat', 'Pemeriksaan duplikasi', 'keg', 'Telusuri entri serupa',
        ['Memeriksa kemungkinan entri ganda pada daftar pendataan.', 'Menelusuri kemiripan antarentri untuk memeriksa kemungkinan duplikasi.'],
        ['Menelusuri entri serupa sebelum menetapkan koreksi.', 'Meninjau kembali entri yang terindikasi ganda.']);
      addTopic('isian_kurang', 'Isian belum lengkap', 'kendala', 'Lengkapi isian',
        ['Sebagian isian masih perlu dilengkapi.', 'Ditemukan bagian isian yang belum terisi lengkap.'],
        ['Menindaklanjuti isian yang belum lengkap kepada pihak terkait.', 'Menghubungi pihak terkait untuk melengkapi informasi yang diperlukan.']);
      addTopic('prosedur', 'Penerapan prosedur belum seragam', 'kendala', 'Samakan pemahaman prosedur',
        ['Ditemukan perbedaan penerapan prosedur antarpetugas.', 'Penerapan prosedur pada kegiatan yang diamati belum seragam.'],
        ['Membahas kembali prosedur untuk menyamakan pemahaman petugas.', 'Memberikan penjelasan ulang mengenai bagian prosedur yang diterapkan berbeda.']);
      addTopic('jadwal', 'Jadwal kegiatan bergeser', 'kendala', 'Koordinasikan jadwal baru',
        ['Pelaksanaan kegiatan mengalami pergeseran jadwal.', 'Waktu pelaksanaan kegiatan berbeda dari jadwal awal.'],
        ['Mengoordinasikan penyesuaian jadwal dengan petugas terkait.', 'Menyampaikan perubahan jadwal kepada pihak yang terlibat.']);
      addTopic('bukti', 'Dokumen pendukung belum tersedia', 'kendala', 'Minta dokumen pendukung',
        ['Dokumen pendukung untuk sebagian isian belum tersedia.', 'Sebagian isian belum dapat diperiksa karena dokumen pendukungnya belum tersedia.'],
        ['Meminta dokumen pendukung yang diperlukan untuk pemeriksaan.', 'Menghubungi pihak terkait untuk memperoleh dokumen pembanding.']);

      const units = ['Rumah tangga', 'Responden', 'Keluarga', 'SLS', 'BS'];
      const time = field('keg-time-wrap');
      const controls = document.createElement('div');
      controls.className = 'local-keg-controls';
      controls.innerHTML = '<fieldset id="local-keg-scope" class="local-keg-scope"><legend>Cakupan kegiatan</legend>' +
        '<div class="local-keg-choices">' + Object.entries(scopeDefinitions).map(([key, scope]) =>
          '<label><input type="radio" name="local-keg-scope" value="' + key + '"> ' + scope.label + '</label>'
        ).join('') + '</div></fieldset>' +
        '<div class="local-keg-volume-grid" id="local-keg-volume"><label>Volume<input id="local-keg-count" type="number" step="1" min="0" inputmode="numeric"></label>' +
        '<div id="local-unit" class="local-unit"><label for="local-unit-trigger">Satuan</label><input id="local-keg-unit" type="hidden">' +
        '<button id="local-unit-trigger" class="local-unit-trigger" type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="local-unit-options"><span>Pilih satuan</span>' +
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>' +
        '<div id="local-unit-menu" class="local-unit-menu" hidden><input id="local-unit-search" type="text" role="combobox" aria-label="Cari atau ketik satuan" aria-autocomplete="list" ' +
        'aria-expanded="false" aria-controls="local-unit-options" autocomplete="off" maxlength="60" placeholder="Cari atau ketik satuan">' +
        '<div id="local-unit-options" class="local-unit-options" role="listbox" aria-label="Pilihan satuan"></div></div></div></div>' +
        '<p id="local-keg-error" role="alert"></p>';
      time.before(controls);
      controls.prepend(time);
      field('keg-w1').setAttribute('aria-label', 'Jam mulai');
      field('keg-w2').setAttribute('aria-label', 'Jam selesai');
      field('keg-tgl').setAttribute('aria-label', 'Tanggal kegiatan');

      const selection = { topics: new Set(), variants: {}, generated: '' };
      const mas = field('keg-mas');
      const sol = field('keg-sol');
      const variantsMarkup = target => '<details id="local-' + target + '-variants" class="local-keg-details" hidden>' +
        '<summary>Variasi kalimat terakhir</summary><div></div></details>';
      mas.closest('.keg-field').querySelector('label').htmlFor = 'keg-mas';
      sol.closest('.keg-field').querySelector('label').htmlFor = 'keg-sol';
      mas.closest('.keg-field').querySelector('.keg-quick').innerHTML =
        '<details id="local-keg-activities" class="local-keg-details" open><summary>Tambah cepat • Kegiatan</summary><div class="keg-chip-row"></div></details>' +
        '<details id="local-keg-obstacles" class="local-keg-details keg-obstacles"><summary>Tambah cepat • Kendala lapangan</summary><div class="keg-chip-row"></div></details>' +
        '<p id="local-keg-topics-hint" class="keg-hint">Pilih cakupan untuk menampilkan saran.</p>' + variantsMarkup('mas');
      sol.closest('.keg-field').querySelector('.keg-quick').innerHTML =
        '<div class="keg-quick-title">Saran tindak lanjut</div><div class="keg-chip-row" id="local-keg-actions"></div>' +
        '<p id="local-keg-actions-hint" class="keg-hint">Pilih kegiatan atau kendala untuk melihat saran yang terkait.</p>' + variantsMarkup('sol');
      sol.closest('.keg-field').querySelector(':scope > .keg-hint')?.remove();

      const scopeRadios = [...field('local-keg-scope').querySelectorAll('input')];
      const chosenScope = () => scopeRadios.find(radio => radio.checked)?.value || '';
      const visibleTopics = () => scopeDefinitions[chosenScope()]?.topics || [];
      const volumeInput = field('local-keg-count');
      const unitInput = field('local-keg-unit');
      const unitControl = installUnitCombobox(units);
      const error = field('local-keg-error');
      volumeInput.addEventListener('beforeinput', event => {
        if (event.data && /\D/.test(event.data)) event.preventDefault();
      });

      function volumeSentence(scope, count, unit) {
        const definition = scopeDefinitions[scope];
        if (!definition || !Number.isSafeInteger(count) || count < 0 || !unit) return '';
        const suffix = units.indexOf(unit) >= 0 && unit !== 'BS' && unit !== 'SLS' ? unit.toLocaleLowerCase('id') : unit;
        return count === 0 ? 'Belum ada ' + suffix + ' ' + definition.zero + '.' :
          definition.phrase + ' ' + count.toLocaleString('id') + ' ' + suffix + '.';
      }

      function showVariants(target, reset = false) {
        const variants = field('local-' + target + '-variants');
        const entry = selection.variants[target];
        variants.hidden = !entry;
        if (reset || !entry) variants.open = false;
        variants.lastElementChild.replaceChildren();
        if (!entry) return;
        entry.options.forEach((line, index) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'local-keg-variant';
          button.textContent = line;
          button.setAttribute('aria-pressed', index === entry.index);
          button.onclick = () => {
            const input = field('keg-' + target);
            const items = _kegItems(input.value);
            const previous = items.lastIndexOf(entry.options[entry.index]);
            if (previous < 0) {
              error.textContent = 'Kalimat sebelumnya sudah diedit. Pilih Tambah Cepat untuk memasukkan kalimat baru.';
              return;
            }
            error.textContent = '';
            items[previous] = line;
            input.value = _kegRenderItems(items);
            entry.index = index;
            variants.lastElementChild.querySelectorAll('button').forEach((choice, i) =>
              choice.setAttribute('aria-pressed', index === i));
          };
          variants.lastElementChild.append(button);
        });
      }

      function insertTopic(key, target) {
        const item = bank[key];
        const options = target === 'mas' ? item.uraian : item.solusi;
        const input = field('keg-' + target);
        const lines = _kegItems(input.value);
        const existing = options.findIndex(line => lines.includes(line));
        if (existing < 0) lines.push(options[0]);
        input.value = _kegRenderItems(lines);
        selection.variants[target] = { options, index: Math.max(0, existing) };
        showVariants(target, true);
        error.textContent = '';
        if (target === 'mas') {
          selection.topics.add(key);
          renderActions();
        }
      }

      function chip(key, target) {
        const item = bank[key];
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'keg-chip' + (target === 'mas' && item.grup === 'kendala' ? ' keg-chip-warn' : '');
        button.textContent = '+ ' + (target === 'mas' ? item.label : item.action);
        button.onclick = () => insertTopic(key, target);
        return button;
      }

      function renderActions() {
        const selected = visibleTopics().filter(key => selection.topics.has(key));
        field('local-keg-actions').replaceChildren(...selected.map(key => chip(key, 'sol')));
        field('local-keg-actions-hint').hidden = Boolean(selected.length);
      }

      function renderTopics() {
        const topics = visibleTopics();
        for (const [id, group] of [['local-keg-activities', 'keg'], ['local-keg-obstacles', 'kendala']]) {
          const details = field(id);
          details.hidden = !topics.length;
          details.lastElementChild.replaceChildren(...topics.filter(key => bank[key].grup === group).map(key => chip(key, 'mas')));
        }
        field('local-keg-topics-hint').hidden = Boolean(topics.length);
        renderActions();
        error.textContent = '';
      }

      scopeRadios.forEach(radio => {
        radio.onchange = () => {
          selection.variants = {};
          showVariants('mas', true);
          showVariants('sol', true);
          renderTopics();
        };
      });
      [volumeInput, unitInput].forEach(input => input.addEventListener('input', () => { error.textContent = ''; }));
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
        const list = field('keg-list');
        const rows = currentReport()?.kegiatan || [];
        list.querySelectorAll('.keg-card-time').forEach((timeLabel, index) => {
          showRowScope(timeLabel, scopeDefinitions[rows[index]?.cakupan]);
        });
      };

      openKegModal = rememberModalValues(function (index) {
        originalOpenKegModal(index);
        if (!panel.classList.contains('on')) return;
        const row = currentReport()?.kegiatan?.[index];
        if (!row && !currentReport().kegiatan.length && currentReport().jenis !== 'c') {
          field('keg-w1').value = '08:00';
          field('keg-w2').value = '12:00';
        }
        scopeRadios.forEach(radio => { radio.checked = radio.value === row?.cakupan; });
        volumeInput.value = row?.volume ?? '';
        unitControl.setValue(row?.satuan || '');
        selection.topics = new Set(Array.isArray(row?.topik_kegiatan) ? row.topik_kegiatan : []);
        selection.variants = {};
        selection.generated = row?.kalimat_volume || '';
        field('local-keg-activities').open = true;
        field('local-keg-obstacles').open = false;
        showVariants('mas', true);
        showVariants('sol', true);
        renderTopics();
        panel.querySelector('.keg-modal-body').scrollTop = 0;
      }, 'keg-modal-bg');

      saveKegModal = function () {
        const report = currentReport();
        if (!report) return;
        const scope = chosenScope();
        if (!scope) {
          error.textContent = 'Pilih satu cakupan kegiatan.';
          scopeRadios[0].focus();
          return;
        }
        const hasVolume = volumeInput.value !== '' || Boolean(unitInput.value) || volumeInput.validity.badInput;
        const count = volumeInput.valueAsNumber;
        const unit = unitInput.value;
        if (hasVolume && (!Number.isSafeInteger(count) || count < 0 || !unit)) {
          error.textContent = 'Isi volume dengan bilangan bulat 0 atau lebih dan pilih satuannya.';
          (!Number.isSafeInteger(count) || count < 0 ? volumeInput : unitControl.trigger).focus();
          return;
        }
        error.textContent = '';
        const previous = report.kegiatan[_kegEditIdx];
        const index = previous ? _kegEditIdx : report.kegiatan.length;
        const before = mas.value;
        const lines = _kegItems(before);
        const sentence = hasVolume ? volumeSentence(scope, count, unit) : '';
        const priorLine = lines.indexOf(selection.generated);
        let autoLine = '';
        if (priorLine >= 0) {
          if (sentence) {
            lines[priorLine] = sentence;
            autoLine = sentence;
          } else lines.splice(priorLine, 1);
        } else if (sentence && !lines.includes(sentence) &&
          (previous?.cakupan !== scope || previous?.volume !== count || previous?.satuan !== unit)) {
          lines.push(sentence);
          autoLine = sentence;
        }
        mas.value = _kegRenderItems(lines);
        originalSaveKegModal();
        if (panel.classList.contains('on')) {
          mas.value = before;
          return;
        }
        Object.assign(report.kegiatan[index], {
          cakupan: scope, volume: hasVolume ? count : null, satuan: hasVolume ? unit : '',
          topik_kegiatan: visibleTopics().filter(key => selection.topics.has(key)),
          kalimat_volume: autoLine
        });
        const card = field('keg-list').querySelectorAll('.keg-card')[index];
        showRowScope(card?.querySelector('.keg-card-time'), scopeDefinitions[scope]);
        if (previous) card?.querySelector('.keg-card-act')?.focus({ preventScroll: true });
      };
    }

    function installLocalForm() {
      const bar = field('bottom-action-bar');
      bar.innerHTML = '<div class="local-commands"><button id="local-back" type="button" class="btn btn-secondary">← Kembali</button>' +
        '<span id="local-save-state" class="local-save-status" role="status"></span><div>' +
        '<button id="local-save-report" type="button" class="btn">' + saveIcon + 'Simpan Laporan</button>' +
        '<button id="local-print-report" type="button" class="btn local-primary" hidden>' + printIcon + 'Cetak PDF</button>' +
        '<details id="local-more-actions" hidden><summary aria-label="Aksi lain" title="Aksi lain" class="btn btn-secondary">⋯</summary>' +
        '<div class="local-more-menu"><button id="local-word-report" type="button" class="btn btn-secondary">Ekspor Word</button>' +
        '<button id="local-remove-report" type="button" class="btn btn-secondary">Pindahkan ke Sampah</button></div></details></div></div>';
      field('local-back').onclick = leaveEditorToDash;
      field('local-save-report').onclick = saveOfficially;
      field('local-print-report').onclick = printSaved;
      field('local-word-report').onclick = exportWord;
      field('local-remove-report').onclick = confirmDelete;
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
        popup.hidden = false;
        field('local-trip-trigger').setAttribute('aria-expanded', 'true');
        tripCalendar(popup, {
          start: report.tgl_berangkat, end: report.tgl_kembali || (report.jenis === 'c' ? '' : report.tgl_berangkat),
          anchor: activePerjadinYear() + '-' + new Date().toISOString().slice(5, 10), ranged: report.jenis === 'c',
          bookings: availableSchedule,
          change(start, end) {
            startInput.value = start;
            endInput.value = end;
            hitungLama();
            onForm();
            if (end) { closeCalendar(); field('local-trip-trigger').focus(); }
          }
        });
      };
      document.addEventListener('click', event => {
        if (!field('local-trip-popup').hidden && !dates.contains(event.target)) closeCalendar();
        const more = field('local-more-actions');
        if (more.open && !more.contains(event.target)) more.open = false;
      }, true);
      dates.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !field('local-trip-popup').hidden) {
          event.stopImmediatePropagation();
          closeCalendar();
          field('local-trip-trigger').focus();
        }
      });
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
      employeeCombobox.sync(field('sel-peg'));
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
      openModal('Kembali dari editor?', dirty ? 'Isian sementara dapat dilanjutkan lewat menu Laporan.' : 'Anda akan meninggalkan editor laporan.',
        () => setView(view), 'Ya, kembali');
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

    function open(id) {
      if (!editablePerjadin() || saving || preparingPhotos) return;
      const saved = state.reports.find(row => row.id === id && !row.deleted);
      working = drafts.get(id) || (saved ? structuredClone(saved) : null);
      if (id && !working) { toast('Laporan tidak ditemukan.', 'error'); return; }
      if (!working) {
        working = newReportObj();
        if (currentUser?.role === 'pegawai' && currentUser.nip) {
          working.pegawai_idx = state.pegawai.findIndex(pegawai => String(pegawai.nip) === String(currentUser.nip));
        }
      }
      officialSaved = Boolean(saved);
      dirty = drafts.has(id) || Boolean(saved && saved.status !== 'final');
      saveError = '';
      activeSection = 2;
      state.currentId = working.id;
      viewMode = false;
      if (!field('local-save-report')) installLocalForm();
      resetValidation();
      _allowEditorOpen = true;
      try { setView('editor'); } finally { _allowEditorOpen = false; }
      requestPerjadinSignature(working.pegawai_idx);
      if (!editorReducedMotion.matches) field('v-editor').animate(
        [{opacity:0,translate:'0 4px'},{opacity:1,translate:'0 0'}],{duration:190,easing:'ease-out'});
    }
    ensureCurrent = () => { if (working) renderEditor(); };
    newReport = () => open();
    openReport = openReportEditable = open;
    confirmEdit = id => {
      if (!editablePerjadin()) return;
      openModal('Edit laporan?', 'Buka laporan ini untuk diperbarui?', () => open(id), 'Edit laporan');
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
    const prepareDocumentation = addDokumentasi;
    addDokumentasi = async function (event) {
      if (!working || saving || !event.target.files?.length) return;
      preparingPhotos++;
      updateCommands();
      try { await prepareDocumentation(event); }
      catch (error) { toast('Gagal menyiapkan dokumentasi: ' + error.message,'error'); }
      finally { preparingPhotos--; updateCommands(); }
    };
    return {
      drafts: () => [...drafts.values()],
      discard: id => {
        drafts.delete(id);
        if (working?.id === id) dirty = false;
      },
      busy: () => saving || preparingPhotos > 0,
      syncSignature,
      clear: () => { drafts.clear(); working = null; resetValidation(); }
    };
})();

function updatePerjadinAfterMutation() {
  renderDash();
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
      try {
        await apiPostNet({action:deleted ? 'softDeleteReport' : 'restoreReport',id},0,true);
        report.deleted = deleted;
        report.deletedAt = deleted ? Date.now() : null;
        report.updated = Date.now();
        perjadinDataRevision++;
        if (deleted) {
          perjadinEditor.discard(id);
          if (document.getElementById('v-editor').classList.contains('on')) setView('dash');
        }
        updatePerjadinAfterMutation();
        toast(deleted ? 'Laporan dipindahkan ke Sampah.' : 'Laporan dipulihkan.');
      } catch (error) { toast(error.message,'error'); }
    }, deleted ? 'Hapus' : 'Pulihkan');
}
deleteReport = id => changePerjadinTrash(id,true);
restoreReport = id => changePerjadinTrash(id,false);
confirmDelete = () => { const report = currentReport(); if (report) deleteReport(report.id); };

const showPerjadinReport = openReportView;
openReportView = function (id) {
  showPerjadinReport(id);
  const foot = document.querySelector('#view-modal-bg .view-modal-foot, #view-modal-bg .view-modal-footer');
  if (!foot || _viewId !== id) return;
  foot.innerHTML = '<button type="button" class="btn btn-ghost">Tutup</button>' +
    (editablePerjadin() ? '<button type="button" class="btn btn-secondary">Edit laporan</button>' : '') +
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
  originalPerjadinStatus(status);
  perjadinDashboard.status(status === 'saving');
};
const originalPerjadinLogout = doLogout;
doLogout = function () {
  if (perjadinEditor.busy()) { toast('Tunggu hingga proses laporan selesai.', 'warn'); return; }
  perjadinEditor.clear();
  perjadinDashboard.clear();
  signatureAvailability.clear();
  setView('dash');
  originalPerjadinLogout();
};
initLogin();
