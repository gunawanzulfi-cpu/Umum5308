'use strict';
const status = document.querySelector('#status');
const viewerFrame = document.querySelector('#pdf');
const download = document.querySelector('#download');
const openPdf = document.querySelector('#open-pdf');
let pdfUrl;
const sourceWindow = window.opener;

function fail(message) {
  status.textContent = message;
  status.dataset.error = 'true';
  status.hidden = false;
}

window.addEventListener('message',event => {
  if (!sourceWindow || event.source !== sourceWindow || event.origin !== location.origin) return;
  if (event.data?.type === 'silembur-spkl-error') {fail(event.data.message || 'Gagal memuat PDF.');return;}
  if (event.data?.type !== 'silembur-spkl-file' || pdfUrl) return;
  try {
    const {base64,mimeType,name,title} = event.data.file;
    if (mimeType !== 'application/pdf' || typeof name !== 'string') throw new Error();
    const bytes = Uint8Array.from(atob(base64),character => character.charCodeAt(0));
    if (![37,80,68,70,45].every((byte,index) => bytes[index] === byte)) throw new Error();
    pdfUrl = URL.createObjectURL(new Blob([bytes],{type:mimeType}));
    document.querySelector('#filename').textContent = name;
    if (event.data.file.pdfDebug && event.data.file.pdfTiming) {
      const timing = event.data.file.pdfTiming;
      const labels = {datasetMs:'Data',reservationMs:'Reservasi',renderMs:'Render',storageMs:'Drive',commitMs:'Transaksi',totalMs:'Backend PDF',serverMs:'Apps Script',browserMs:'Browser'};
      const summary = Object.keys(labels).filter(key=>Number.isFinite(timing[key])).map(key=>labels[key]+' '+timing[key]+' ms').join(' · ');
      document.querySelector('#filename').textContent = name+' · '+(timing.cacheHit ? 'Cache browser; catatan pembuatan: ' : '')+summary;
    }
    document.title = name;
    document.querySelector('#document-title').textContent = title || 'Dokumen Lembur';
    download.href = pdfUrl;
    download.download = name;
    openPdf.href = pdfUrl;
    download.hidden = openPdf.hidden = false;
    viewerFrame.src = pdfUrl;
    viewerFrame.hidden = false;
    status.hidden = true;
  } catch (_) {fail('Berkas PDF tidak valid.');}
});

document.querySelector('#close').addEventListener('click',() => window.close());
window.addEventListener('pagehide',event => {if (pdfUrl && !event.persisted) URL.revokeObjectURL(pdfUrl);});
if (sourceWindow) sourceWindow.postMessage({type:'silembur-spkl-ready'},location.origin);
else fail('Buka SPKL dari menu aplikasi SILEMBUR.');
