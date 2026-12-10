// URL /exec Web App Apps Script CORE (deployment 10 Desember 2026).
// URL ini bukan rahasia; keamanan berasal dari token yang divalidasi di server.
window.PORTAL_CONFIG = {
  apiUrl: 'https://script.google.com/macros/s/AKfycbwLrLayBsYUknzoCV7vnf3Rx7paj1Mshj-iFAAgJPlPMjtRHOFduKnE0CqWTKZn1wKE/exec',
  pbkdf2Iterations: 600000,
  // URL /exec backend aplikasi: dibangunkan di latar belakang setelah portal terbuka (mengurangi cold start)
  // dan dipakai halaman uji kecepatan.
  appApis: {
    SIPERBA: 'https://script.google.com/macros/s/AKfycbyfZ4QrfsX5mw13dCTmZrLCywx_Ui1c8m1V4sbZV_OqBnv2pg_qXMTVIpcs1B6Vg_oa7w/exec',
    PERJADIN: 'https://script.google.com/macros/s/AKfycby3MsHIFDVZMoFUG45TdG2RwPuxGv4GvPWqcNF02zDQSqTJ8C6D2v_8kzhN05dTwlCJ/exec'
  }
};
