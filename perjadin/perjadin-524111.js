const perjadinOrdinary = (() => {
  const dateFormat = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'});
  const shortDate = new Intl.DateTimeFormat('id-ID', {day:'numeric', month:'short', timeZone:'UTC'});
  const monthYear = new Intl.DateTimeFormat('id-ID', {month:'long', year:'numeric', timeZone:'UTC'});
  const dateList = new Intl.ListFormat('id-ID', {type:'conjunction'});
  const oneDay = 86400000;
  const $ = id => document.getElementById(id);
  const show = value => escHtml(String(value ?? ''));
  const iso = value => new Date(value).toISOString().slice(0,10);
  const millis = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + 'T00:00:00Z') : NaN;
  const valid = date => Number.isFinite(millis(date)) && iso(millis(date)) === date;
  const dateLabel = date => valid(date) ? dateFormat.format(new Date(millis(date))) : '—';
  const compact = date => valid(date) ? shortDate.format(new Date(millis(date))) : '—';
  const range = (a,b) => a === b ? dateLabel(a) : dateLabel(a) + ' s.d. ' + dateLabel(b);
  const isC = report => report?.jenis === 'c';
  const assigned = report => report.surat_tugas || {};
  const realized = report => [report.tgl_berangkat,report.tgl_kembali];
  const validRange = (a,b) => valid(a) && valid(b) && a <= b;
  let highlightedDay = '';
  let highlightedReport;
  let openPicker;
  const evidenceCache = new Map();

  function dates(a,b) {
    if (!validRange(a,b)) return [];
    return Array.from({length:(millis(b)-millis(a))/oneDay+1}, (_,i) => iso(millis(a)+i*oneDay));
  }

  function differences(report) {
    const {mulai,selesai} = assigned(report);
    const [start,end] = realized(report);
    if (!validRange(mulai,selesai) || !validRange(start,end)) return [];
    const result = [];
    if (start < mulai) result.push('Berangkat ' + dateLabel(start) + ', sebelum awal penugasan ' + dateLabel(mulai) + '.');
    else if (start > selesai) result.push('Berangkat ' + dateLabel(start) + ', setelah akhir penugasan ' + dateLabel(selesai) + '.');
    if (end > selesai) result.push('Kembali ' + dateLabel(end) + ', setelah akhir penugasan ' + dateLabel(selesai) + '.');
    else if (end < mulai) result.push('Kembali ' + dateLabel(end) + ', sebelum awal penugasan ' + dateLabel(mulai) + '.');
    return result;
  }

  function availableNights(report) {
    const {mulai,selesai} = assigned(report);
    const [start,end] = realized(report);
    if (!validRange(start,end) || !validRange(mulai,selesai)) return [];
    return dates(mulai > start ? mulai : start, selesai < end ? selesai : end).slice(0,-1);
  }

  function selectedNights(report) {
    const lodge = report.tanpa_hotel;
    if (!lodge?.aktif) return [];
    const nights = availableNights(report);
    return lodge.semua ? nights : nights.filter(date => lodge.malam?.includes(date));
  }

  function completeDates(report) {
    return new Set((report.kegiatan || []).filter(row => _kegItems(row?.mas).length && _kegItems(row?.sol).length).map(row => row.tgl));
  }

  function issues(report) {
    if (!isC(report)) return [];
    const assignment = assigned(report);
    const errors = [];
    if (!report.moda) errors.push(['local-transport-trigger','Pilih moda transportasi.']);
    if (!assignment.nomor?.trim()) errors.push(['local-524-nomor','Isi nomor Surat Tugas.']);
    if (!valid(assignment.terbit)) errors.push(['local-524-terbit','Isi tanggal terbit Surat Tugas.']);
    if (!validRange(assignment.mulai,assignment.selesai)) errors.push(['local-524-periode','Pilih rentang tanggal penugasan.']);
    if (differences(report).length && !report.kronologi?.alasan?.trim()) {
      errors.push(['local-524-alasan','Isi alasan tanggal realisasi berada di luar rentang Surat Tugas.']);
    }
    if (report.tanpa_hotel?.aktif && !selectedNights(report).length) {
      errors.push(['local-524-hotel','Pilih minimal satu malam dalam rentang Surat Tugas dan realisasi, atau hapus centang.']);
    }
    const [start,end] = realized(report);
    if (validRange(start,end) && (report.kegiatan || []).some(row => !valid(row.tgl) || row.tgl < start || row.tgl > end)) {
      errors.push(['keg-list','Sesuaikan atau hapus rincian dengan tanggal di luar rentang realisasi.']);
    }
    const completed = completeDates(report);
    const missing = dates(...realized(report)).filter(date => !completed.has(date));
    if (missing.length) {
      const list = missing.slice(0,5).map(compact).join(', ');
      errors.push(['local-524-days','Lengkapi uraian dan tindak lanjut untuk ' + list + (missing.length > 5 ? ' dan ' + (missing.length - 5) + ' tanggal lain' : '') + '.']);
    }
    return errors;
  }

  function syncTrips(report) {
    if (!isC(report)) return false;
    if (!Array.isArray(report.kegiatan)) report.kegiatan = [];
    const [start,end] = realized(report);
    const keepGenerated = validRange(start,end) && start !== end && Boolean(report.dari?.trim() && report.tujuan?.trim());
    let changed = false;
    if (!keepGenerated) {
      const remaining = report.kegiatan.filter(row => !row.perjalanan_otomatis || row.perjalanan_diubah);
      if (remaining.length !== report.kegiatan.length) { report.kegiatan = remaining; return true; }
      return false;
    }
    for (const leg of ['berangkat','pulang']) {
      const row = report.kegiatan.find(item => item.perjalanan_otomatis === leg);
      if (row?.perjalanan_diubah || report.perjalanan_dikecualikan?.includes(leg)) continue;
      const depart = leg === 'berangkat';
      const origin = depart ? report.dari.trim() : report.tujuan.trim();
      const target = depart ? report.tujuan.trim() : report.dari.trim();
      const data = { tgl:depart ? start : end, cakupan:'perjalanan', perjalanan_otomatis:leg, w1:'',w2:'',
        mas:'• Melakukan perjalanan ' + leg + ' dari ' + origin + ' menuju ' + target + '.',
        sol:depart ? '• Melanjutkan ke lokasi penugasan sesuai agenda yang dijadwalkan.' :
          '• Kembali ke tempat asal setelah rangkaian penugasan selesai.' };
      if (!row) { report.kegiatan.push(data); changed = true; }
      else if (row.tgl !== data.tgl || row.mas !== data.mas || row.sol !== data.sol) { Object.assign(row,data); changed = true; }
    }
    if (changed) sortRows(report);
    return changed;
  }

  function sortRows(report) {
    if (!isC(report)) return;
    const order = row => row.perjalanan_otomatis === 'berangkat' ? -1 : row.perjalanan_otomatis === 'pulang' ? 1 : 0;
    report.kegiatan.sort((a,b) => (a.tgl || '').localeCompare(b.tgl || '') || order(a)-order(b));
  }

  const topic = (key,label,lines,action,actions) => ({key,label,lines,action:[action,actions]});
  const volume = [v => 'Kegiatan mencakup ' + v + '.', v => 'Pembahasan selama penugasan mencakup ' + v + '.',
    v => 'Rangkaian pembahasan yang menjadi bagian penugasan ini mencakup ' + v + ' sesuai agenda pelaksanaan.'];
  const scopes = {
    konsultasi: {label:'Konsultasi', volume, activity:[
      topic('pd-klarifikasi','Klarifikasi pedoman', [
        'Mengklarifikasi ketentuan pada pedoman yang berkaitan dengan penugasan.',
        'Membahas butir pedoman yang memerlukan penjelasan bersama unit tujuan agar pelaksanaannya sesuai ketentuan.',
        'Konsultasi dengan unit tujuan dilakukan untuk menelaah butir pedoman yang memerlukan penjelasan dan menyamakan pemahaman mengenai penerapannya. Pokok klarifikasi dicatat sebagai bahan penyempurnaan prosedur dan dokumen kerja di satuan kerja.'
      ],'Catat hasil klarifikasi', [
        'Mencatat butir penjelasan untuk dibahas kembali di satuan kerja.',
        'Merangkum penjelasan dan menindaklanjuti bagian pedoman yang masih memerlukan konfirmasi.',
        'Menyusun ringkasan hasil klarifikasi dan menandai bagian yang perlu disesuaikan pada dokumen kerja. Pertanyaan yang belum terjawab disampaikan kembali kepada unit tujuan untuk memperoleh penjelasan tambahan.'
      ]),
      topic('pd-teknis','Konsultasi teknis', [
        'Membahas opsi penanganan kendala teknis bersama unit terkait.',
        'Menelaah kendala teknis dan mendiskusikan alternatif penanganan yang sesuai dengan kondisi pelaksanaan.',
        'Konsultasi teknis membahas kondisi pelaksanaan, hambatan yang dihadapi, dan pilihan penanganan yang dapat diterapkan. Pembahasan mencakup kebutuhan data pendukung serta konsekuensi dari setiap alternatif terhadap tahapan kerja berikutnya.'
      ],'Susun rencana penanganan', [
        'Merangkum opsi penanganan dan kebutuhan data pendukung.',
        'Menyiapkan langkah penanganan berdasarkan arahan serta melengkapi data pendukungnya.',
        'Menyusun rencana penanganan yang memuat langkah kerja, data pendukung, dan hal yang masih memerlukan konfirmasi. Rencana tersebut dibahas dengan tim pelaksana sebelum diterapkan.'
      ]),
      topic('pd-konfirmasi','Konfirmasi tindak lanjut', [
        'Mengonfirmasi tahapan tindak lanjut dan dokumen yang perlu disiapkan.',
        'Mengonfirmasi kebutuhan dokumen, jalur penyampaian, serta pihak yang menangani tindak lanjut.',
        'Pembahasan lanjutan dilakukan untuk mengonfirmasi tahapan penyelesaian, kelengkapan dokumen, dan pihak yang dapat dihubungi. Informasi tersebut dihimpun agar proses tindak lanjut di satuan kerja dapat disusun dengan urutan yang jelas.'
      ],'Susun daftar tindak lanjut', [
        'Menyusun daftar dokumen dan pihak yang perlu dihubungi.',
        'Menyusun daftar pekerjaan yang perlu ditindaklanjuti beserta kebutuhan dokumen dan kontaknya.',
        'Menyusun daftar tindak lanjut berdasarkan hasil pembahasan, termasuk dokumen yang perlu dilengkapi dan pihak yang bertanggung jawab. Perkembangan pekerjaan dicatat dan dikonfirmasi melalui jalur komunikasi yang telah dibahas.'
      ])
    ], obstacles:[
      topic('pd-dokkurang','Dokumen pendukung belum lengkap', [
        'Sebagian dokumen pendukung belum tersedia saat konsultasi berlangsung.',
        'Pembahasan beberapa pokok konsultasi masih memerlukan dokumen pendukung yang belum tersedia.',
        'Beberapa pokok konsultasi belum dapat ditelaah secara menyeluruh karena dokumen pendukung masih perlu dihimpun. Bagian yang memerlukan bukti tambahan dicatat agar pembahasan berikutnya dapat dilakukan dengan informasi yang memadai.'
      ],'Lengkapi dokumen pendukung', [
        'Melengkapi dokumen dan menyampaikannya kepada unit tujuan.',
        'Menghimpun dokumen yang kurang dan mengirimkannya kepada unit tujuan untuk ditelaah.',
        'Menghimpun dokumen yang belum tersedia, memeriksa kesesuaiannya dengan pokok konsultasi, lalu menyampaikannya kepada unit tujuan. Pembahasan dilanjutkan setelah kelengkapan dokumen dikonfirmasi.'
      ]),
      topic('pd-perbedaan','Penerapan pedoman berbeda', [
        'Terdapat perbedaan pemahaman terhadap penerapan pedoman.',
        'Beberapa ketentuan dipahami berbeda karena kondisi kerja di masing-masing unit.',
        'Pembahasan menemukan perbedaan penafsiran pada beberapa ketentuan saat diterapkan di kondisi kerja yang berbeda. Perbedaan tersebut dicatat bersama contoh kasus untuk memperoleh penjelasan yang lebih tepat.'
      ],'Konfirmasi penafsiran pedoman', [
        'Meminta penjelasan tambahan dengan menyertakan contoh kasus.',
        'Mengirim contoh kasus kepada unit terkait untuk mengonfirmasi penafsiran pedoman.',
        'Menyampaikan contoh kasus, bagian pedoman yang menjadi rujukan, dan pertanyaan yang perlu dijawab kepada unit terkait. Penjelasan yang diperoleh digunakan untuk menyelaraskan pemahaman di satuan kerja.'
      ])
    ]},
    koordinasi: {label:'Rapat Koordinasi', volume, activity:[
      topic('pd-selaraskan','Penyelarasan jadwal', [
        'Membahas jadwal pelaksanaan dan urutan pekerjaan antarunit.',
        'Membandingkan jadwal tiap unit untuk menyusun urutan kegiatan dan kebutuhan koordinasi.',
        'Rapat koordinasi membahas perkembangan kegiatan, kebutuhan dukungan antarunit, dan penyesuaian jadwal pelaksanaan. Tahapan yang saling bergantung ditelaah untuk menentukan urutan pekerjaan dan jadwal koordinasi berikutnya.'
      ],'Rangkum penyesuaian jadwal', [
        'Mencatat penyesuaian jadwal dan menginformasikannya kepada tim.',
        'Merangkum penyesuaian jadwal beserta bagian pekerjaan yang terdampak untuk dikonfirmasi.',
        'Memutakhirkan jadwal kerja sesuai hasil pembahasan dan menandai tahapan yang bergantung pada unit lain. Jadwal disampaikan kepada pihak terkait untuk dikonfirmasi sebelum digunakan sebagai acuan pelaksanaan.'
      ]),
      topic('pd-peran','Pembagian peran', [
        'Mengidentifikasi pembagian peran dan kebutuhan dukungan antarunit.',
        'Mendiskusikan peran setiap unit, kebutuhan dukungan, serta jalur komunikasi pelaksanaan.',
        'Pembagian peran dibahas dengan memperhatikan ruang lingkup pekerjaan, ketersediaan sumber daya, dan kebutuhan dukungan antarunit. Pembahasan juga mengidentifikasi pihak yang perlu dilibatkan ketika terdapat kendala atau perubahan dalam pelaksanaan.'
      ],'Dokumentasikan peran', [
        'Mencatat pembagian peran dan kontak yang dapat dihubungi.',
        'Mendokumentasikan peran tiap unit dan menyampaikan hasil pembahasan kepada pihak terkait.',
        'Menyusun ringkasan pembagian peran, cakupan tanggung jawab, dan jalur komunikasi bagi setiap unit. Ringkasan tersebut dibagikan untuk memastikan masing-masing pihak memahami tindakan yang perlu dilakukan.'
      ]),
      topic('pd-tindak','Pembahasan tindak lanjut', [
        'Menelaah hal yang perlu diputuskan dan ditindaklanjuti setelah rapat.',
        'Membahas pokok yang belum selesai serta tahapan tindak lanjut yang perlu dikoordinasikan.',
        'Pembahasan tindak lanjut mencakup pokok yang masih memerlukan keputusan, dokumen yang perlu diperbarui, dan kebutuhan koordinasi lanjutan. Catatan rapat dirangkum agar pekerjaan setelah rapat dapat dipantau secara terarah.'
      ],'Pantau tindak lanjut rapat', [
        'Mencatat pekerjaan lanjutan dan memantau perkembangannya.',
        'Menyusun daftar tindak lanjut dan mengonfirmasi perkembangannya kepada unit terkait.',
        'Menyusun daftar tindak lanjut berdasarkan catatan rapat, termasuk penanggung jawab dan tahapan penyelesaian. Perkembangan setiap poin dipantau dan dibahas kembali jika masih ada kendala.'
      ])
    ], obstacles:[
      topic('pd-jadwal','Jadwal antarunit belum selaras', [
        'Terdapat perbedaan jadwal antara unit yang terlibat.',
        'Jadwal antarunit masih berbeda sehingga urutan beberapa tahapan perlu diselaraskan.',
        'Usulan jadwal dari unit yang terlibat belum sepenuhnya selaras. Tahapan yang terdampak dicatat dengan mempertimbangkan kesiapan data, ketersediaan personel, dan pekerjaan yang harus selesai lebih dahulu.'
      ],'Konfirmasi jadwal bersama', [
        'Mengonfirmasi alternatif jadwal kepada setiap unit yang terlibat.',
        'Menawarkan alternatif jadwal yang mempertimbangkan tahapan yang saling bergantung.',
        'Menghimpun ketersediaan waktu setiap unit dan menyusun alternatif jadwal berdasarkan keterkaitan tahapan pekerjaan. Jadwal akhir dimintakan konfirmasi kepada pihak yang terdampak.'
      ]),
      topic('pd-keputusan','Keputusan perlu konfirmasi', [
        'Sebagian pokok pembahasan masih menunggu konfirmasi.',
        'Beberapa pokok rapat memerlukan konfirmasi tambahan sebelum dapat ditindaklanjuti.',
        'Sebagian pokok koordinasi belum dapat ditetapkan karena masih memerlukan konfirmasi dari pihak terkait. Catatan rapat membedakan pokok yang dapat dilaksanakan dan pokok yang perlu dibahas kembali.'
      ],'Tindak lanjuti konfirmasi', [
        'Menghubungi pihak terkait untuk melengkapi konfirmasi.',
        'Mengirim ringkasan pokok yang belum selesai dan meminta konfirmasi pihak terkait.',
        'Menyampaikan daftar pokok yang belum dapat ditetapkan beserta alasan dan informasi yang masih dibutuhkan. Hasil konfirmasi ditambahkan pada catatan rapat untuk menjadi rujukan tindak lanjut.'
      ])
    ]},
    sosialisasi: {label:'Sosialisasi', volume, activity:[
      topic('pd-materi','Penyampaian materi', [
        'Menyimak materi sosialisasi dan mencatat pokok yang relevan.',
        'Mengikuti pemaparan materi dan menelaah kaitannya dengan pelaksanaan di satuan kerja.',
        'Sosialisasi membahas materi yang berkaitan dengan penugasan, termasuk tujuan, ketentuan, dan tahapan penerapannya. Pokok materi yang relevan dicatat untuk dibahas bersama tim pelaksana di satuan kerja.'
      ],'Bagikan ringkasan materi', [
        'Menyusun ringkasan materi untuk dibagikan kepada tim.',
        'Merangkum materi yang relevan dan menyiapkan penyampaian kepada tim pelaksana.',
        'Menyiapkan ringkasan yang memuat ketentuan, tahapan, serta contoh penerapan dari materi sosialisasi. Ringkasan dibagikan kepada tim sebagai bahan penyamaan pemahaman sebelum kegiatan dilaksanakan.'
      ]),
      topic('pd-tanyajawab','Tanya jawab', [
        'Mengikuti sesi tanya jawab mengenai penerapan materi sosialisasi.',
        'Mendiskusikan hal yang belum jelas dan mencatat jawaban yang berkaitan dengan situasi di satuan kerja.',
        'Sesi tanya jawab digunakan untuk memperjelas ketentuan serta mendiskusikan kondisi khusus yang mungkin muncul saat pelaksanaan. Pertanyaan dan penjelasan yang relevan dirangkum sebagai rujukan bagi pelaksana kegiatan.'
      ],'Catat jawaban narasumber', [
        'Mencatat jawaban dan menandai pertanyaan yang masih terbuka.',
        'Merangkum jawaban narasumber dan mengelompokkan pertanyaan yang perlu ditindaklanjuti.',
        'Menyusun catatan tanya jawab yang memuat penjelasan narasumber, kondisi penerapan, dan pertanyaan yang belum terjawab. Catatan tersebut disampaikan kepada tim dan digunakan untuk menyiapkan pertanyaan lanjutan bila diperlukan.'
      ]),
      topic('pd-contoh','Pembahasan contoh penerapan', [
        'Menelaah contoh penerapan materi dalam kegiatan satuan kerja.',
        'Mendiskusikan contoh penerapan dan meninjau kesesuaiannya dengan kebutuhan di satuan kerja.',
        'Pembahasan contoh penerapan dilakukan untuk memahami urutan pekerjaan, dokumen yang digunakan, dan cara menangani kondisi khusus. Contoh yang relevan dihimpun sebagai bahan penyesuaian alur kerja di satuan kerja.'
      ],'Siapkan contoh untuk tim', [
        'Memilih contoh yang sesuai untuk dibahas bersama tim.',
        'Menyesuaikan contoh penerapan dengan kondisi satuan kerja dan membahasnya bersama tim.',
        'Menyiapkan contoh penerapan yang relevan dengan kondisi satuan kerja, termasuk urutan langkah dan dokumen yang diperlukan. Contoh dibahas bersama tim untuk mengidentifikasi kebutuhan penyesuaian sebelum digunakan.'
      ])
    ], obstacles:[
      topic('pd-materikurang','Materi pendukung belum tersedia', [
        'Sebagian materi pendukung belum dapat diakses setelah pemaparan.',
        'Materi pendukung untuk menelaah beberapa bagian pemaparan masih perlu dihimpun.',
        'Penelaahan ulang masih terbatas karena sebagian materi pendukung belum tersedia. Bagian yang membutuhkan contoh atau penjelasan tambahan dicatat agar dapat ditelusuri setelah sosialisasi.'
      ],'Minta materi pendukung', [
        'Meminta materi dari narasumber atau penyelenggara.',
        'Menghubungi penyelenggara untuk memperoleh materi pendukung yang belum tersedia.',
        'Menghubungi narasumber atau penyelenggara untuk memperoleh bahan lengkap, terutama pada bagian yang memerlukan contoh tambahan. Materi yang diperoleh dibagikan kepada tim sebagai rujukan pelaksanaan.'
      ]),
      topic('pd-waktu','Waktu diskusi terbatas', [
        'Waktu diskusi yang tersedia belum mencakup seluruh pertanyaan.',
        'Sebagian pertanyaan belum dapat dibahas karena waktu diskusi yang terbatas.',
        'Alokasi waktu diskusi belum cukup untuk menjawab seluruh pertanyaan terkait penerapan materi. Pertanyaan yang belum terjawab dihimpun berdasarkan pokok pembahasan untuk disampaikan melalui saluran tindak lanjut.'
      ],'Sampaikan pertanyaan lanjutan', [
        'Merangkum pertanyaan dan menyampaikannya setelah kegiatan.',
        'Menghimpun pertanyaan yang belum dibahas dan menyampaikannya melalui kontak penyelenggara.',
        'Mengelompokkan sisa pertanyaan berdasarkan topik, kemudian menyampaikannya secara tertulis kepada penyelenggara. Jawaban yang diperoleh ditambahkan pada ringkasan materi untuk dibagikan kepada tim.'
      ])
    ]},
    perjalanan: {label:'Perjalanan', volume, activity:[], obstacles:[]}
  };

  function activeDay(report) { return report?.id === highlightedReport ? highlightedDay : ''; }

  function selectDay(report,date) {
    highlightedReport = report.id;
    highlightedDay = date;
    renderDays(report);
  }

  function renderDays(report) {
    const panel = $('local-524-days');
    if (!panel) return;
    const days = isC(report) ? dates(...realized(report)) : [];
    panel.hidden = !days.length;
    const day = days.includes(activeDay(report)) ? activeDay(report) : '';
    if (!day && report?.id === highlightedReport) highlightedDay = '';
    if (!days.length) return;
    const complete = completeDates(report);
    const list = panel.querySelector('.preview-days-list');
    const version = JSON.stringify(days.map(date => [date,complete.has(date),date === day]));
    if (list.dataset.version === version) return;
    list.dataset.version = version;
    const focused = list.contains(document.activeElement) ? document.activeElement.dataset.addDate : '';
    list.innerHTML = days.map(date => '<button type="button" class="btn preview-outline' +
      (complete.has(date) ? ' is-complete' : '') + '" data-add-date="' + date + '" aria-label="' + dateLabel(date) +
      (complete.has(date) ? ', sudah terisi' : ', tambah rincian') + '" aria-pressed="' + (date === day) + '">' +
      (complete.has(date) ? '✓ ' : '+ ') + compact(date) + '</button>').join('');
    if (focused) list.querySelector('[data-add-date="' + focused + '"]')?.focus({preventScroll:true});
  }

  function refresh(report) {
    const section = $('local-524-tugas');
    if (!section) return;
    const applicable = isC(report);
    section.hidden = !applicable;
    $('local-realization-label').hidden = !applicable;
    const mismatch = applicable ? differences(report) : [];
    if (!mismatch.length || section.dataset.reportId !== report?.id) {
      section.querySelectorAll('.preview-chronology-fields details').forEach(details => { details.open = false; });
      $('local-524-evidence-status').textContent = '';
    }
    section.dataset.reportId = report?.id || '';
    if (!applicable) { renderDays(report); return; }
    const assignment = assigned(report);
    const number = $('local-524-nomor');
    if (number.value !== (assignment.nomor || '')) number.value = assignment.nomor || '';
    showPickerValue('local-524-terbit', 'Tanggal Surat Tugas', valid(assignment.terbit) ? dateLabel(assignment.terbit) : '');
    showPickerValue('local-524-periode', 'Rentang penugasan', validRange(assignment.mulai,assignment.selesai) ? range(assignment.mulai,assignment.selesai) : '');
    $('local-524-kronologi').hidden = !mismatch.length;
    $('local-524-difference').textContent = mismatch.join(' ');
    $('local-524-alasan').value = report.kronologi?.alasan || '';
    $('local-524-rute').value = report.kronologi?.rute || '';
    renderEvidence(report);
    const available = availableNights(report);
    const selected = selectedNights(report);
    const on = Boolean(report.tanpa_hotel?.aktif);
    $('local-524-hotel').checked = on;
    $('local-524-hotel').disabled = !on && !available.length;
    $('local-524-nights').hidden = !on;
    $('local-524-nights').innerHTML = available.map(night => '<button type="button" class="preview-night" data-night="' + night +
      '" aria-pressed="' + selected.includes(night) + '" aria-label="Malam ' + dateLabel(night) + '">' +
      '<span class="preview-night-mark" aria-hidden="true">✓</span>' + compact(night) + '</button>').join('');
    renderDays(report);
  }

  function applyAssignment(report,change) {
    const previous = assigned(report);
    report.surat_tugas = {...previous,...change};
    const {mulai,selesai} = assigned(report);
    const [start,end] = realized(report);
    const untouched = !start && !end || report.realisasi_dari_surat === true && start === previous.mulai && end === previous.selesai;
    if (untouched && (start !== mulai || end !== selesai) && validRange(mulai,selesai)) {
      const conflict = perjadinBookings(report).some(trip => trip.start <= selesai && trip.end >= mulai);
      if (!conflict) {
        $('f-tgl-brg').value = mulai;
        $('f-tgl-kmb').value = selesai;
        report.realisasi_dari_surat = true;
        hitungLama();
        onForm();
        return;
      }
    }
    persist(); refresh(report); renderStepNav();
  }

  function pickerMarkup(id,label) {
    return '<button type="button" class="btn preview-date-trigger" id="' + id + '" aria-expanded="false" aria-controls="' + id +
      '-popup" aria-label="' + label + ', wajib diisi" data-empty><span>' + label + ' *</span><svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">' +
      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></svg></button>' +
      '<div id="' + id + '-popup" class="local-calendar-popup" hidden></div>';
  }

  function showPickerValue(id,label,value) {
    const trigger = $(id);
    trigger.firstElementChild.textContent = value || label + ' *';
    trigger.toggleAttribute('data-empty',!value);
    trigger.setAttribute('aria-label',label + (value ? ', ' + value : ', wajib diisi'));
  }

  function closePicker(restoreFocus = false) {
    if (!openPicker) return;
    const {trigger,popup,observer,home,next} = openPicker;
    openPicker = undefined;
    observer?.disconnect();
    if (popup.hasAttribute('popover')) {
      popup.hidePopover();
      popup.removeAttribute('popover');
    }
    popup.hidden = true;
    if (home) home.insertBefore(popup,next);
    trigger.setAttribute('aria-expanded','false');
    if (restoreFocus) trigger.focus({preventScroll:true});
  }

  function placePicker() {
    if (!openPicker) return;
    const {trigger,popup} = openPicker;
    const anchor = trigger.getBoundingClientRect();
    const {clientWidth,clientHeight} = document.documentElement;
    const viewport = window.visualViewport;
    const viewTop = viewport?.offsetTop || 0;
    const viewLeft = viewport?.offsetLeft || 0;
    const viewBottom = Math.min(clientHeight,viewTop + (viewport?.height || clientHeight));
    const viewRight = Math.min(clientWidth,viewLeft + (viewport?.width || clientWidth));
    const margin = 8;
    const editor = trigger.closest('#v-editor');
    const bottom = editor ? Math.min(viewBottom, $('bottom-action-bar').getBoundingClientRect().top) - margin : viewBottom - margin;
    const nav = editor && $('step-nav').getBoundingClientRect();
    const top = Math.max(viewTop + margin, nav && nav.top >= viewTop && nav.bottom < anchor.bottom ? nav.bottom + margin : 0);
    const usable = Math.max(1,bottom-top);
    popup.style.maxHeight = usable + 'px';
    popup.style.maxWidth = Math.max(1,viewRight-viewLeft-2*margin) + 'px';
    const height = popup.offsetHeight;
    const below = anchor.bottom + 5;
    const above = anchor.top - height - 5;
    const y = Math.max(top,Math.min(below + height <= bottom ? below : above,bottom-height));
    const x = Math.max(viewLeft + margin,Math.min(anchor.left,viewRight - popup.offsetWidth - margin));
    popup.style.top = y + 'px';
    popup.style.left = x + 'px';
  }

  function openCalendar(trigger,popup,options) {
    closePicker();
    const current = {trigger,popup};
    openPicker = current;
    trigger.setAttribute('aria-expanded','true');
    popup.classList.add('preview-floating');
    popup.hidden = false;
    if (typeof popup.showPopover === 'function') {
      popup.setAttribute('popover','manual');
      popup.showPopover();
    } else {
      current.home = popup.parentNode;
      current.next = popup.nextSibling;
      document.body.append(popup);
    }
    perjadinDashboard.tripCalendar(popup,{...options,change(start,end) {
      if (end) closePicker(true);
      options.change(start,end);
    }});
    placePicker();
    if (typeof ResizeObserver === 'function') {
      current.observer = new ResizeObserver(() => { if (openPicker === current) placePicker(); });
      current.observer.observe(popup);
    }
  }

  function bindPicker(id,getOptions) {
    const trigger = $(id);
    const popup = $(id + '-popup');
    trigger.onclick = () => {
      if (openPicker?.trigger === trigger) { closePicker(true); return; }
      openCalendar(trigger,popup,{...getOptions(currentReport()),confirm:true});
    };
  }

  function evidence(report) {
    const images = report.kronologi?.bukti;
    return Array.isArray(images) ? images.filter(image => image?.fileId || image?.dataUrl) : [];
  }

  function evidenceSource(image) {
    if (image.dataUrl) return Promise.resolve(image.dataUrl);
    const id = image.fileId;
    if (!evidenceCache.has(id)) {
      if (evidenceCache.size >= 16) evidenceCache.delete(evidenceCache.keys().next().value);
      const pending = _fetchDriveBase64(id).then(source => {
        if (!source && evidenceCache.get(id) === pending) evidenceCache.delete(id);
        return source;
      });
      evidenceCache.set(id,pending);
    }
    return evidenceCache.get(id);
  }

  function renderEvidence(report) {
    const list = $('local-524-evidence-list');
    const images = evidence(report);
    const version = JSON.stringify(images.map(image => [image.id,image.fileId,image.name]));
    if (list.dataset.version === version) return;
    list.dataset.version = version;
    list.innerHTML = images.map((image,index) => '<li class="preview-evidence-item">' +
      '<img alt="" hidden><span title="' + escAttr(image.name) + '">' + show(image.name) + '</span>' +
      '<button type="button" data-remove-evidence="' + index + '" title="Hapus bukti" aria-label="Hapus bukti ' + (index + 1) + '">×</button></li>').join('');
    if (list.closest('details').open) loadEvidenceThumbnails(report);
  }

  function loadEvidenceThumbnails(report) {
    const list = $('local-524-evidence-list');
    _mapLimit(evidence(report),3, async (image,index) => {
      const thumbnail = list.children[index]?.querySelector('img');
      if (!thumbnail || thumbnail.src) return;
      const source = await evidenceSource(image);
      if (source && thumbnail.isConnected && currentReport()?.id === report.id) {
        thumbnail.src = source;
        thumbnail.hidden = false;
      }
    }).catch(console.error);
  }

  async function compressEvidence(file) {
    const image = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d',{alpha:false});
      let dataUrl;
      for (const [limit, quality] of [[1600,.82],[1200,.72],[960,.66]]) {
        const scale = Math.min(1,limit / Math.max(image.width,image.height));
        canvas.width = Math.max(1,Math.round(image.width * scale));
        canvas.height = Math.max(1,Math.round(image.height * scale));
        ctx.fillStyle = '#fff';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(image,0,0,canvas.width,canvas.height);
        dataUrl = canvas.toDataURL('image/jpeg',quality);
        if (scale === 1 && /^(image\/jpeg|image\/png)$/i.test(file.type) && file.size * 4 / 3 < dataUrl.length - 30) {
          return await new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
          });
        }
        if (dataUrl.length <= 350000) break;
      }
      return dataUrl;
    } finally { image.close(); }
  }

  function installEvidence() {
    const input = $('local-524-evidence');
    const choose = $('local-524-evidence-choose');
    const status = $('local-524-evidence-status');
    choose.addEventListener('click',() => input.click());
    input.addEventListener('change', async () => {
      const files = [...input.files];
      input.value = '';
      if (!files.length) return;
      await perjadinEditor.prepareImages(async report => {
        if (!isC(report) || !differences(report).length) return;
        choose.disabled = true;
        status.textContent = 'Memperkecil foto…';
        const added = [];
        let failed = 0;
        try {
          for (const file of files) {
            try {
              added.push({id:uid(),name:file.name,dataUrl:await compressEvidence(file)});
            } catch (_) { failed++; }
          }
          if (report !== currentReport()) return;
          if (added.length) {
            (report.kronologi ||= {}).bukti = evidence(report).concat(added);
            renderEvidence(report);
            persist();
          }
          status.textContent = failed ? failed + ' gambar tidak dapat dibaca.' : '';
        } finally { choose.disabled = false; }
      });
    });
    input.closest('details').addEventListener('toggle', event => {
      const report = currentReport();
      if (event.target.open && isC(report)) loadEvidenceThumbnails(report);
    });
    $('local-524-evidence-list').addEventListener('click', event => {
      const button = event.target.closest('[data-remove-evidence]');
      const report = currentReport();
      if (!button || !isC(report)) return;
      const images = evidence(report);
      const index = Number(button.dataset.removeEvidence);
      images.splice(index,1);
      report.kronologi.bukti = images;
      renderEvidence(report);
      ($('local-524-evidence-list').querySelector('[data-remove-evidence="' + index + '"]') || choose).focus({preventScroll:true});
      persist();
    });
  }

  function install() {
    const label = document.createElement('span');
    label.id = 'local-realization-label';
    label.className = 'preview-tugas-context';
    label.textContent = 'Realisasi pelaksanaan';
    label.hidden = true;
    $('local-trip-trigger').firstElementChild.prepend(label);
    const section = document.createElement('section');
    section.id = 'local-524-tugas';
    section.className = 'preview-tugas local-travel-wide';
    section.hidden = true;
    section.innerHTML = '<div class="preview-tugas-bar"><h3>Surat Tugas</h3><span class="preview-tugas-context">MAK 524111</span></div>' +
      '<div class="preview-tugas-grid"><div class="field"><input id="local-524-nomor" type="text" autocomplete="off" aria-label="Nomor Surat Tugas" placeholder="Nomor Surat Tugas *" required></div>' +
      '<div class="field preview-date-field">' + pickerMarkup('local-524-terbit','Tanggal Surat Tugas') + '</div>' +
      '<div class="field preview-date-field">' + pickerMarkup('local-524-periode','Rentang penugasan') + '</div></div>' +
      '<div id="local-524-kronologi" class="preview-surat-block" hidden><div class="preview-chronology-heading"><h4>Kronologi perjalanan</h4>' +
      '<p class="preview-difference" id="local-524-difference"></p></div>' +
      '<div class="field"><label for="local-524-alasan">Alasan perbedaan tanggal *</label><textarea id="local-524-alasan" rows="2"></textarea></div>' +
      '<div class="preview-chronology-fields"><details><summary>Foto/SS bukti dukung (opsional)</summary><div class="field">' +
      '<div class="preview-evidence-picker"><button type="button" id="local-524-evidence-choose" class="btn preview-outline">Pilih foto/SS</button>' +
      '<input type="file" id="local-524-evidence" accept="image/*" multiple hidden><p id="local-524-evidence-status" role="status"></p></div>' +
      '<ul id="local-524-evidence-list" class="preview-evidence-list" aria-label="Bukti dukung terpilih"></ul></div></details>' +
      '<details><summary>Rute, moda, atau jam perjalanan (opsional)</summary><div class="field">' +
      '<textarea id="local-524-rute" rows="2" aria-label="Rute, moda, atau jam perjalanan"></textarea></div></details></div></div>' +
      '<div class="preview-surat-block"><div class="field"><label class="preview-toggle-label" for="local-524-hotel"><input id="local-524-hotel" type="checkbox"> Tidak menginap di hotel/penginapan</label></div>' +
      '<div id="local-524-nights" class="preview-nights" role="group" aria-label="Malam tanpa hotel" hidden></div></div>';
    $('sec-2').querySelector('.local-identity').before(section);
    installEvidence();
    const days = document.createElement('div');
    days.id = 'local-524-days';
    days.className = 'preview-days';
    days.hidden = true;
    days.innerHTML = '<div class="preview-days-list" role="group" aria-label="Tanggal realisasi pelaksanaan"></div>';
    $('sec-5').querySelector('.keg-add-btn').before(days);
    days.addEventListener('click', event => {
      const button = event.target.closest('[data-add-date]');
      const report = currentReport();
      if (!button || !isC(report)) return;
      const date = button.dataset.addDate;
      selectDay(report,date);
      if (!completeDates(report).has(date)) openKegModal(-1,date);
    });
    $('local-524-nomor').addEventListener('input', event => {
      const report = currentReport();
      if (isC(report)) applyAssignment(report,{nomor:event.target.value});
    });
    bindPicker('local-524-terbit',report => {
      const {terbit,mulai} = assigned(report);
      return {start:terbit,end:terbit,anchor:mulai || report.tgl_berangkat,change:date => applyAssignment(report,{terbit:date})};
    });
    bindPicker('local-524-periode',report => {
      const {mulai,selesai,terbit} = assigned(report);
      return {start:mulai,end:selesai,anchor:terbit || report.tgl_berangkat,ranged:true,
        change:(start,end) => applyAssignment(report,{mulai:start,selesai:end})};
    });
    document.addEventListener('click',event => {
      if (openPicker && !event.composedPath().includes(openPicker.trigger) && !event.composedPath().includes(openPicker.popup)) closePicker();
    },true);
    document.addEventListener('keydown',event => {
      if (event.key !== 'Escape' || !openPicker) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closePicker(true);
    },true);
    window.addEventListener('resize',placePicker,{passive:true});
    window.visualViewport?.addEventListener('resize',placePicker,{passive:true});
    window.visualViewport?.addEventListener('scroll',placePicker,{passive:true});
    window.addEventListener('scroll',event => {
      if (openPicker && event.target !== openPicker.popup) placePicker();
    },{capture:true,passive:true});
    for (const key of ['alasan','rute']) $('local-524-' + key).addEventListener('input', event => {
      const report = currentReport();
      if (!isC(report)) return;
      (report.kronologi ||= {})[key] = event.target.value;
      persist(); renderStepNav();
    });
    $('local-524-hotel').addEventListener('change', event => {
      const report = currentReport();
      if (!isC(report)) return;
      report.tanpa_hotel = {aktif:event.target.checked,semua:true,malam:[]};
      persist(); refresh(report); renderStepNav();
    });
    $('local-524-nights').addEventListener('click', event => {
      const report = currentReport();
      const button = event.target.closest('[data-night]');
      if (!isC(report) || !button) return;
      button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed') !== 'true'));
      const malam = [...event.currentTarget.querySelectorAll('[data-night][aria-pressed="true"]')].map(day => day.dataset.night);
      report.tanpa_hotel = {aktif:true,semua:malam.length === availableNights(report).length,malam};
      persist();
      renderStepNav();
    });
  }

  function installActivityPicker() {
    const input = $('keg-tgl');
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-date-field';
    wrapper.id = 'local-524-keg-date-field';
    wrapper.hidden = true;
    wrapper.innerHTML = pickerMarkup('local-524-keg-date','Tanggal kegiatan');
    input.after(wrapper);
    bindPicker('local-524-keg-date',report => ({start:input.value,end:input.value,anchor:report.tgl_berangkat,
      min:report.tgl_berangkat,max:report.tgl_kembali,change:date => {
        input.value = date;
        refreshActivityPicker(report);
        selectDay(report,date);
      }}));
  }

  function refreshActivityPicker(report) {
    const ordinary = isC(report);
    $('local-524-keg-date-field').hidden = !ordinary;
    $('keg-tgl').hidden = ordinary;
    const date = $('keg-tgl').value;
    if (ordinary) showPickerValue('local-524-keg-date','Tanggal kegiatan',valid(date) ? dateLabel(date) : '');
  }

  function layout(title, sections, documentStyle = '', letter = false) {
    // Header dan footer tabel mengulang margin 524113 di setiap halaman,
    // termasuk ketika margin dialog cetak disetel ke None.
    const sheets = sections.map(section => '<section class="print-sheet"><table class="print-margin">' +
      '<thead aria-hidden="true"><tr><td></td></tr></thead><tfoot aria-hidden="true"><tr><td></td></tr></tfoot>' +
      '<tbody><tr><td>' + section + '</td></tr></tbody></table></section>').join('');
    return '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + show(title) + '</title><style>' + `
      @page { size:A4; margin:0; }
      * { box-sizing:border-box; }
      body { margin:0; color:#111; font:10.5pt/1.4 Arial,Helvetica,sans-serif; background:#e8edf3; overflow-wrap:anywhere; }
      .print-sheet { width:min(210mm,100%); min-height:297mm; margin:14px auto; padding:0 ${letter ? 25.4 : 14}mm; background:#fff; box-shadow:0 1px 5px #0002; }
      .print-margin { width:100%; table-layout:fixed; border-spacing:0; }
      .print-margin > :is(thead,tbody,tfoot) > tr > td { padding:0; vertical-align:top; }
      .print-margin > thead > tr > td { height:25.4mm; }
      .print-margin > tfoot > tr > td { height:${letter ? 25.4 : 16}mm; }
      h1 { font-size:14pt; text-align:center; margin:0 0 16pt; break-after:avoid-page; }
      p { margin:0 0 10pt; }
      .identity { margin:0 0 15pt; border-spacing:0; }
      .identity th { text-align:left; font-weight:normal; white-space:nowrap; vertical-align:top; width:26mm; }
      .identity td,.identity th { padding:1pt 3pt 1pt 0; }
      .identity tr,.sign,.ttd-wrap { break-inside:avoid; }
      .routes { margin:0 0 10pt 5mm; }
      .sign { width:46%; margin:24pt 0 0 auto; text-align:center; }
      .sign p { margin:0; }
      .signature-space { height:48pt; }
      @media screen and (max-width:600px) {
        body { padding:0 6px; }
        .print-sheet { padding:0 5mm; min-height:0; }
        .print-margin > :is(thead,tfoot) > tr > td { height:8mm; }
      }
      @media print {
        body { background:#fff; print-color-adjust:exact; }
        .print-sheet { width:auto; min-height:0; margin:0; box-shadow:none; }
        .print-sheet + .print-sheet { break-before:page; }
        .print-margin > thead,.print-margin > tfoot { break-inside:avoid; }
      }
    ` + documentStyle + '</style><main>' + sheets + '</main></html>';
  }

  function identity(pegawai, nip) {
    return '<table class="identity"><tr><th>Nama</th><td>:</td><td>' + show(pegawai.nama) + '</td></tr>' +
      (nip ? '<tr><th>NIP</th><td>:</td><td>' + show(pegawai.nip) + '</td></tr>' : '') +
      '<tr><th>Jabatan</th><td>:</td><td>' + show(pegawai.jabatan || '—') + '</td></tr></table>';
  }

  function sign(pegawai,nip,label) {
    return '<div class="sign"><p>' + label + '</p><div class="signature-space"></div><p>' + show(pegawai.nama) + '</p>' +
      (nip ? '<p>NIP ' + show(pegawai.nip) + '</p>' : '') + '</div>';
  }

  function letterBase(pegawai,nip) {
    return '<h1>SURAT PERNYATAAN</h1><p>Saya yang bertanda tangan di bawah ini:</p>' + identity(pegawai,nip);
  }

  function evidencePages(images) {
    const pages = [];
    for (let start = 0; start < images.length; start += 4) {
      pages.push('<div class="evidence-page"><h1>LAMPIRAN BUKTI DUKUNG</h1><div class="evidence-grid">' +
        images.slice(start,start + 4).map((image,index) => '<figure><img src="' + escAttr(image.dataUrl) + '" alt="Bukti ' + (start + index + 1) + '">' +
          '<figcaption>Bukti ' + (start + index + 1) + '</figcaption></figure>').join('') + '</div></div>');
    }
    return pages;
  }

  function chronologyBody(report) {
    const assignment = assigned(report);
    const route = (report.kronologi?.rute || '').trim().split('\n').filter(line => line.trim());
    return '<p>Menyatakan bahwa berdasarkan Surat Tugas Nomor <strong>' + show(assignment.nomor) + '</strong> tanggal ' +
      dateLabel(assignment.terbit) + ', saya ditugaskan untuk melaksanakan kegiatan <strong>' + show(report.judul_kegiatan) + '</strong> di ' +
      show(report.tujuan) + ' pada ' + range(assignment.mulai,assignment.selesai) + '.</p>' +
      '<p>Realisasi perjalanan dilaksanakan pada <strong>' + range(...realized(report)) + '</strong>. ' + differences(report).join(' ') + '</p>' +
      (route.length ? '<ul class="routes">' + route.map(line => '<li>' + show(line) + '</li>').join('') + '</ul>' : '') +
      '<p><strong>Alasan perubahan jadwal</strong><br>' + show(report.kronologi.alasan.trim()).replace(/\r?\n/g,'<br>') + '</p>' +
      '<p>Demikian surat pernyataan ini saya buat dengan sebenar-benarnya.</p>';
  }

  function chronology(report,pegawai,images) {
    const letter = letterBase(pegawai,false) + chronologyBody(report) + sign(pegawai,false,'Yang menyatakan,');
    return layout('Surat Pernyataan Kronologi Perjalanan Dinas', [letter,...evidencePages(images)], `
      .evidence-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8mm; }
      .evidence-grid figure { margin:0; text-align:center; break-inside:avoid; }
      .evidence-grid img { display:block; width:100%; height:88mm; object-fit:contain; }
      .evidence-grid figcaption { font-size:10pt; margin-top:3pt; }
    `,true);
  }

  function lodgingBody(report) {
    const assignment = assigned(report);
    const nights = selectedNights(report);
    const period = range(assignment.mulai,assignment.selesai);
    const sameMonth = nights.every(night => night.slice(0,7) === nights[0].slice(0,7));
    const intervals = sameMonth ? dateList.format(nights.map(night => String(Number(night.slice(8))))) + ' ' +
      monthYear.format(new Date(millis(nights[0]))) : dateList.format(nights.map(dateLabel));
    return '<p>Dengan ini menyatakan bahwa berdasarkan Surat Tugas Nomor <strong>' + show(assignment.nomor) + '</strong> tanggal ' +
      dateLabel(assignment.terbit) + ', saya melaksanakan penugasan di ' + show(report.tujuan) + ' pada periode ' + period + '.</p>' +
      '<p>Dalam periode penugasan tersebut, saya tidak menginap di hotel atau penginapan selama <strong>' + nights.length +
      ' malam</strong>, yaitu pada malam ' + intervals + '.</p>' +
      '<p>Demikian surat pernyataan ini saya buat untuk dipergunakan sebagaimana mestinya.</p>';
  }

  function lodging(report,pegawai) {
    return layout('Surat Pernyataan Tidak Menginap', [letterBase(pegawai,true) + lodgingBody(report) +
      sign(pegawai,true,'Yang membuat pernyataan,')],'',true);
  }

  async function reportPage(report) {
    const preview = document.createElement('div');
    buildPv(report,preview);
    const signature = report.ttd_enabled ? await perjadinSignature(report,getPeg(report.pegawai_idx)) : null;
    const signatureBlock = preview.querySelector('.ttd-img,.ttd-space');
    if (signatureBlock && signature) {
      const source = await _imgToDataUrl(signature,false);
      if (source) {
        const image = document.createElement('img');
        image.src = source;
        image.alt = 'Tanda tangan';
        signatureBlock.className = 'ttd-img';
        signatureBlock.replaceChildren(image);
      }
    }
    const photos = [...preview.querySelectorAll('.pv-dok-item img')];
    await _mapLimit(photos,3,async image => {
      const source = await _imgToDataUrl(image.src,true);
      if (source) image.src = source;
    });
    return layout(_pdfFilename(report).replace(/\.pdf$/, ''), [...preview.children].map(node => node.outerHTML), `
        .kop { display:flex; gap:10px; align-items:center; padding-bottom:10px; border-bottom:3px double #003366; }
        .kop-logo { width:75px; height:75px; flex:none; object-fit:contain; }
        .h-bps,.h-kab { font-size:15pt; line-height:1.1; color:#003366; font-weight:bold; font-style:italic; letter-spacing:.6pt; }
        .h-kab { font-size:14pt; }
        .h-addr { font-size:9pt; margin-top:4px; }
        .doc-title,.lampiran-head { text-align:center; break-after:avoid-page; }
        .doc-title { margin:12pt 0 10pt; }
        .doc-title h3,.lampiran-head h3 { margin:0 0 3pt; font-size:12pt; }
        .doc-title h3 { text-decoration:underline; text-underline-offset:3px; }
        .doc-title p,.lampiran-head p { margin:0 0 2pt; }
        .pv-section-title { margin:9pt 0 4pt; font-weight:bold; break-after:avoid-page; }
        .tbl-id,.tbl-keg { border-collapse:collapse; table-layout:fixed; width:100%; }
        .tbl-id td { width:50%; padding:1pt 6pt 1pt 0; vertical-align:top; line-height:1.22; }
        .id-line { display:grid; grid-template-columns:42% 7pt minmax(0,1fr); gap:2pt; }
        .tbl-keg th,.tbl-keg td { padding:3pt 4pt; border:1px solid #666; text-align:left; vertical-align:top; line-height:1.28; }
        .tbl-keg thead { display:table-header-group; break-inside:avoid; }
        .tbl-id tr,.tbl-keg tr,.pv-dok-item { break-inside:avoid; }
        .tbl-keg th:first-child { width:30px !important; }
        .tbl-keg :is(th,td):first-child:not([colspan]) { text-align:center; padding-inline:2px; white-space:nowrap; }
        .pv-keg-label-break { display:none; }
        .pv-page-break { display:none; }
        .pv-para { text-align:justify; margin-bottom:6pt; }
        .pv-card > .pv-para:last-of-type { margin-top:8px !important; break-after:avoid-page; }
        .ttd-wrap { margin:10pt 0 0 auto; width:46%; text-align:center; }
        .ttd-name { font-weight:bold; text-decoration:underline; }
        .ttd-space { height:36pt; }
        .ttd-img img { height:38pt; max-width:100%; object-fit:contain; }
        .lampiran-head { border-bottom:3px double #003366; margin-bottom:10pt; padding-bottom:8pt; }
        .pv-dok { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8mm; }
        .pv-dok-item { border:1px solid #ddd; padding:6pt; font-size:9pt; }
        .pv-dok-item img { display:block; width:100%; height:80mm; object-fit:contain; margin:4pt 0; }
        .pv-dok-cap { text-align:center; }
        @media screen and (max-width:520px) {
          .kop-logo { width:45px; height:45px; }
          .h-bps,.h-kab { font-size:11pt; }
          .h-addr { font-size:7.5pt; }
          .tbl-id td { font-size:8pt; }
          .id-line { grid-template-columns:43% 5pt minmax(0,1fr); gap:1pt; }
          .tbl-keg th,.tbl-keg td { font-size:8pt; }
          .tbl-keg th:nth-child(2):not(:last-child) { width:49px !important; }
        }
    `);
  }

  function documentsFor(report) {
    const documents = [{key:'report',name:'Laporan Perjalanan Dinas', build:reportPage}];
    if (isC(report) && differences(report).length && report.kronologi?.alasan?.trim()) {
      documents.push({key:'chronology',name:'Surat Kronologi',build:chronology});
    }
    if (isC(report) && selectedNights(report).length) documents.push({key:'lodging',name:'Surat Tidak Menginap',build:lodging});
    return documents;
  }

  async function documentImages(report,doc) {
    const images = doc.key === 'chronology' ? evidence(report) : [];
    const sources = [];
    await _mapLimit(images,3,async (image,index) => {
      const source = await evidenceSource(image);
      if (!source) throw new Error('Bukti dukung ' + (index + 1) + ' belum dapat dimuat.');
      sources[index] = {dataUrl:source};
    });
    return sources;
  }

  function filenameFor(report,doc) {
    const filename = _pdfFilename(report);
    return doc.key === 'report' ? filename : filename.replace(/\.pdf$/,'') + ' - ' + doc.name + '.pdf';
  }

  function letterDefinition(report,doc,images) {
    const person = getPeg(report.pegawai_idx);
    const chronologyLetter = doc.key === 'chronology';
    const template = document.createElement('template');
    template.innerHTML = chronologyLetter ? chronologyBody(report) : lodgingBody(report);
    const body = [...template.content.children].map(node => node.tagName === 'UL'
      ? {ul:[...node.children].map(li => li.textContent),margin:[0,0,0,10]}
      : {text:[...node.childNodes].map(part => part.nodeName === 'BR' ? '\n' :
          part.nodeName === 'STRONG' ? {text:part.textContent,bold:true} : part.textContent),margin:[0,0,0,10]});
    const identityRows = [['Nama',person.nama || '—'],['Jabatan',person.jabatan || '—']];
    if (!chronologyLetter) identityRows.splice(1,0,['NIP',person.nip || '—']);
    const signature = [
      {text:chronologyLetter ? 'Yang menyatakan,' : 'Yang membuat pernyataan,',margin:[0,0,0,48]},
      {text:person.nama || '—'},
      ...(!chronologyLetter ? [{text:'NIP ' + (person.nip || '—')}] : [])
    ];
    const content = [
      {text:'SURAT PERNYATAAN',alignment:'center',bold:true,fontSize:14,margin:[0,0,0,16]},
      {text:'Saya yang bertanda tangan di bawah ini:',margin:[0,0,0,10]},
      {table:{widths:[70,8,'*'],body:identityRows.map(([label,value]) => [label,':',value])},layout:'noBorders',margin:[-4,0,0,15]},
      ...body,
      {unbreakable:true,columns:[{width:'*',text:''},{width:205,stack:signature,alignment:'center'}],margin:[0,18,0,0]}
    ];
    for (let start = 0; start < images.length; start += 4) {
      content.push({text:'LAMPIRAN BUKTI DUKUNG',alignment:'center',fontSize:14,bold:true,pageBreak:'before',margin:[0,0,0,16]});
      const page = images.slice(start,start + 4);
      for (let row = 0; row < page.length; row += 2) {
        const columns = page.slice(row,row+2).map((image,index) => ({width:'*',stack:[
          {image:image.dataUrl,fit:[211,249],alignment:'center'},
          {text:'Bukti ' + (start+row+index+1),alignment:'center',fontSize:10,margin:[0,3,0,0]}
        ]}));
        if (columns.length === 1) columns.push({width:'*',text:''});
        content.push({unbreakable:true,columns,columnGap:22,margin:[0,0,0,20]});
      }
    }
    return {pageSize:'A4',pageMargins:[72,72,72,72],defaultStyle:{fontSize:10.5,lineHeight:1.3,color:'#111'},
      info:{title:filenameFor(report,doc).replace(/\.pdf$/,'')},content};
  }

  async function downloadDocument(report,doc) {
    if (!_pdfLibReady()) throw new Error('PDF belum bisa diunduh. Muat ulang halaman dan coba lagi.');
    const owner = currentUser;
    const definition = doc.key === 'report' ? await buildPerjadinDocDef(report) :
      letterDefinition(report,doc,await documentImages(report,doc));
    if (owner !== currentUser) return;
    pdfMake.createPdf(definition).download(filenameFor(report,doc));
  }

  async function documentHtml(report,doc) {
    return doc.build(report,getPeg(report.pegawai_idx),await documentImages(report,doc));
  }

  let printFrame;
  async function print(report) {
    const owner = currentUser;
    const doc = documentsFor(report)[0];
    const html = await documentHtml(report,doc);
    if (owner !== currentUser) return;
    // Pakai dokumen cetak di iframe agar dialog native tetap di tab PERJADIN.
    printFrame?.remove();
    const frame = document.createElement('iframe');
    printFrame = frame;
    frame.className = 'perjadin-print-frame';
    frame.title = 'Dokumen cetak';
    frame.setAttribute('aria-hidden','true');
    frame.tabIndex = -1;
    const loaded = new Promise(resolve => { frame.onload = resolve; });
    frame.srcdoc = html;
    document.body.append(frame);
    await loaded;
    if (printFrame !== frame) return;
    printLoaded(frame);
  }

  function printLoaded(frame) {
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }

  function view(report, download = false) {
    const documents = documentsFor(report);
    if (download && documents.length === 1) return downloadDocument(report,documents[0]);
    let dialog = $('local-524-pdf');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'local-524-pdf';
      dialog.className = 'preview-pdf-dialog';
      dialog.setAttribute('aria-labelledby','local-524-pdf-title');
      dialog.innerHTML = '<header class="preview-pdf-head"><h2 id="local-524-pdf-title">Lihat PDF</h2><form method="dialog">' +
        '<button type="submit" class="btn preview-outline preview-pdf-close" aria-label="Tutup" title="Tutup">' + perjadinDashboard.icon('close') + '</button></form></header>' +
        '<div class="preview-pdf-tabs" aria-label="Pilihan dokumen"></div><iframe class="preview-pdf-frame" title="Pratinjau dokumen"></iframe>' +
        '<footer class="preview-pdf-footer"><p role="status"></p><div class="pdf-actions">' +
        '<button id="local-524-download-now" type="button" class="btn preview-outline">' + perjadinDashboard.icon('download') + ' Download PDF</button>' +
        '<button id="local-524-print-now" type="button" class="btn local-primary">' + perjadinDashboard.icon('print') + ' Cetak PDF</button></div></footer>';
      dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
      dialog.addEventListener('keydown',event => { if (event.key === 'Escape') event.stopPropagation(); });
      dialog.addEventListener('close',() => dialog.querySelector('iframe').removeAttribute('srcdoc'));
      document.body.append(dialog);
    }
    const tabs = dialog.querySelector('.preview-pdf-tabs');
    const frame = dialog.querySelector('iframe');
    const printNow = $('local-524-print-now');
    const downloadNow = $('local-524-download-now');
    const status = dialog.querySelector('[role="status"]');
    let currentDocument;
    const select = async doc => {
      const selection = {};
      currentDocument = selection;
      for (const button of tabs.children) button.setAttribute('aria-pressed',String(button.dataset.document === doc.key));
      printNow.disabled = true;
      downloadNow.disabled = true;
      status.textContent = 'Menyiapkan dokumen…';
      try {
        const html = await documentHtml(report,doc);
        if (!dialog.open || selection !== currentDocument) return;
        frame.onload = () => {
          if (selection !== currentDocument || frame.contentDocument?.URL !== 'about:srcdoc') return;
          status.textContent = '';
          printNow.disabled = downloadNow.disabled = false;
        };
        frame.srcdoc = html;
      } catch (error) {
        if (selection === currentDocument) status.textContent = error.message;
      }
      downloadNow.onclick = async () => {
        downloadNow.disabled = true;
        status.textContent = 'Menyiapkan unduhan…';
        try {
          await downloadDocument(report,doc);
          if (selection === currentDocument) status.textContent = '';
        } catch (error) {
          if (selection === currentDocument) status.textContent = error.message;
        } finally {
          if (selection === currentDocument) downloadNow.disabled = false;
        }
      };
    };
    tabs.replaceChildren(...documents.map(doc => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn preview-outline';
      button.dataset.document = doc.key;
      button.textContent = doc.name;
      button.onclick = () => select(doc);
      return button;
    }));
    printNow.onclick = () => printLoaded(frame);
    $('local-524-pdf-title').textContent = download ? 'Download PDF' : 'Lihat PDF';
    if (!dialog.open) dialog.showModal();
    select(documents[0]);
  }

  function clearMedia() {
    evidenceCache.clear();
    printFrame?.remove();
    printFrame = null;
    const dialog = $('local-524-pdf');
    if (dialog?.open) dialog.close();
  }

  return {scopes, issues, isC, install, refresh, renderDays, activeDay, selectDay, syncTrips, sortRows, print, view,
    installActivityPicker, refreshActivityPicker, closePicker, openCalendar, clearMedia};
})();

