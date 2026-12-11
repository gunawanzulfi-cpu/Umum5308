# PORTAL 5308 — paket UI saja

Paket ini berisi tampilan Portal Terpadu untuk GitHub Pages repo Umum5308. Isinya tidak mencakup aplikasi SIPERBA, PERJADIN, SILEMBUR, backend, atau konfigurasi rahasia.

## Isi paket

- portal/index.html, portal/portal.css, portal/ui.js
- portal/assets/logo.png
- shared/ui.css dan font yang dipakai portal

## Cara unggah

1. Ekstrak ZIP ini.
2. Salin folder portal/ dan shared/ ke root repo GitHub Umum5308, lalu gabungkan dengan folder yang sudah ada.
3. Timpa hanya berkas yang ada di paket ini.
4. Pertahankan berkas integrasi yang sudah ada dan tidak disertakan di paket: portal/config.js, portal/portal.js, dan shared/portal-session.js.
5. Commit dan push ke branch GitHub Pages yang digunakan repo tersebut. Setelah Pages selesai diperbarui, buka https://gunawanzulfi-cpu.github.io/Umum5308/portal/ dan lakukan hard refresh.

portal/index.html tetap memanggil skrip integrasi portal yang sudah ada. Paket ini hanya mengganti UI dan aset tampilannya; tidak mengubah login, sesi SSO, aturan akses, database, maupun tiga aplikasi.
