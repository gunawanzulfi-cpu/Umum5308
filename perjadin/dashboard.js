const perjadinHost = document.getElementById('perjadin-ui');
const perjadinDashboard = (() => {
  const host = perjadinHost;
  const root = host.attachShadow({ mode:'open' });
  root.append(document.getElementById('perjadin-dashboard-template').content.cloneNode(true));
  const get = id => root.getElementById(id);
  const encode = escHtml;
  const icon = name => '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (get('i-' + name)?.innerHTML || '') + '</svg>';
  const pad = value => String(value).padStart(2, '0');
  const number = new Intl.NumberFormat('id-ID');
  const calendarDateFormat = new Intl.DateTimeFormat('id-ID', { day:'numeric', month:'long', year:'numeric', timeZone:'UTC' });
  const calendarMonthFormat = new Intl.DateTimeFormat('id-ID', { month:'long', year:'numeric', timeZone:'UTC' });
  const dateFormat = new Intl.DateTimeFormat('id-ID', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
  const formatDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    ? dateFormat.format(new Date(value + 'T00:00:00Z')) : '—';
  const byName = (a,b) => a.localeCompare(b,'id');
  const nameWithoutTitle = name => name.split(',', 1)[0].trim();
  const hasEmployee = name => !/^[\s\-‐‑‒–—―−]*$/.test(nameWithoutTitle(String(name || '')));
  const reportEmployeeName = report => hasEmployee(report.employee) ? nameWithoutTitle(report.employee) : 'Pegawai belum terhubung';
  const types = { a:{name:'Translok ≤ 8 jam',short:'Translok'}, b:{name:'Supervisi >8 jam',short:'Supervisi'}, c:{name:'Perjadin Biasa',short:'Perjadin'} };
  const months = BULAN;
  const earliestYear = '2026';
  const availableYear = year => /^[1-9]\d{3}$/.test(year) && year >= earliestYear;
  const hasReportDate = date => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date);
  const visibleReport = report => !report.deleted && report.hasContent !== false;
  const editableAccount = () => editablePerjadin();
  const isPortalEmployee = () => currentUser?.portalRole === 'pegawai';
  const addOptions = (select, options) => options.forEach(([value,label]) => select.add(new Option(label,value)));
  const currentMonth = () => {
    const now = new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1);
  };
  const currentYear = () => String(Math.max(Number(earliestYear), new Date().getFullYear()));
  let yearSelected = false;
  let mainLoading = false;
  let dashboardSpinner = false;
  let reports = [];
  let staff = [];
  let peerRanking;
  let peerSearch;
  let dashboardAll = false;
  let peerReportsRequest;
  let dashboardMonth = currentMonth();
  let cache = {main:null, activity:null, months:{}};
  let activeCalendar;
  let activity;
  let sidebarFrame = null;
  let sidebarGeneration = 0;
  const sidebarRequests = new Map();
  let dashboardVersion;
  let staffVersion;
  let cacheKey;
  let mainRequest;
  let refreshingActivity = false;

  function readCache() {
    const session = portalOn() ? portal.current() : null;
    if (!session) return;
    const legacy = 'perjadin.portal.dashboard.v2:' + (session.profile.user_id || currentUser.username) + ':' + currentUser.portalRole;
    const key = portal.accountCacheKey?.('perjadin.dashboard.v2', session) || legacy;
    if (cacheKey === key) return;
    if (cacheKey) clear();
    cacheKey = key;
    for (const candidate of new Set([key, legacy])) {
      for (const storage of [localStorage, sessionStorage]) {
        try {
          const stored = JSON.parse(storage.getItem(candidate));
          if (!stored?.months) continue;
          cache = stored;
          // Older snapshots lack the flag derived from full report content.
          if (!Array.isArray(cache.main?.reports) ||
              !cache.main.reports.every(report => typeof report.hasContent === 'boolean')) cache.main = null;
          if (candidate !== key || storage !== localStorage) persistCache();
          return;
        } catch (_) {}
      }
    }
  }

  function persistCache() {
    const session = portalOn() ? portal.current() : null;
    if (!session || !cacheKey) return;
    const key = portal.accountCacheKey?.('perjadin.dashboard.v2', session) ||
      'perjadin.portal.dashboard.v2:' + (session.profile.user_id || session.profile.username) + ':' + session.profile.role;
    if (key !== cacheKey) return;
    const payload = JSON.stringify(cache);
    for (const storage of [localStorage, sessionStorage]) {
      try { storage.setItem(cacheKey, payload); return; } catch (_) {}
    }
  }

  const columns = [
    { key: 'employee', label: 'Pegawai', min: 122, weight: 19 },
    { key: 'title', label: 'Kegiatan', min: 155, weight: 35 },
    { key: 'destination', label: 'Tujuan', min: 78, weight: 12.5 },
    { key: 'date', label: 'Tanggal', min: 86, weight: 12.5 },
    { key: 'type', label: 'Jenis', min: 72, weight: 9 },
    { key: 'actions', label: 'Aksi', min: 96, weight: 12 }
  ];
  let page = 1;
  let sortKey = 'date';
  let sortDirection = -1;
  let rankingType = 'a';
  let rankingPage = 1;
  let renderedRanking;
  let renderedMonthChart;
  let monthPickedOnChart = false;
  let resizeSession = null;
  let feedbackTimer;
  const table = get('report-table');
  const head = get('report-head');
  const columnGroup = get('report-columns');
  const reportBody = get('report-body');
  const rankingBody = get('ranking-body');
  const rankSegmentCount = 24;
  const rankColors = [[34,197,94], [132,204,22], [234,179,8], [249,115,22], [220,38,38]];
  const controls = [get('year'), get('month'), get('employee'), get('type')];
  const dialog = get('dialog');
  const dialogContent = get('dialog-content');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const counters = new WeakMap();
  function includesCalendarMonth(report, month) {
    return report && !report.deleted && Boolean(report.date) && report.date.slice(0,7) <= month &&
      (report.endDate || report.date).slice(0,7) >= month;
  }

  function tripCalendar(root, { start = '', end = '', anchor, ranged, bookings, change, confirm = false, dim = confirm, min = '', max = '' }) {
    const names = { a: 'Translok', b: 'Supervisi', c: 'Perjadin Biasa' };
    const monthFormatter = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const dayFormatter = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    let month = new Date((start || anchor || new Date().toISOString().slice(0, 10)).slice(0, 7) + '-01T00:00:00Z');
    const options = root.ownerDocument;
    root.classList.add('trip-calendar');
    const reserved = () => bookings?.() || [];
    const noteMarkup = '<div class="trip-note" role="status"></div>';
    root.innerHTML = '<div class="trip-head"><button type="button" data-trip-nav="-1" aria-label="Bulan sebelumnya">‹</button>' +
      '<strong data-trip-month aria-live="polite"></strong><button type="button" data-trip-nav="1" aria-label="Bulan berikutnya">›</button></div>' +
      '<div class="trip-week" aria-hidden="true"><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span><span>Min</span></div>' +
      '<div class="trip-days" aria-label="Tanggal perjalanan"></div>' + (bookings ? '<div class="trip-legend">' +
      Object.entries(names).map(([key, label]) => '<span><i data-trip-kind="' + key + '"></i>' + label + '</span>').join('') +
      '</div>' : '') + (confirm ? '<div class="preview-calendar-footer">' + noteMarkup +
        '<button type="button" data-trip-save class="preview-calendar-save">Simpan</button></div>' : noteMarkup);
    const days = root.querySelector('.trip-days');
    const note = root.querySelector('.trip-note');
    const save = root.querySelector('[data-trip-save]');
    const isoDate = day => day.toISOString().slice(0, 10);
    function setNote(message, error = false) {
      note.textContent = message;
      note.classList.toggle('is-error', error);
    }
    function render() {
      const selected = root.ownerDocument.activeElement?.dataset.tripDate;
      root.querySelector('[data-trip-month]').textContent = monthFormatter.format(month);
      const firstWeekday = (month.getUTCDay() + 6) % 7;
      const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0)).getUTCDate();
      const available = reserved();
      days.replaceChildren();
      for (let index = 0; index < firstWeekday; index++) days.append(options.createElement('span'));
      for (let n = 1; n <= last; n++) {
        const day = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), n));
        const key = isoDate(day);
        const trip = available.find(item => item.start <= key && item.end >= key);
        const outOfRange = (min && key < min) || (max && key > max);
        const button = options.createElement('button');
        const chosen = Boolean(start && key >= start && key <= (end || start));
        button.type = 'button';
        button.className = 'trip-day' + (chosen ? ' is-picked' : '') + (trip ? ' is-busy' : '') +
          (dim && start ? chosen ? ' preview-picked' : ' preview-unpicked' : '');
        button.textContent = n;
        button.dataset.tripDate = key;
        button.setAttribute('aria-pressed', chosen);
        const label = dayFormatter.format(day);
        if (trip) {
          button.dataset.tripKind = trip.type;
          button.setAttribute('aria-disabled', 'true');
          button.title = names[trip.type] + ' · ' + trip.title;
          button.setAttribute('aria-label', label + ', terpakai. ' + button.title);
        } else if (outOfRange) {
          button.setAttribute('aria-disabled', 'true');
          button.title = 'Tanggal di luar rentang realisasi.';
          button.setAttribute('aria-label', label + ', di luar rentang realisasi');
        } else button.setAttribute('aria-label', label);
        days.append(button);
      }
      if (save) save.disabled = !start || !end || Boolean((min && start < min) || (max && end > max));
      if (selected) days.querySelector('[data-trip-date="' + selected + '"]')?.focus({ preventScroll: true });
    }
    function describe() {
      return start ? (ranged && !end ? dayFormatter.format(new Date(start)) + ' · pilih tanggal akhir' :
        dayFormatter.format(new Date(start)) + (end !== start ? ' – ' + dayFormatter.format(new Date(end)) : '')) :
        (ranged ? 'Pilih tanggal mulai dan akhir.' : 'Pilih tanggal.');
    }
    root.onclick = event => {
      if (event.target.closest('[data-trip-save]')) {
        if (!save.disabled) change(start, end);
        return;
      }
      const nav = event.target.closest('[data-trip-nav]');
      if (nav) {
        month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + Number(nav.dataset.tripNav), 1));
        render();
        return;
      }
      const button = event.target.closest('[data-trip-date]');
      if (!button) return;
      const day = button.dataset.tripDate;
      if (button.hasAttribute('aria-disabled')) {
        setNote(button.classList.contains('is-busy') ? 'Tanggal sudah terpakai · ' + button.title : button.title, true);
        return;
      }
      const choosingEnd = ranged && start && !end && day >= start;
      if (choosingEnd) {
        const clash = reserved().find(trip => trip.start <= day && trip.end >= start);
        if (clash) {
          setNote('Rentang bertabrakan dengan ' + names[clash.type] + ' · ' + clash.title, true);
          return;
        }
        end = day;
      } else {
        start = day;
        end = ranged ? '' : day;
      }
      render();
      setNote(describe());
      if (!confirm) change(start, end);
    };
    render();
    setNote(describe());
  }

  function createComboboxes(chevron, check, root = document) {
    const labels = new WeakMap();
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let openedDrop = null;
    let dropId = 0;

    function closeDropdown(restoreFocus = false) {
      if (!openedDrop) return;
      const { shell, trigger, input, popup, syncSelection } = openedDrop;
      shell.classList.remove('is-open');
      trigger.setAttribute('aria-expanded', 'false');
      if (input) {
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      }
      if (restoreFocus) trigger.focus();
      if (input && !popup.contains(input)) input.hidden = true;
      popup.inert = true;
      openedDrop = null;
      syncSelection();
      if (reducedMotion.matches) popup.hidden = true;
      else setTimeout(() => {
        if (!shell.classList.contains('is-open')) popup.hidden = true;
      }, 240);
    }

    function mountCombobox(select) {
      const label = select.getAttribute('aria-label') || select.labels[0].firstChild.textContent.trim();
      const editable = select.hasAttribute('data-editable');
      const inlineSearch = editable && select.hasAttribute('data-inline-search');
      const searchInput = '<input class="drop-input" data-slot="combobox-input" type="text" role="combobox" aria-autocomplete="list" ' +
        'aria-expanded="false" autocomplete="off" placeholder="Cari nama pegawai…">';
      const shell = document.createElement('div');
      shell.className = 'drop-shell';
      if (select.hasAttribute('data-wide')) shell.dataset.wide = '';
      shell.innerHTML = '<button type="button" class="button drop-trigger" data-slot="combobox-trigger" aria-haspopup="listbox" aria-expanded="false">' +
        '<span class="drop-text" data-slot="combobox-value"><span></span></span>' + chevron +
        '</button>' + (inlineSearch ? searchInput : '') + '<div class="drop-menu" data-slot="combobox-content" inert hidden>' +
        (editable && !inlineSearch ? '<div class="drop-search">' + searchInput + '</div>' : '') +
        '<div data-slot="combobox-list" role="listbox"></div></div>';
      const trigger = shell.querySelector('button');
      const input = shell.querySelector('input');
      const popup = shell.querySelector('.drop-menu');
      const searchHeader = popup.querySelector('.drop-search');
      const list = popup.querySelector('[role="listbox"]');
      const text = trigger.querySelector('.drop-text');
      list.id = 'options-' + (++dropId);
      list.setAttribute('aria-label', label);
      trigger.setAttribute('aria-controls', list.id);
      if (input) {
        input.setAttribute('aria-label', 'Cari nama pegawai');
        input.setAttribute('aria-controls', list.id);
        input.hidden = inlineSearch;
      }
      select.hidden = true;
      select.after(shell);

      function syncSelection() {
        const selected = select.selectedOptions[0]?.textContent || label;
        text.dataset.layoutText = selected;
        text.firstElementChild.textContent = selected;
        trigger.setAttribute('aria-label', label + ', ' + selected);
        list.querySelectorAll('.drop-option').forEach(item => {
          item.setAttribute('aria-selected', Number(item.dataset.index) === select.selectedIndex);
        });
      }
      labels.set(select, syncSelection);

      function focusOption(option) {
        if (input) {
          list.querySelector('[data-active]')?.removeAttribute('data-active');
          input.removeAttribute('aria-activedescendant');
          if (option) {
            option.dataset.active = '';
            input.setAttribute('aria-activedescendant', option.id);
          }
        } else option?.focus({ preventScroll: true });
        if (!option) return;
        const top = option.offsetTop - (searchHeader?.offsetHeight || 0);
        if (top < popup.scrollTop) popup.scrollTop = top;
        const bottom = option.offsetTop + option.offsetHeight;
        if (bottom > popup.scrollTop + popup.clientHeight) popup.scrollTop = bottom - popup.clientHeight;
      }

      function renderOptions(query = '') {
        const normalized = query.trim().toLocaleLowerCase('id');
        const matches = Array.from(select.options).filter(option => (
          !option.hidden && (!normalized || (option.value && !option.hasAttribute('data-placeholder') && option.textContent.toLocaleLowerCase('id').includes(normalized)))
        ));
        list.replaceChildren(...matches.map(option => {
          const item = document.createElement('button');
          item.type = 'button';
          item.className = 'drop-option';
          item.role = 'option';
          item.tabIndex = -1;
          item.id = list.id + '-' + option.index;
          item.dataset.slot = 'combobox-item';
          item.dataset.index = option.index;
          item.setAttribute('aria-selected', option.selected);
          const caption = document.createElement('span');
          caption.className = 'drop-option-text';
          caption.dataset.layoutText = option.textContent;
          const text = document.createElement('span');
          text.textContent = option.textContent;
          caption.append(text);
          item.append(caption);
          item.insertAdjacentHTML('beforeend', check);
          return item;
        }));
        if (!matches.length) {
          list.innerHTML = '<div class="drop-empty" data-slot="combobox-empty" role="option" aria-disabled="true">Pegawai tidak ditemukan.</div>';
        }
        popup.classList.remove('align-end');
        if (popup.getBoundingClientRect().right > document.documentElement.clientWidth - 8) popup.classList.add('align-end');
        return Array.from(list.querySelectorAll('.drop-option'));
      }

      function openDropdown() {
        if (openedDrop?.shell !== shell) closeDropdown();
        root.querySelectorAll('.menu-wrap[open]').forEach(menu => { menu.open = false; });
        popup.hidden = false;
        popup.getBoundingClientRect();
        shell.classList.add('is-open');
        trigger.setAttribute('aria-expanded', 'true');
        popup.inert = false;
        popup.scrollTop = 0;
        openedDrop = { shell, trigger, input, popup, syncSelection };
        const options = renderOptions();
        if (input) {
          input.hidden = false;
          input.value = '';
          input.setAttribute('aria-expanded', 'true');
          input.focus({ preventScroll: true });
        }
        focusOption(options.find(item => Number(item.dataset.index) === select.selectedIndex) || options[0]);
      }

      function choose(item) {
        if (!item) return;
        select.selectedIndex = Number(item.dataset.index);
        closeDropdown(true);
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }

      trigger.addEventListener('click', () => openedDrop?.shell === shell ? closeDropdown(true) : openDropdown());
      trigger.addEventListener('keydown', event => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        openDropdown();
      });
      list.addEventListener('click', event => choose(event.target.closest('.drop-option')));
      input?.addEventListener('input', () => {
        if (openedDrop?.shell === shell) focusOption(renderOptions(input.value)[0]);
      });
      if (input) list.addEventListener('pointerdown', event => {
        if (event.target.closest('.drop-option')) event.preventDefault();
      });
      shell.addEventListener('keydown', event => {
        if (openedDrop?.shell !== shell) return;
        if (event.key === 'Escape' || event.key === 'Tab') {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
          }
          closeDropdown(true);
          return;
        }
        if (input && event.key === 'Enter') {
          event.preventDefault();
          choose(list.querySelector('[data-active]'));
          return;
        }
        const options = Array.from(list.querySelectorAll('.drop-option'));
        if (!options.length) return;
        const current = options.indexOf(input ? list.querySelector('[data-active]') : root.activeElement);
        let next;
        if (!input && event.key === 'Home') next = options[0];
        else if (!input && event.key === 'End') next = options.at(-1);
        else if (event.key === 'ArrowDown') next = options[(current + 1) % options.length];
        else if (event.key === 'ArrowUp') next = options[(current - 1 + options.length) % options.length];
        else if (!input && event.key.length === 1 && event.key !== ' ') {
          const letter = event.key.toLocaleLowerCase('id');
          const candidates = options.slice(current + 1).concat(options.slice(0, current + 1));
          next = candidates.find(option => option.firstElementChild.textContent.toLocaleLowerCase('id').startsWith(letter));
        }
        if (!next) return;
        event.preventDefault();
        focusOption(next);
      });
      select.addEventListener('change', syncSelection);
      syncSelection();
      return trigger;
    }

    document.addEventListener('click', event => {
      if (openedDrop && !event.composedPath().includes(openedDrop.shell)) closeDropdown();
    });

    return {
      mount: mountCombobox,
      close: closeDropdown,
      sync: select => labels.get(select)?.()
    };
  }

  const { mount: mountCombobox, close: closeDropdown, sync: syncCombobox } = createComboboxes(icon('down'), icon('check'));

  function updateYears() {
    const year = get('year');
    const selected = year.value;
    const now = currentYear();
    const yearsWithData = [...new Set([...dashboardReports(), ...(peerRanking || [])].filter(report => visibleReport(report) && hasReportDate(report.date))
      .map(report => report.date.slice(0, 4)).filter(availableYear))].sort().reverse();
    const years = [...new Set([now, ...yearsWithData])].sort().reverse();
    year.options.length = 1;
    addOptions(year, years.map(value => [value, value]));
    year.value = yearSelected && (!selected || years.includes(selected)) ? selected : now;
  }
  updateYears();
  addOptions(get('month'), months.map((month, i) => [pad(i + 1), month]));
  addOptions(get('type'), Object.entries(types).map(([key, kind]) => [key, kind.name]));
  [...controls, get('page-size')].forEach(mountCombobox);
  function countTo(element, target) {
    const previous = counters.get(element);
    if (previous?.target === target && !reducedMotion.matches) return;
    if (previous) cancelAnimationFrame(previous.frame);
    const start = previous?.value || 0;
    const counter = { value: start, target, frame: 0 };
    counters.set(element, counter);
    element.setAttribute('aria-label', number.format(target));
    element.textContent = number.format(start);
    if (start === target || reducedMotion.matches) {
      counter.value = target;
      element.textContent = number.format(target);
      return;
    }
    const started = performance.now();
    function animate(now) {
      if (!element.isConnected) return;
      const progress = reducedMotion.matches ? 1 : Math.max(0, Math.min(1, (now - started) / 560));
      const eased = 1 - (1 - progress) ** 3;
      counter.value = Math.round(start + (target - start) * eased);
      element.textContent = number.format(counter.value);
      if (progress < 1) counter.frame = requestAnimationFrame(animate);
    }
    counter.frame = requestAnimationFrame(animate);
  }

  function renderOverview(filtered) {
    countTo(get('metric-total'), filtered.length);
    Object.keys(types).forEach(key => {
      countTo(get('metric-' + key), filtered.filter(report => report.type === key).length);
    });
    const monthly = Array(12).fill(0);
    filtered.forEach(report => {
      if (hasReportDate(report.date)) monthly[Number(report.date.slice(5, 7)) - 1]++;
    });
    const chartVersion = JSON.stringify([controls.map(control => control.value), showingAllReports(), monthly]);
    if (chartVersion === renderedMonthChart) return;
    renderedMonthChart = chartVersion;

    const max = Math.max(1, ...monthly);
    const month = get('month').value;
    const chart = get('month-chart');
    const focusedMonth = chart.contains(root.activeElement) ? root.activeElement.dataset.month : null;
    get('chart-caption').textContent = 'Laporan per bulan · ' + (get('year').value || 'Semua tahun');
    chart.innerHTML = monthly.map((count, i) => {
      const key = pad(i + 1);
      const label = months[i] + ', ' + count + ' laporan';
      return '<button type="button" class="month-column" data-month="' + key + '" aria-pressed="' + (month === key) +
        '" aria-label="' + label + '" data-tip="' + label + '"><span class="month-bar" aria-hidden="true" style="height:' +
        (100 * count / max) + '%"></span></button>';
    }).join('');
    get('month-labels').innerHTML = months.map((label, i) => (
      '<span' + (month === pad(i + 1) ? ' class="is-selected"' : '') + '>' + label.slice(0, 3) + '</span>'
    )).join('');
    if (focusedMonth) chart.querySelector('[data-month="' + focusedMonth + '"]')?.focus({preventScroll:true});
    if (!reducedMotion.matches) {
      chart.querySelectorAll('.month-bar').forEach((bar, i) => {
        if (!monthly[i]) return;
        bar.animate([{ scale:'1 0' }, { scale:'1 1' }], {
          duration:460, delay:i * 18, easing:'cubic-bezier(.2,.75,.25,1)', fill:'backwards'
        });
      });
    }
  }

  function syncRankPixelSize() {
    rankingBody.style.setProperty('--rank-pixel', (1 / window.devicePixelRatio) + 'px');
  }
  syncRankPixelSize();
  window.addEventListener('resize', syncRankPixelSize);

  function rankColor(count, highest, lowest) {
    if (highest === lowest) return 'rgb(' + rankColors[0].join(' ') + ')';
    const position = (rankColors.length - 1) * (highest - count) / (highest - lowest);
    const index = Math.min(rankColors.length - 2, Math.floor(position));
    const fraction = position - index;
    const color = rankColors[index].map((channel, i) => Math.round(channel + (rankColors[index + 1][i] - channel) * fraction));
    return 'rgb(' + color.join(' ') + ')';
  }

  function clearRankingSearch() {
    if (peerSearch) clearTimeout(peerSearch.timer);
    peerSearch = undefined;
  }

  function peerRowsForRanking(query) {
    if (!isPortalEmployee()) return [];
    if (!query || !peerRanking) {
      clearRankingSearch();
      return peerRanking;
    }
    if (peerSearch?.query === query) return peerSearch.rows;
    clearRankingSearch();
    const owner = currentUser;
    const search = {query};
    peerSearch = search;
    search.timer = setTimeout(async () => {
      try {
        const result = await portal.callApp(API_URL, 'dashboard.ranking', {query});
        if (!Array.isArray(result.peerRanking)) throw Error('Hasil pencarian ringkasan tidak lengkap.');
        search.rows = result.peerRanking;
      } catch (_) {
        search.error = true;
      }
      if (owner === currentUser && search === peerSearch) renderRanking(filterReports());
    }, 250);
  }

  function renderRanking(filtered) {
    if (mainLoading) return;
    const query = searchQuery();
    const filters = controls.map(control => control.value);
    const selectedEmployee = filters[2];
    const peers = peerRowsForRanking(query);
    const counts = new Map();
    if (peers) {
      staff.forEach(name => {
        if ((!selectedEmployee || name === selectedEmployee) &&
            (!query || [nameWithoutTitle(name), name].join(' ').toLocaleLowerCase('id').includes(query))) counts.set(name, 0);
      });
      const countReport = (report, count) => {
        if (report.type === rankingType && hasEmployee(report.employee)) counts.set(report.employee, (counts.get(report.employee) || 0) + count);
      };
      filtered.forEach(report => countReport(report, 1));
      peers.forEach(row => { if (matchesReportFilters(row, filters)) countReport(row, row.count); });
    }
    const ranked = [...counts].sort(([nameA, countA], [nameB, countB]) => countB - countA || byName(nameA, nameB));
    const highest = ranked[0]?.[1] || 0;
    const lowest = ranked.findLast(([, count]) => count > 0)?.[1] || 0;
    const totalPages = Math.max(1, Math.ceil(ranked.length / 5));
    rankingPage = Math.min(rankingPage, totalPages);
    const start = (rankingPage - 1) * 5;
    const visible = ranked.slice(start, start + 5);
    get('ranking-category').textContent = types[rankingType].name;
    get('rank-page').textContent = rankingPage + ' / ' + totalPages;
    get('rank-previous').disabled = rankingPage === 1;
    get('rank-next').disabled = rankingPage === totalPages;
    root.querySelectorAll('[data-category]').forEach(button => {
      button.setAttribute('aria-pressed', button.dataset.category === rankingType);
    });
    const message = peers ? 'Tidak ada pegawai yang cocok dengan filter.' : peerSearch?.error ? 'Gagal memuat hasil pencarian ringkasan.' :
      query && peerRanking ? 'Memuat hasil pencarian…' : 'Data peringkat pegawai belum tersedia.';
    const rankingView = JSON.stringify([rankingType, rankingPage, highest, lowest, visible, message]);
    if (renderedRanking === rankingView) return;
    renderedRanking = rankingView;
    rankingBody.style.setProperty('--rank-number-width', Math.max(3, number.format(highest).length) + 'ch');
    rankingBody.innerHTML = visible.length ? visible.map(([name, count], i) => {
      const displayName = encode(nameWithoutTitle(name));
      const filledSegments = !count || highest <= rankSegmentCount ? count : Math.max(1, Math.round(rankSegmentCount * count / highest));
      const color = count ? ' style="--rank-color:' + rankColor(count, highest, lowest) + '"' : '';
      const segments = Array.from({length:rankSegmentCount}, (_, index) =>
        '<span class="rank-segment' + (index < filledSegments ? ' is-filled' : '') + '"></span>'
      ).join('');
      return '<tr><td>' + (start + i + 1) + '</td><td class="rank-name" title="' + displayName + '">' + displayName +
        '</td><td><div class="rank-cell"><span class="rank-track" aria-hidden="true"><span class="rank-fill"' +
        color + '>' + segments + '</span></span><strong></strong></div></td></tr>';
    }).join('') : '<tr><td colspan="3" class="rank-empty">' + message + '</td></tr>';
    rankingBody.querySelectorAll('.rank-cell strong').forEach((element, i) => countTo(element, visible[i][1]));
    if (!reducedMotion.matches) {
      rankingBody.querySelectorAll('.rank-fill').forEach((bar, i) => {
        if (!visible[i][1]) return;
        bar.animate([{ clipPath:'inset(0 100% 0 0)' }, { clipPath:'inset(0)' }], {
          duration:460, delay:i * 24, easing:'cubic-bezier(.2,.75,.25,1)', fill:'backwards'
        });
      });
    }
  }

  columns.forEach((column, i) => {
    const col = document.createElement('col');
    col.style.width = column.weight + '%';
    columnGroup.append(col);
    const th = document.createElement('th');
    th.scope = 'col';
    if (column.key === 'actions') th.textContent = column.label;
    else {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sort';
      button.innerHTML = column.label + icon('up');
      button.dataset.sort = column.key;
      th.append(button);
      const grip = document.createElement('button');
      grip.type = 'button';
      grip.className = 'resize';
      grip.dataset.resize = i;
      grip.setAttribute('role', 'separator');
      grip.setAttribute('aria-orientation', 'vertical');
      grip.setAttribute('aria-label', 'Ubah lebar kolom ' + column.label);
      grip.title = 'Geser untuk mengubah lebar. Gunakan panah kiri dan kanan dengan keyboard.';
      th.append(grip);
    }
    head.append(th);
  });

  function currentWidths() {
    return Array.from(head.cells, cell => cell.getBoundingClientRect().width);
  }

  function resizeColumn(index, start, delta) {
    const leftWidth = start[index];
    const rightWidth = start[index + 1];
    const minLeft = Math.min(columns[index].min, leftWidth);
    const minRight = Math.min(columns[index + 1].min, rightWidth);
    const movement = Math.max(minLeft - leftWidth, Math.min(rightWidth - minRight, delta));
    const columnWidths = [...start];
    columnWidths[index] += movement;
    columnWidths[index + 1] -= movement;
    const total = columnWidths.reduce((sum, width) => sum + width, 0);
    columnWidths.forEach((width, i) => { columnGroup.children[i].style.width = (100 * width / total) + '%'; });
    updateGripValues(columnWidths);
  }

  function updateGripValues(widths) {
    head.querySelectorAll('[data-resize]').forEach(grip => {
      const i = Number(grip.dataset.resize);
      const min = Math.min(columns[i].min, widths[i]);
      const max = widths[i] + widths[i + 1] - Math.min(columns[i + 1].min, widths[i + 1]);
      grip.setAttribute('aria-valuemin', Math.round(min));
      grip.setAttribute('aria-valuemax', Math.round(max));
      grip.setAttribute('aria-valuenow', Math.round(widths[i]));
    });
  }

  head.addEventListener('pointerdown', event => {
    const grip = event.target.closest('[data-resize]');
    if (!grip || event.button !== 0) return;
    resizeSession = { x: event.clientX, widths: currentWidths(), grip };
    grip.setPointerCapture(event.pointerId);
    grip.classList.add('active');
    host.classList.add('resizing');
  });
  head.addEventListener('pointermove', event => {
    if (!resizeSession) return;
    const { x, widths, grip } = resizeSession;
    resizeColumn(Number(grip.dataset.resize), widths, event.clientX - x);
  });
  head.addEventListener('lostpointercapture', () => {
    if (!resizeSession) return;
    resizeSession.grip.classList.remove('active');
    host.classList.remove('resizing');
    resizeSession = null;
  });
  head.addEventListener('keydown', event => {
    const grip = event.target.closest('[data-resize]');
    if (!grip || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    resizeColumn(Number(grip.dataset.resize), currentWidths(), event.key === 'ArrowLeft' ? -12 : 12);
  });
  head.addEventListener('click', event => {
    const button = event.target.closest('[data-sort]');
    if (!button) return;
    const key = button.dataset.sort;
    sortDirection = key === sortKey ? -sortDirection : key === 'date' ? -1 : 1;
    sortKey = key;
    resetReportPage();
  });
  new ResizeObserver(() => updateGripValues(currentWidths())).observe(table);

  function searchQuery() { return get('query').value.trim().toLocaleLowerCase('id'); }

  function matchesReportFilters(report, [year, month, employee, type], ignoreMonth = false) {
    return visibleReport(report) &&
      (!hasReportDate(report.date) || availableYear(report.date.slice(0, 4))) &&
      (!year || report.date.slice(0, 4) === year) &&
      (ignoreMonth || !month || report.date.slice(5, 7) === month) &&
      (!employee || report.employee === employee) &&
      (!type || report.type === type);
  }

  function filterReports({ignoreMonth = false, rows = reports} = {}) {
    const filters = controls.map(control => control.value);
    const query = searchQuery();
    return rows.filter(report => matchesReportFilters(report, filters, ignoreMonth) &&
      (!query || [reportEmployeeName(report), report.employee, report.destination, report.title].join(' ').toLocaleLowerCase('id').includes(query)));
  }

  function rowAction(report, action, name, label) {
    return '<button type="button" class="button row-action icon-button" data-report="' +
      report.id + '" data-action="' + action + '" title="' + label + '" aria-label="' + label + ' ' +
      encode(report.title) + '">' + icon(name) + '</button>';
  }

  function dateRangeLabel(start, end) {
    return formatDate(start) + (end && end !== start ? ' – ' + formatDate(end) : '');
  }

  function renderActivity() {
    const list = get('activity-list');
    const latest = activity?.filter(report => hasEmployee(report.employee) && /^\d{4}-\d{2}-\d{2}$/.test(report.date));
    list.setAttribute('aria-busy', String(!latest));
    if (!latest) {
      list.innerHTML = '<li class="activity-row activity-placeholder" aria-hidden="true"><span class="skeleton"></span><span class="skeleton"></span></li>'.repeat(4);
      return;
    }
    list.innerHTML = latest.length ? latest.map(report => {
      const cleanName = report.employee.split(',', 1)[0].trim()
        .replace(/^(?:(?:Prof|Dr|Drs|Dra|Ir|Hj|H)\.\s*)+/i, '')
        .replace(/\s+(?:[SM]\.(?:[a-z]+\.)*[a-z]+\.?|A\.Md\.?|Ph\.D\.?)(?=\s|$).*$/i, '');
      const words = cleanName.split(/\s+/).filter(Boolean).slice(0, 2);
      const name = words.join(' ');
      const initials = words.map(word => word[0]).join('').toUpperCase();
      const detail = types[report.type].short + ' ke ' + report.destination + ' · ' + dateRangeLabel(report.date, report.endDate);
      return '<li class="activity-row"><span class="activity-avatar" data-trip-kind="' + report.type + '" aria-hidden="true">' +
        encode(initials) + '</span><div class="activity-text" title="' + encode(report.employee + ' · ' + report.title + ' · ' + detail) +
        '"><span class="activity-name">' + encode(name) + '</span><span class="activity-meta"> · ' +
        encode(detail) + '</span></div></li>';
    }).join('') : '<li class="activity-empty">Belum ada aktivitas laporan.</li>';
  }

  function reportsByCalendarDay(month, items) {
    const [year, index] = month.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, index, 0)).getUTCDate();
    const first = month + '-01';
    const last = month + '-' + pad(lastDay);
    const days = Array.from({ length: lastDay }, () => []);
    const ownOnly = (currentUser?.portalRole || currentUser?.role) === 'pegawai' && !showingAllReports();
    items.forEach(report => {
      if (!hasEmployee(report.employee) || (ownOnly && !report.own)) return;
      const end = report.endDate || report.date;
      const startDay = report.date < first ? 1 : Number(report.date.slice(8, 10));
      const endDay = end > last ? lastDay : Number(end.slice(8, 10));
      for (let day = startDay; day <= endDay; day++) days[day - 1]?.push(report);
    });
    return days;
  }

  function renderDashboardCalendar() {
    const start = new Date(dashboardMonth + '-01T00:00:00Z');
    const offset = (start.getUTCDay() + 6) % 7;
    get('dashboard-calendar-month').textContent = calendarMonthFormat.format(start);
    const days = get('dashboard-calendar-days');
    const calendar = activeCalendar?.month === dashboardMonth ? activeCalendar : null;
    days.setAttribute('aria-busy', String(!calendar));
    if (!calendar) {
      days.innerHTML = '<span class="skeleton calendar-placeholder" aria-hidden="true"></span>'.repeat(42);
      return;
    }
    const activeDay = days.contains(root.activeElement) ? root.activeElement.dataset.calendarDay : null;
    days.innerHTML = '<span aria-hidden="true"></span>'.repeat(offset) + reportsByCalendarDay(dashboardMonth, calendar.calendar).map((items, index) => {
      const date = dashboardMonth + '-' + pad(index + 1);
      const employees = new Set(items.map(item => item.employee)).size;
      const counts = number.format(employees) + ' pegawai';
      const kindDots = ['a','b','c'].filter(kind => items.some(item => item.type === kind)).map(kind =>
        '<i data-trip-kind="' + kind + '"></i>'
      ).join('');
      return '<button type="button" class="trip-day calendar-day tip-anchor' + (employees ? ' has-trips' : '') +
        '" data-calendar-day="' + date + '" data-tip="' + counts + '" aria-label="' +
        calendarDateFormat.format(new Date(date + 'T00:00:00Z')) + ', ' + counts + '">' + (index + 1) +
        '<span class="calendar-dots" aria-hidden="true">' + kindDots + '</span></button>';
    }).join('');
    if (activeDay) days.querySelector('[data-calendar-day="' + activeDay + '"]')?.focus({ preventScroll: true });
  }

  function showCalendarDay(date) {
    const month = date.slice(0,7);
    if (activeCalendar?.month !== month) return;
    const items = reportsByCalendarDay(month, activeCalendar.calendar)[Number(date.slice(8,10)) - 1].slice().sort((a,b) =>
      byName(a.employee, b.employee) || byName(a.title, b.title)
    );
    const label = calendarDateFormat.format(new Date(date + 'T00:00:00Z'));
    const employees = new Set(items.map(report => report.employee)).size;
    const content = items.length ?
      '<p class="calendar-detail-count">' + number.format(employees) + ' pegawai · ' +
      number.format(items.length) + ' laporan</p><ul class="calendar-detail-list">' + items.map(report =>
        '<li data-trip-kind="' + encode(report.type) + '"><strong class="calendar-detail-person">' +
        encode(report.employee) + '</strong><p class="calendar-detail-title">' + encode(report.title) +
        '</p><p class="calendar-detail-meta"><strong class="calendar-detail-kind">' + types[report.type].short +
        '</strong> ke ' + encode(report.destination) + ' <span class="calendar-detail-date">· ' +
        dateRangeLabel(report.date, report.endDate) + '</span></p></li>'
      ).join('') + '</ul>' :
      '<p class="calendar-detail-empty">Tidak ada perjalanan dinas pada tanggal ini.</p>';
    showDialog('Kalender Perjadin · ' + label, content, 'calendar-detail');
  }

  function applySidebar(data) {
    if (data.month !== dashboardMonth) return;
    activeCalendar = data;
    renderDashboardCalendar();
  }

  function sidebarError(message) {
    if (!activity) {
      const list = get('activity-list');
      list.setAttribute('aria-busy', 'false');
      list.innerHTML = '<li class="activity-empty">' + encode(message) + '</li>';
    }
    if (activeCalendar?.month !== dashboardMonth) {
      const days = get('dashboard-calendar-days');
      days.setAttribute('aria-busy', 'false');
      days.innerHTML = '<span class="calendar-error">' + encode(message) + '</span>';
    }
  }

  function fetchSidebar() {
    const month = dashboardMonth;
    if (!portalOn()) {
      const active = reports.filter(report => visibleReport(report) && hasEmployee(report.employee) && hasReportDate(report.date));
      activity = active.slice().sort((a,b) => (b.activityAt || 0) - (a.activityAt || 0)).slice(0,6);
      renderActivity();
      const myName = state.pegawai.find(pegawai => currentUser?.nip && String(pegawai.nip) === String(currentUser.nip))?.nama;
      applySidebar({month, hasOwnCalendar:Boolean(myName), calendar:active.filter(report => includesCalendarMonth(report, month))
        .map(report => ({...report, own:report.employee === myName}))});
      return Promise.resolve();
    }
    const owner = currentUser;
    const generation = sidebarGeneration;
    const key = generation + ':' + month;
    if (sidebarRequests.has(key)) return sidebarRequests.get(key);
    const cached = cache.months[month];
    if (cached && activeCalendar !== cached) applySidebar(cached);
    else if (activeCalendar?.month !== month) renderDashboardCalendar();
    const request = portal.callApp(API_URL, 'dashboard.sidebar', {month, version:cached?.version}).then(result => {
      if (owner !== currentUser || generation !== sidebarGeneration) return;
      if (result.unchanged && cached) return;
      if (result.month !== month || !Array.isArray(result.activity) || !Array.isArray(result.calendar)) throw Error('Data jadwal tidak lengkap.');
      const {activity: latest, ...calendar} = result;
      cache.months[month] = calendar;
      if (JSON.stringify(latest) !== JSON.stringify(activity)) {
        cache.activity = activity = latest;
        renderActivity();
      }
      applySidebar(calendar);
      persistCache();
    }).finally(() => sidebarRequests.delete(key));
    sidebarRequests.set(key, request);
    return request;
  }

  function scheduleSidebar() {
    if (sidebarFrame !== null || mainLoading || !currentUser) return;
    const owner = currentUser;
    // Give the dashboard and both skeletons a frame to paint before loading the sidebar.
    sidebarFrame = requestAnimationFrame(() => {
      sidebarFrame = requestAnimationFrame(() => {
        sidebarFrame = null;
        if (mainLoading || owner !== currentUser) return;
        const generation = sidebarGeneration;
        fetchSidebar().catch(error => {
          if (owner === currentUser && generation === sidebarGeneration) {
            sidebarError(error.message || 'Gagal memuat jadwal.');
          }
        });
      });
    });
  }

  get('dashboard-calendar').addEventListener('click', event => {
    const nav = event.target.closest('[data-calendar-nav]');
    if (nav) {
      const [year, month] = dashboardMonth.split('-').map(Number);
      dashboardMonth = new Date(Date.UTC(year, month - 1 + Number(nav.dataset.calendarNav), 1)).toISOString().slice(0,7);
      fetchSidebar().catch(error => sidebarError(error.message || 'Gagal memuat kalender.'));
      return;
    }
    const day = event.target.closest('[data-calendar-day]');
    if (day) showCalendarDay(day.dataset.calendarDay);
  });
  get('refresh-activity').addEventListener('click', async event => {
    if (refreshingActivity) return;
    const button = event.currentTarget;
    refreshingActivity = true;
    button.disabled = true;
    get('activity-list').scrollTop = 0;
    const glyph = button.querySelector('.icon');
    if (!reducedMotion.matches) {
      glyph.getAnimations().forEach(animation => animation.cancel());
      glyph.animate([{ rotate: '0deg' }, { rotate: '360deg' }], { duration: 350, easing: 'ease-out' });
    }
    try {
      await fetchSidebar();
      notify('Aktivitas diperbarui.');
    } catch (error) { toast(error.message,'error'); }
    finally { refreshingActivity = false; button.disabled = false; }
  });

  function showingAllReports() {
    return dashboardAll && isPortalEmployee() && !cache.peerReportsBlocked && Array.isArray(cache.peerReports?.reports);
  }

  function dashboardReports() {
    return showingAllReports() ? reports.concat(cache.peerReports.reports) : reports;
  }

  function refreshScope() {
    updateYears();
    syncCombobox(get('year'));
    refreshDashboard();
    renderDashboardCalendar();
  }

  function setDashboardAll(value) {
    dashboardAll = value && isPortalEmployee();
    get('dashboard-all').setAttribute('aria-checked', String(dashboardAll));
  }

  function loadPeerReports() {
    if (peerReportsRequest) return;
    const owner = currentUser;
    const cached = cache.peerReportsBlocked ? null : cache.peerReports;
    const request = portal.callApp(API_URL, 'dashboard.allReports', {version:cached?.version}).then(result => {
      if (owner !== currentUser || peerReportsRequest !== request) return;
      if (result.unchanged && cached) return;
      if (!Array.isArray(result.reports)) throw Error('Data laporan semua pegawai tidak lengkap.');
      cache.peerReports = result;
      cache.peerReportsBlocked = false;
      persistCache();
    }).catch(error => {
      if (owner !== currentUser || peerReportsRequest !== request) return;
      const denied = ['FORBIDDEN','AUTH_REQUIRED','SESSION_EXPIRED'].includes(error.code);
      if (denied) {
        cache.peerReportsBlocked = true;
        persistCache();
      }
      if (dashboardAll && (!cached || denied)) {
        setDashboardAll(false);
        refreshScope();
        toast('Gagal memuat laporan semua pegawai: ' + error.message, 'error');
      }
    }).finally(() => {
      if (peerReportsRequest !== request) return;
      peerReportsRequest = undefined;
      if (owner === currentUser && dashboardAll) refreshScope();
    });
    peerReportsRequest = request;
  }

  get('dashboard-all').addEventListener('click', () => {
    setDashboardAll(!dashboardAll);
    page = 1;
    if (dashboardAll) loadPeerReports();
    refreshScope();
  });

  function renderReports(filtered = filterReports({rows:dashboardReports()})) {
    if (mainLoading) return;
    const loadingAll = dashboardAll && !showingAllReports() && Boolean(peerReportsRequest);
    reportBody.setAttribute('aria-busy', String(loadingAll));
    const result = filtered.toSorted((a, b) => sortDirection * byName(a[sortKey], b[sortKey]) || byName(b.id || '', a.id || ''));
    head.querySelectorAll('[data-sort]').forEach(button => {
      const th = button.parentElement;
      if (button.dataset.sort === sortKey) th.setAttribute('aria-sort', sortDirection < 0 ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
    });
    const size = Number(get('page-size').value);
    const totalPages = Math.max(1, Math.ceil(result.length / size));
    page = Math.min(page, totalPages);
    const start = (page - 1) * size;
    const items = result.slice(start, start + size);
    const unusedRows = Math.min(result.length, size) - items.length;
    const pageSpace = unusedRows ? '<tr class="report-page-space" aria-hidden="true"><td colspan="6" style="--empty-page-rows:' +
      unusedRows + '"></td></tr>' : '';
    reportBody.innerHTML = items.length ? items.map(report => {
      const employee = encode(reportEmployeeName(report));
      const actions = report.id ? '<div class="row-actions">' +
        (editableAccount() ? rowAction(report, 'edit', 'edit', 'Edit laporan') : '') + rowAction(report, 'open', 'eye', 'Lihat laporan') +
        (editableAccount() ? rowAction(report, 'copy', 'copy', 'Salin laporan') + rowAction(report, 'delete', 'close', 'Hapus laporan') : '') + '</div>' : '—';
      return '<tr><td class="report-employee" title="' + employee + '">' + employee +
        '</td><td class="report-muted">' + encode(report.title) +
        '</td><td class="report-muted" title="' + encode(report.destination) + '">' + encode(report.destination) +
        '</td><td class="report-muted" title="' + dateRangeLabel(report.date, report.endDate) + '">' + dateRangeLabel(report.date, report.endDate) +
        '</td><td><span class="tag tone-' + report.type + '">' + types[report.type].short +
        '</span></td><td>' + actions + '</td></tr>';
    }).join('') + pageSpace : '<tr><td class="empty-row" colspan="6">' + (loadingAll ? 'Memuat laporan semua pegawai…' :
      'Tidak ada laporan yang cocok dengan pencarian atau filter.') + '</td></tr>';
    get('range').textContent = loadingAll ? (items.length ? 'Memuat laporan semua pegawai…' : '') :
      result.length ? (start + 1) + '–' + (start + items.length) + ' dari ' + number.format(result.length) + ' laporan' : '0 laporan';
    get('page').textContent = page + ' / ' + totalPages;
    get('previous').disabled = page <= 1;
    get('next').disabled = page >= totalPages;
  }

  function refreshDashboard() {
    if (mainLoading) return;
    const filtered = filterReports();
    const scope = dashboardReports();
    const scoped = scope === reports ? filtered : filterReports({rows:scope});
    renderOverview(monthPickedOnChart ? filterReports({ignoreMonth:true,rows:scope}) : scoped);
    renderRanking(filtered);
    renderReports(scoped);
    const deleted = reports.filter(report => report.deleted).length;
    get('trash-count').textContent = deleted;
    get('trash-count').hidden = deleted === 0;
  }

  function syncDashboardSpinner() {
    const showSpinner = mainLoading && !get('dashboard').hidden;
    if (dashboardSpinner === showSpinner) return;
    dashboardSpinner = showSpinner;
    if (showSpinner) netBegin('Memuat dasbor…');
    else netEnd();
  }

  function showDashboardLoading(loading) {
    mainLoading = loading;
    const dashboard = get('dashboard');
    dashboard.toggleAttribute('data-main-loading', loading);
    dashboard.setAttribute('aria-busy', String(loading));
    dashboard.inert = loading;
    syncDashboardSpinner();
    if (!loading) return;
    renderedRanking = undefined;
    const placeholder = '<span class="skeleton table-placeholder" aria-hidden="true"></span>';
    rankingBody.innerHTML = ('<tr aria-hidden="true">' + ('<td>' + placeholder + '</td>').repeat(3) +
      '</tr>').repeat(5);
    const pageSize = Number(get('page-size').value);
    reportBody.innerHTML = ('<tr aria-hidden="true">' + ('<td>' + placeholder + '</td>').repeat(columns.length) +
      '</tr>').repeat(pageSize);
    get('rank-page').textContent = '';
    get('page').textContent = '';
    get('range').textContent = 'Memuat laporan…';
    ['rank-previous','rank-next','previous','next'].forEach(id => { get(id).disabled = true; });
  }
  function resetPage() {
    page = 1;
    rankingPage = 1;
    refreshDashboard();
  }
  function resetReportPage() {
    page = 1;
    renderReports();
  }
  controls.forEach(control => control.addEventListener('change', () => {
    if (control.id === 'year') yearSelected = true;
    if (control.id === 'type' && control.value) rankingType = control.value;
    if (control.id === 'month') monthPickedOnChart = false;
    resetPage();
  }));
  get('month-chart').addEventListener('click', event => {
    const column = event.target.closest('[data-month]');
    if (!column) return;
    const month = get('month');
    month.value = month.value === column.dataset.month ? '' : column.dataset.month;
    monthPickedOnChart = month.value !== '';
    syncCombobox(month);
    resetPage();
    get('month-chart').querySelector('[data-month="' + column.dataset.month + '"]').focus({ preventScroll: true });
  });
  get('query').addEventListener('input', resetPage);
  get('page-size').addEventListener('change', resetReportPage);

  function slideRows(body, direction) {
    body.getAnimations().forEach(animation => animation.cancel());
    if (reducedMotion.matches) return;
    body.animate(
      [{ opacity: .72, clipPath: direction > 0 ? 'inset(0 0 0 1%)' : 'inset(0 1% 0 0)' },
        { opacity: 1, clipPath: 'inset(0)' }],
      { duration: 230, easing: 'cubic-bezier(.2,.75,.25,1)' }
    );
  }
  function stepPage(direction) {
    page += direction;
    renderReports();
    slideRows(reportBody, direction);
  }
  function stepRanking(direction) {
    rankingPage += direction;
    renderRanking(filterReports());
    slideRows(rankingBody, direction);
  }
  get('previous').addEventListener('click', () => stepPage(-1));
  get('next').addEventListener('click', () => stepPage(1));
  get('rank-previous').addEventListener('click', () => stepRanking(-1));
  get('rank-next').addEventListener('click', () => stepRanking(1));

  function setSearch(open) {
    const strip = get('filter-strip');
    const toggle = get('search-toggle');
    const query = get('query');
    strip.classList.toggle('search-open', open);
    toggle.setAttribute('aria-expanded', open);
    get('search-fields').inert = !open;
    get('filters').inert = open;
    if (open) {
      closeDropdown();
      query.focus();
    }
    else {
      if (query.value) {
        query.value = '';
        resetPage();
      }
      toggle.focus();
    }
  }
  get('search-toggle').addEventListener('click', () => setSearch(true));
  get('search-close').addEventListener('click', () => setSearch(false));
  get('filter-strip').addEventListener('keydown', event => {
    if (event.key === 'Escape' && get('search-toggle').getAttribute('aria-expanded') === 'true') {
      event.preventDefault();
      setSearch(false);
    }
  });
  get('reset-filters').addEventListener('click', () => {
    closeDropdown();
    setDashboardAll(false);
    get('query').value = '';
    if (get('search-toggle').getAttribute('aria-expanded') === 'true') setSearch(false);
    yearSelected = false;
    controls.forEach(control => { control.value = ''; });
    updateYears();
    controls.forEach(syncCombobox);
    monthPickedOnChart = false;
    rankingType = 'a';
    resetPage();
    renderDashboardCalendar();
    get('reset-filters').focus();
  });

  function bindBackdropDismissal(root, activeBackdrop, dismiss) {
    let gesture;
    function backdropAt(event) {
      const backdrop = activeBackdrop();
      if (!backdrop || event.target !== backdrop.target) return null;
      const box = backdrop.content.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX >= box.right ||
        event.clientY < box.top || event.clientY >= box.bottom;
      return outside ? backdrop.target : null;
    }
    root.addEventListener('pointerdown', event => {
      const target = event.button === 0 && backdropAt(event);
      gesture = target ? { target, pointerId: event.pointerId, released: false } : null;
    });
    root.addEventListener('pointerup', event => {
      if (gesture?.pointerId === event.pointerId) gesture.released = backdropAt(event) === gesture.target;
    });
    root.addEventListener('pointercancel', () => { gesture = null; });
    root.addEventListener('click', event => {
      const target = gesture?.released ? backdropAt(event) : null;
      const shouldDismiss = target && target === gesture.target;
      gesture = null;
      if (shouldDismiss) dismiss(target);
    });
  }

  function showDialog(title, content, variant = '') {
    dialog.classList.toggle('calendar-detail', variant === 'calendar-detail');
    dialog.classList.toggle('copy-report', variant === 'copy-report');
    get('dialog-title').textContent = title;
    dialogContent.innerHTML = content;
    if (!dialog.open) dialog.showModal();
    host.dataset.modalOpen = '';
  }
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    delete host.dataset.modalOpen;
    closeDropdown();
  });
  bindBackdropDismissal(dialog, () => dialog.open && !dialog.dataset.saving ? {target:dialog,content:dialog} : null, () => dialog.close());
  dialog.addEventListener('cancel', event => { if (dialog.dataset.saving) event.preventDefault(); });
  root.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

  function notify(message) { toast(message); }

  function loadedReportHasContent(report) {
    // Apply the same rule to full reports as the Apps Script snapshot.
    const meaningful = value => typeof value === 'string' && /[^\s•*\-‐‑‒–—―−]/.test(value);
    const nonDefault = (value, example) => meaningful(value) && value.trim().toLowerCase() !== example;
    const employee = getPeg(report.pegawai_idx);
    return hasEmployee(employee.nama) || meaningful(employee.nip) ||
      [report.judul_kegiatan, report.tujuan, report.tgl_berangkat, report.tgl_kembali, report.hasil, report.saran].some(meaningful) ||
      nonDefault(report.dari, 'lewoleba') || nonDefault(report.moda, 'darat') ||
      (Array.isArray(report.dokumentasi) && report.dokumentasi.some(Boolean)) ||
      (Array.isArray(report.kegiatan) && report.kegiatan.some(row => row &&
        ([row.mas, row.sol, row.tgl].some(meaningful) || Number(row.volume) > 0)));
  }

  function render(snapshot) {
    const data = snapshot || (portalOn() && !hasPerjadinDetails() && !cache.blocked ? cache.main : null);
    if (mainLoading && portalOn() && !data && !hasPerjadinDetails()) return;
    showDashboardLoading(false);
    const projected = data?.reports || state.reports.filter(report => report?.id && Object.hasOwn(types,report.jenis)).map(report => ({
      id:String(report.id), type:report.jenis, title:String(report.judul_kegiatan || 'Laporan tanpa judul'),
      destination:String(report.tujuan || '—'), employee:String(getPeg(report.pegawai_idx).nama || '—').trim(),
      date:String(report.tgl_berangkat || ''), endDate:String(report.tgl_kembali || report.tgl_berangkat || ''),
      activityAt:Number(report.updated || report.created || 0), deleted:Boolean(report.deleted), hasContent:loadedReportHasContent(report)
    }));
    const rankRows = data?.peerRanking ?? (!cache.blocked ? cache.main?.peerRanking : undefined);
    peerRanking = isPortalEmployee() && Array.isArray(rankRows) ? rankRows : undefined;
    const nextVersion = JSON.stringify([projected, peerRanking?.map(row => row.date)]);
    reports = projected;
    if (nextVersion !== dashboardVersion) {
      dashboardVersion = nextVersion;
      updateYears();
      syncCombobox(get('year'));
    }
    staff = [...new Set((data?.staff || state.pegawai.map(pegawai => pegawai.nama)).filter(hasEmployee).map(name => String(name).trim()))].sort(byName);
    const nextStaff = JSON.stringify(staff);
    if (staffVersion !== nextStaff) {
      const select = get('employee');
      const oldSelection = select.value;
      staffVersion = nextStaff;
      select.options.length = 1;
      addOptions(select,staff.map(name => [name,nameWithoutTitle(name)]));
      if (staff.includes(oldSelection)) select.value = oldSelection;
      syncCombobox(select);
      get('staff-count').textContent = staff.length;
    }
    root.querySelector('[data-panel="create"]').hidden = !editableAccount();
    root.querySelector('[data-panel="staff"]').hidden = currentUser?.role !== 'admin';
    root.querySelector('[data-panel="trash"]').hidden = !editableAccount();
    get('dashboard-all').hidden = !isPortalEmployee();
    const account = root.querySelector('.account-label');
    account.querySelector('strong').textContent = currentUser?.displayName || currentUser?.username || '';
    account.querySelector('small').textContent = ({admin:'Admin',pegawai:'Pegawai',kpa:'KPA'})[currentUser?.portalRole || currentUser?.role] || '';
    updateEditorTab();
    refreshDashboard();
    if (!portalOn()) scheduleSidebar();
  }

  function load() {
    const owner = currentUser;
    if (!owner) return Promise.resolve();
    if (mainRequest?.owner === owner) return mainRequest.promise;
    const promise = loadDashboard(owner).finally(() => {
      if (mainRequest?.promise === promise) mainRequest = undefined;
    });
    mainRequest = {owner,promise};
    return promise;
  }

  async function loadDashboard(owner) {
    readCache();
    const revision = perjadinDataRevision;
    const cached = cache.blocked ? null : cache.main;
    const markStatus = value => {
      if (!document.getElementById('v-editor').classList.contains('on')) setSaveStatus(value);
    };
    if (cached) render(cached);
    else if (hasPerjadinDetails()) render();
    else showDashboardLoading(true);
    markStatus(cached ? 'cached' : 'loading');
    activity = !cache.blocked && Array.isArray(cache.activity) ? cache.activity : null;
    renderActivity();
    const calendar = cache.blocked ? null : cache.months[dashboardMonth];
    if (calendar) applySidebar(calendar);
    else renderDashboardCalendar();
    if (cached) scheduleSidebar();
    let authorized = true;
    try {
      const result = await portal.callApp(API_URL, 'dashboard.snapshot', {version:cached?.version});
      if (owner !== currentUser || revision !== perjadinDataRevision) return;
      if (!result.unchanged || !cached) {
        if (!Array.isArray(result.reports) || !Array.isArray(result.staff)) throw Error('Data dasbor tidak lengkap.');
        clearRankingSearch();
        cache.main = result;
        cache.blocked = false;
        persistCache();
        render(result);
      }
      markStatus('saved');
    } catch (error) {
      if (owner !== currentUser) return;
      if (mainLoading) {
        showDashboardLoading(false);
        refreshDashboard();
      }
      if (['FORBIDDEN','AUTH_REQUIRED','SESSION_EXPIRED'].includes(error.code)) {
        authorized = false;
        if (error.code === 'FORBIDDEN') {
          cache.blocked = true;
          persistCache();
        }
        clear();
        refreshDashboard();
        sidebarError('Jadwal tidak tersedia untuk sesi ini.');
      }
      markStatus(cached && error.code === 'NETWORK' ? 'offline' : 'error');
      if (!cached || error.code !== 'NETWORK') toast('Gagal memuat data: ' + error.message,'error');
    } finally {
      if (!cached && authorized && owner === currentUser) scheduleSidebar();
      if (dashboardAll && authorized && owner === currentUser) loadPeerReports();
    }
  }

  function dataChanged() {
    sidebarGeneration++;
    render();
    scheduleSidebar();
    if (portalOn()) {
      cache.main = {reports: reports.map(({activityAt,...row}) => row), staff, peerRanking};
      persistCache();
    }
  }

  function updateEditorTab() {
    const tab = root.querySelector('[data-panel="editor"]');
    const active = document.getElementById('v-editor').classList.contains('on');
    const available = active || listWorkingPerjadin().length > 0;
    tab.setAttribute('aria-disabled',String(!available));
    tab.title = available ? 'Laporan' : 'Buka laporan lewat dasbor';
  }

  function clear() {
    if (dialog.open) dialog.close();
    cache = {main:null,activity:null,months:{}};
    dashboardVersion = staffVersion = cacheKey = mainRequest = undefined;
    renderedMonthChart = undefined;
    if (sidebarFrame !== null) cancelAnimationFrame(sidebarFrame);
    sidebarFrame = null;
    sidebarGeneration++;
    clearRankingSearch();
    peerReportsRequest = undefined;
    setDashboardAll(false);
    activity = activeCalendar = null;
    dashboardMonth = currentMonth();
    reports = [];
    staff = [];
    peerRanking = undefined;
    yearSelected = false;
    showDashboardLoading(false);
    get('query').value = '';
    get('month').value = get('type').value = '';
    get('employee').options.length = 1;
    updateYears();
    controls.forEach(syncCombobox);
    resetPage();
    renderActivity();
    renderDashboardCalendar();
  }

  function copyReport(row) {
    const source = row.report;
    if (!row.date) { toast('Lengkapi tanggal laporan sebelum menyalin.', 'warn'); return; }
    let start = '', end = '';
    showDialog('Salin laporan', '<p class="copy-summary">' + encode(row.employee) + ' · ' + types[row.type].name + '</p>' +
      '<div id="copy-calendar"></div><p id="copy-error" class="copy-error" role="alert"></p>' +
      '<div class="dialog-actions" id="copy-actions"><button type="button" class="button preview-outline" id="copy-cancel">Batal</button><button type="button" class="button primary" id="copy-save" disabled>' + (row.type === 'c' ? 'Lanjut' : 'Simpan') + '</button></div>' +
      '<div id="copy-confirm" class="copy-confirm" hidden><p id="copy-summary"></p><div class="dialog-actions"><button type="button" class="button preview-outline" id="copy-back">Kembali</button>' +
      '<button type="button" class="button primary" id="copy-confirm-save">' + (row.type === 'c' ? 'Buka editor' : 'Ya, simpan') + '</button></div></div>', 'copy-report');
    const calendar = get('copy-calendar');
    const setConfirmation = show => {
      get('copy-confirm').hidden = !show;
      get('copy-actions').hidden = show;
      calendar.inert = show;
      (show ? get('copy-back') : get('copy-save')).focus();
    };
    tripCalendar(calendar, {anchor:row.date, ranged:row.type === 'c', dim:row.type === 'c', bookings:() => perjadinBookings({...source,id:null}), change(first,last) {
      start = first; end = last;
      get('copy-save').disabled = !end;
      get('copy-error').textContent = '';
    }});
    get('copy-cancel').onclick = () => dialog.close();
    get('copy-back').onclick = () => setConfirmation(false);
    get('copy-save').onclick = () => {
      get('copy-summary').textContent = row.type === 'c' ? 'Lanjut ke editor untuk mengisi Surat Tugas salinan pada ' + dateRangeLabel(start,end) + '?' :
        'Simpan salinan pada ' + dateRangeLabel(start,end) + '?';
      setConfirmation(true);
    };
    get('copy-confirm-save').onclick = async event => {
      if (dialog.dataset.saving) return;
      const delta = Date.parse(start) - Date.parse(row.date);
      const copy = {...structuredClone(source),id:uid(),tgl_berangkat:start,tgl_kembali:end,dokumentasi:[],ttd_enabled:false,deleted:false,deletedAt:null,created:Date.now()};
      copy.kegiatan = (copy.kegiatan || []).map(item => item.tgl && Number.isFinite(Date.parse(item.tgl))
        ? {...item,tgl:new Date(Date.parse(item.tgl) + delta).toISOString().slice(0,10)} : item);
      if (copy.kegiatan.some(item => row.type === 'c' && item.tgl && (item.tgl < start || item.tgl > end))) {
        get('copy-error').textContent = 'Rentang baru terlalu pendek untuk rincian kegiatan.';
        setConfirmation(false);
        return;
      }
      if (row.type === 'c') {
        dialog.close();
        perjadinEditor.openCopy(copy);
        return;
      }
      dialog.dataset.saving = 'true';
      const save = event.currentTarget;
      const close = dialog.querySelector('[method="dialog"] button');
      save.disabled = get('copy-back').disabled = close.disabled = true;
      try {
        const saved = await savePerjadinReport(copy);
        if (!dialog.open) return;
        showDialog('Laporan tersalin', '<p>Salinan laporan tersimpan pada ' + dateRangeLabel(start,end) + '.</p><div class="dialog-actions">' +
          '<button type="button" class="button" id="copy-close">Tutup</button><button type="button" class="button primary" id="copy-print">' + icon('print') + ' Cetak PDF</button></div>', 'copy-report');
        get('copy-close').onclick = () => dialog.close();
        get('copy-print').onclick = () => printPerjadinReport(saved.id);
      } catch (error) {
        if (!dialog.open) return;
        get('copy-error').textContent = error.message;
        setConfirmation(false);
      } finally {
        delete dialog.dataset.saving;
        save.disabled = close.disabled = false;
        const back = get('copy-back');
        if (back) back.disabled = false;
      }
    };
  }

  function showTemporary() {
    const drafts = listWorkingPerjadin();
    if (!drafts.length) { toast('Buka laporan melalui dasbor.', 'warn'); return; }
    showDialog('Isian sementara', '<ul class="trash-list">' + drafts.map(report => '<li><span>' +
      encode(report.judul_kegiatan || 'Laporan baru') + '</span><button type="button" class="button" data-resume="' +
      encode(report.id) + '">Lanjutkan</button></li>').join('') + '</ul>');
  }

  function action(event) {
    const target = event.target.closest('button');
    const panel = target?.dataset.panel;
    const category = target?.dataset.category;
    const id = target?.dataset.report;
    root.querySelectorAll('.menu-wrap[open]').forEach(menu => {
      if (!menu.contains(event.target) || category || panel) menu.open = false;
    });
    if (category) {
      rankingType = category;
      rankingPage = 1;
      const type = get('type');
      if (type.value && type.value !== category) {
        type.value = category;
        syncCombobox(type);
        resetPage();
      } else renderRanking(filterReports());
      get('ranking-menu').querySelector('summary').focus();
    }
    if (panel === 'create' && editableAccount()) newReport();
    else if (panel === 'dashboard') navTo('dash');
    else if (panel === 'editor' && !document.getElementById('v-editor').classList.contains('on')) showTemporary();
    else if (panel === 'trash' && editableAccount()) withDetails(target, () => navTo('trash'));
    else if (panel === 'staff' && currentUser?.role === 'admin') withDetails(target, () => navTo('peg'));
    else if (panel === 'help') openHelp();
    else if (panel === 'ebook') downloadEbook();
    else if (panel === 'portal') leavePerjadinForPortal();
    else if (panel === 'profile') {
      if (portalOn() && window.PortalProfileMedia) window.PortalProfileMedia.open();
      else if (portalOn()) location.assign(PORTAL_BASE + 'portal/');
      else withDetails(target, () => openSelfEdit());
    } else if (panel === 'logout') openModal('Keluar?', 'Sesi PERJADIN akan ditutup.', doLogout, 'Keluar');
    else if (target?.dataset.resume) {
      dialog.close();
      perjadinEditor.resumeDraft(target.dataset.resume);
    } else if (id) {
      const row = reports.find(item => item.id === id && !item.deleted);
      if (!row) return;
      if (target.dataset.action === 'open') withDetails(target, () => openReportView(id));
      else if (editableAccount()) {
        if (target.dataset.action === 'copy') withDetails(target, () => {
          const source = state.reports.find(item => String(item.id) === id && !item.deleted);
          if (source) copyReport({...row, report:source});
          else toast('Laporan tidak ditemukan.', 'error');
        });
        else if (target.dataset.action === 'delete') withDetails(target, () => deleteReport(id));
        else confirmEdit(id);
      }
    }
  }
  async function withDetails(button, run) {
    const owner = currentUser;
    button.disabled = true;
    try {
      await ensurePerjadinDetails();
      if (owner === currentUser) run();
    } catch (error) { if (owner === currentUser) toast(error.message,'error'); }
    finally { button.disabled = false; }
  }
  root.addEventListener('click', action);
  document.addEventListener('click', event => {
    if (!event.composedPath().includes(host)) root.querySelectorAll('.menu-wrap[open]').forEach(menu => { menu.open = false; });
  });
  function show(view) {
    get('dashboard').hidden = view !== 'dash';
    syncDashboardSpinner();
    root.querySelectorAll('.tab[data-panel]').forEach(button => {
      const selected = button.dataset.panel === ({dash:'dashboard',editor:'editor',peg:'staff',trash:'trash'})[view];
      button.classList.toggle('active',selected);
      if (selected) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    });
    updateEditorTab();
  }
  function status(mode) {
    const indicator = get('save-status');
    const label = ({saved:'Tersinkron dengan server', cached:'Data tersimpan. Memeriksa pembaruan.', loading:'Memuat data dari server', saving:'Sedang menyinkronkan',
      draft:'Ada isian yang belum disimpan', offline:'Menampilkan cache. Sinkronisasi dilanjutkan saat terhubung.',
      error:'Sinkronisasi gagal'})[mode] || 'Tersinkron dengan server';
    indicator.classList.toggle('is-syncing', ['loading','cached'].includes(mode));
    indicator.classList.toggle('is-dirty', ['saving','draft','offline','error'].includes(mode));
    indicator.setAttribute('aria-label',label);
    indicator.dataset.tip = label;
  }
  function back() {
    if (!dialog.open) return false;
    if (!dialog.dataset.saving) dialog.close();
    return true;
  }
  return {render,load,clear,show,status,dataChanged,back,icon,createComboboxes,tripCalendar,bindBackdropDismissal,nameWithoutTitle,
    year:() => (yearSelected && get('year').value) || currentYear()};
})();
