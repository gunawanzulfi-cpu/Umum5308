# Umum5308 (GitHub Pages) · cara pasang

Berisi portal (`portal/`), halaman uji kecepatan (`uji/`), SIPERBA versi Portal (`siperba/`), PERJADIN versi Portal (`perjadin/`), dan berkas sesi bersama (`shared/`). URL CORE sudah terisi. Semua halaman memuat `/Umum5308/shared/portal-session.js`, jadi nama repo harus `Umum5308`.

1. Unggah semua isi paket ini ke root repo `Umum5308` (timpa berkas lama): `index.html`, `.nojekyll`, folder `portal`, `shared`, `siperba`, `perjadin`, `uji`. Berkas PASANG.md tidak perlu diunggah.
2. Pastikan Settings → Pages aktif dari branch `main`, folder `/ (root)`.
3. Tunggu 1–3 menit, lalu buka `https://gunawanzulfi-cpu.github.io/Umum5308/`. Jika halaman lama masih muncul, tekan Ctrl+Shift+R.

## Tab Modules di spreadsheet CORE

| modul_id | url_modul | aktif |
|---|---|---|
| SIPERBA | `../siperba/` | TRUE |
| PERJADIN | `../perjadin/` | TRUE |
| SILEMBUR | (kosong) | TRUE, tampil "Segera hadir" |

Perubahan tab Modules terbaca paling lambat 30 menit (atau keluar lalu masuk lagi setelah 30 menit).

## Uji

1. Buka berkas `https://gunawanzulfi-cpu.github.io/Umum5308/shared/portal-session.js`. Harus tampil kode, bukan 404.
2. Masuk di portal, klik SIPERBA lalu PERJADIN. Keduanya terbuka tanpa login ulang.

## Uji kecepatan

Setelah masuk di portal, buka `https://gunawanzulfi-cpu.github.io/Umum5308/uji/`, klik **Mulai uji**, lalu salin hasilnya ke thread. Uji hanya membaca data.

Di proyek Apps Script CORE, pasang juga pemicu `pingTerjadwal` (berbasis waktu, setiap 10 menit) agar login pertama tidak lambat.
