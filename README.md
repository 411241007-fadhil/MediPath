# MediPath, Puskesmas Jatirangga

Aplikasi antrean dan resep digital Puskesmas. Frontend Svelte 5 + Vite + Tailwind, backend Express 5 + MySQL.

## Menjalankan

1. Buat database kosong lewat `backend/database/schema.sql` (HeidiSQL/phpMyAdmin/Laragon: jalankan isi file ini).
2. Salin konfigurasi lalu sesuaikan DB dan JWT_SECRET.
   - Windows: `copy backend\.env.example backend\.env` dan `copy frontend\.env.example frontend\.env`
   - macOS/Linux: `cp backend/.env.example backend/.env` dan `cp frontend/.env.example frontend/.env`
3. Backend: `cd backend`, `npm install`, `npm run dev`
4. Frontend: `cd frontend`, `npm install`, `npm run dev` (buka alamat yang ditampilkan Vite)

Saat pertama kali jalan, server otomatis membuat akun bawaan petugas, katalog obat per poli, tabel riwayat akun, dan indeks database. Tidak ada data uji yang tersimpan di repositori ini.

## Menjalankan tes

Tes otomatis mencakup TC-01 sampai TC-17 dari laporan. Tes membuat akun dan antrean uji, jadi **harus memakai database terpisah** (nama berakhiran `_test`). Tes menolak berjalan di database lain agar data asli tidak tercemar.

1. Buat database `medipath_test` kosong, lalu jalankan isi `backend/database/schema.sql` di sana (ganti nama `medipath_db` di file itu dengan `medipath_test`, atau pilih database `medipath_test` lalu jalankan bagian `CREATE TABLE`-nya).
2. Dari folder `backend`:
   - Windows PowerShell: `$env:DB_NAME="medipath_test"; npm test`
   - Command Prompt: `set "DB_NAME=medipath_test" && npm test` (tanda kutip penting: tanpa kutip, Command Prompt ikut menyimpan spasi di belakang nama database)
   - macOS/Linux: `DB_NAME=medipath_test npm test`

Tes memakai `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` dari `backend/.env`, hanya nama databasenya yang diganti. Hasil yang diharapkan: `# pass 30`, `# fail 0` (17 TC laporan + tes akun + tes pembantu tanggal). Tes boleh diulang berkali-kali.

Tes frontend (gulir halus, polling, kunci gulir modal) tidak butuh database: dari folder `frontend` jalankan `npm test`.

Dokumentasi endpoint ada di `backend/API.md` (ringkas) dan `backend/openapi.yaml` (OpenAPI 3, bisa diimpor ke Postman, Insomnia, atau Swagger Editor). Setiap push ke GitHub menjalankan tes backend dan build frontend otomatis lewat `.github/workflows/ci.yml`.

## Struktur singkat

- `backend/src/controllers` logika bisnis, `routes` rute API, `middlewares` autentikasi/otorisasi, `config` koneksi dan penyiapan tabel, `utils` pembantu bersama, `tests` tes otomatis (30 tes), `database` struktur tabel.
- `frontend/src/pages` halaman per peran (pasien, admin loket, dokter, apoteker), `components` komponen bersama, `lib` pembantu (api, router, polling, scroll, modal, toast).
