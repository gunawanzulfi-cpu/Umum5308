# Umum5308 (GitHub Pages) · cara pasang

Berisi portal (`portal/`), SIPERBA versi Portal (`siperba/`), PERJADIN versi Portal (`perjadin/`), dan berkas sesi bersama (`shared/`). URL CORE sudah terisi. Semua halaman memuat `/Umum5308/shared/portal-session.js`, jadi nama repo harus `Umum5308`.

1. Unggah semua isi paket ini ke root repo `Umum5308` (timpa berkas lama): `index.html`, `.nojekyll`, folder `portal`, `shared`, `siperba`, `perjadin`. Berkas PASANG.md tidak perlu diunggah.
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
