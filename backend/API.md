# Dokumentasi API MediPath

Alamat dasar: `http://localhost:5000/api`. Semua isi permintaan dan jawaban berupa JSON.

## Autentikasi dan peran

- Login menghasilkan token JWT (berlaku 12 jam). Kirim di setiap permintaan terproteksi: `Authorization: Bearer <token>`.
- Token hanya mengenali akun. Peran, status verifikasi, id profil, dan poli dokter dibaca ulang dari database di setiap permintaan, jadi perubahan peran oleh Admin Loket berlaku seketika.
- Peran: `pasien`, `admin_loket`, `dokter`, `apoteker`.

Kode respons umum untuk semua endpoint terproteksi:

| Kode | Arti |
|---|---|
| 400 | Input tidak valid (jawaban memuat `message`, kadang `field`) |
| 401 | Token tidak ada, rusak, kedaluwarsa, atau akun sudah dihapus |
| 403 | Peran tidak berwenang (atau akun pasien belum diverifikasi, `code: ACCOUNT_UNVERIFIED`) |
| 404 | Data tidak ditemukan |
| 409 | Konflik, misalnya sudah terdaftar atau status sudah final |
| 500 | Kesalahan server (rinciannya dicatat di terminal backend) |

## Umum

| Metode | Path | Akses | Keterangan |
|---|---|---|---|
| GET | `/health` | Publik | Cek server hidup |
| GET | `/antrean/info-pelayanan` | Publik | Jam operasional dan jadwal poli |

## Akun (`/auth`)

| Metode | Path | Akses | Isi permintaan | Jawaban utama |
|---|---|---|---|---|
| POST | `/auth/register` | Publik | `nik` (16 digit), `username`, `nama_lengkap`, `tanggal_lahir` (YYYY-MM-DD), `jenis_kelamin` (`Laki-laki`/`Perempuan`), `no_hp`, `email`, `password` (6 sampai 72 karakter), `alamat` | 201. Akun pasien dibuat dengan status belum diverifikasi |
| POST | `/auth/login` | Publik | `identifier` (email, username, atau NIK), `password` | 200 `{ token, user }`. 401 salah data, 429 terlalu banyak gagal (10 kali per 10 menit) |
| GET | `/auth/profile` | Semua peran | - | Data profil lengkap |
| PUT | `/auth/profile` | Semua peran | `nama_lengkap`, `username`, `email`, `new_password` (opsional), serta data sesuai peran (`nik`, `tanggal_lahir`, `jenis_kelamin`, `no_hp`, `alamat`, `nip`, `nomor_str`, `poli`, `nomor_sika`) | 200 |
| GET | `/auth/users` | `admin_loket` | - | Semua pengguna beserta peran dan status verifikasi |
| POST | `/auth/users/petugas` | `admin_loket` | `nama_lengkap`, `username`, `email`, `password`, `role` (`dokter`/`apoteker`/`admin_loket`), `nip`, dan `nomor_str` + `poli` (dokter) atau `nomor_sika` (apoteker) | 201. Tercatat di riwayat akun |
| PATCH | `/auth/users/:id/role` | `admin_loket` | `role`, `nip`, `nomor_str`, `poli`, `nomor_sika`, `nik` sesuai peran baru | 200. 400 bila akun pasien atau peran baru `pasien`, atau bila Admin Loket terakhir. Tercatat di riwayat akun |
| PATCH | `/auth/users/:id/verify` | `admin_loket` | `is_verified` (true/false) | 200. Hanya untuk akun pasien. Tercatat di riwayat akun |
| GET | `/auth/log-akun` | `admin_loket` | - | 100 catatan terakhir (pembuatan akun, perubahan role, verifikasi) |

## Antrean (`/antrean`)

Status antrean: `Menunggu`, `Dipanggil`, `Diperiksa`, `Selesai`, `Batal`.

| Metode | Path | Akses | Isi permintaan / query | Jawaban utama |
|---|---|---|---|---|
| POST | `/antrean/daftar` | `pasien`, `admin_loket` | `poli_tujuan` (`Poli Umum`/`Poli Gigi`/`Poli KIA`), `keluhan_awal`, `tanggal_kunjungan` (opsional, default hari ini WIB), `id_pasien_target` (wajib bila admin yang mendaftarkan) | 201 `{ data: { id_pendaftaran, no_antrean, ... } }`. 409 bila sudah punya antrean aktif di poli dan tanggal yang sama. 403 `ACCOUNT_UNVERIFIED` bila pasien belum diverifikasi |
| GET | `/antrean/pasien-saya` | `pasien` | - | `{ antreanAktif, riwayat }`. `antreanAktif` memuat `sisa_antrean`, `posisi_antrean`, `antrean_berjalan`, `estimasi_menit`, `giliran_mendekat`, `pesan_notifikasi` |
| GET | `/antrean/loket` | `admin_loket` | query `poli`, `search`, `tanggal` (`hari-ini` atau YYYY-MM-DD) | Daftar antrean (maksimal 500) |
| PATCH | `/antrean/:id/status` | `admin_loket` | `status_antrean`: `Menunggu`/`Dipanggil`/`Diperiksa`/`Batal` | 200. 409 bila sudah Selesai/Batal. 403 bila pasien belum diverifikasi |
| PATCH | `/antrean/:id/keluhan` | `admin_loket` | `keluhan_awal` | 200 |
| GET | `/antrean/cari-pasien` | `admin_loket` | query `q` (nama atau NIK) | Daftar pasien |

Aturan: satu antrean aktif per pasien per poli per tanggal. Antrean hari sebelumnya yang belum selesai otomatis menjadi `Batal`. Nomor antrean berformat `A-001` (Umum), `B-001` (Gigi), `C-001` (KIA) dan mulai dari 001 setiap hari per poli.

## Rekam medis (`/rekam-medis`), khusus `dokter`

| Metode | Path | Isi permintaan | Jawaban utama |
|---|---|---|---|
| GET | `/rekam-medis/antrean-poli` | - | Pasien hari ini di poli dokter yang login |
| GET | `/rekam-medis/riwayat/:id_pasien` | - | Riwayat pemeriksaan pasien |
| POST | `/rekam-medis/simpan` | `id_pendaftaran`, `keluhan_utama`, `hasil_pemeriksaan`, `diagnosis` | 201 `{ id_rekam_medis }`. Menyimpan ulang memperbarui catatan yang sama. 403 bila pasien dari poli lain |
| PATCH | `/rekam-medis/selesai/:id_pendaftaran` | - | Menutup pemeriksaan tanpa resep |

## Resep digital (`/resep`), khusus `dokter`

| Metode | Path | Isi permintaan | Jawaban utama |
|---|---|---|---|
| GET | `/resep/stok-obat` | - | Obat umum dan obat khusus poli dokter yang login |
| POST | `/resep/kirim` | `id_rekam_medis`, `items` (`id_obat`, `jumlah` bilangan bulat minimal 1, `aturan_pakai`, `is_resep_luar` opsional), `catatan_resep_luar` opsional | 201 `{ id_resep }`. 400 `STOK_TIDAK_MENCUKUPI` bila stok kurang, 400 bila obat khusus poli lain, 409 bila resep kunjungan ini sudah dikirim |

## Farmasi (`/farmasi`), khusus `apoteker`

Status penyiapan: `Sedang Disiapkan`, `Diterima`, `Siap Diambil`, `Tidak Dapat Dipenuhi Sepenuhnya`, `Diserahkan` (final).

| Metode | Path | Isi permintaan | Jawaban utama |
|---|---|---|---|
| GET | `/farmasi/resep-masuk` | - | Resep beserta rincian obat |
| PATCH | `/farmasi/resep/:id/status` | `status_penyiapan` (selain `Diserahkan`) | 200. 409 bila sudah diserahkan |
| POST | `/farmasi/resep/:id/serahkan` | - | 200. Stok dikurangi otomatis dalam satu transaksi. 409 bila belum `Siap Diambil` atau sudah diserahkan. 400 bila stok fisik kurang |
| GET | `/farmasi/obat` | - | `{ obatList, stokMinimumAlert }` |
| POST | `/farmasi/obat` | `nama_obat`, `jenis_obat`, `stok_tersedia`, `satuan`, `stok_minimum` (opsional, default 10), `poli` (opsional, kosong = obat umum) | 201. 409 bila nama obat sudah ada |
| PATCH | `/farmasi/obat/:id` | `stok_tersedia`, `stok_minimum` (opsional) | 200 |
