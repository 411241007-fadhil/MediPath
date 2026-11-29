-- MediPath: struktur database bersih (tanpa data). Aman untuk GitHub dan demo.
-- Akun bawaan, katalog obat per poli, tabel log_akun, dan indeks dibuat otomatis oleh server saat dijalankan.
CREATE DATABASE IF NOT EXISTS medipath_db CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
USE medipath_db;

SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `apoteker` (
  `id_apoteker` int(11) NOT NULL AUTO_INCREMENT,
  `id_petugas` int(11) NOT NULL,
  `nomor_sika` varchar(50) NOT NULL,
  PRIMARY KEY (`id_apoteker`),
  UNIQUE KEY `id_petugas` (`id_petugas`),
  UNIQUE KEY `nomor_sika` (`nomor_sika`),
  CONSTRAINT `apoteker_ibfk_1` FOREIGN KEY (`id_petugas`) REFERENCES `petugas_puskesmas` (`id_petugas`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `detail_resep` (
  `id_detail` int(11) NOT NULL AUTO_INCREMENT,
  `id_resep` int(11) NOT NULL,
  `id_obat` int(11) NOT NULL,
  `jumlah` int(11) NOT NULL,
  `jumlah_diserahkan` int(11) DEFAULT 0,
  `aturan_pakai` varchar(100) NOT NULL,
  `is_resep_luar` tinyint(1) DEFAULT 0,
  PRIMARY KEY (`id_detail`),
  KEY `id_resep` (`id_resep`),
  KEY `id_obat` (`id_obat`),
  KEY `idx_detail_resep_resep` (`id_resep`),
  CONSTRAINT `detail_resep_ibfk_1` FOREIGN KEY (`id_resep`) REFERENCES `resep_digital` (`id_resep`) ON DELETE CASCADE,
  CONSTRAINT `detail_resep_ibfk_2` FOREIGN KEY (`id_obat`) REFERENCES `obat` (`id_obat`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `dokter` (
  `id_dokter` int(11) NOT NULL AUTO_INCREMENT,
  `id_petugas` int(11) NOT NULL,
  `nomor_str` varchar(50) NOT NULL,
  `poli` varchar(50) NOT NULL,
  PRIMARY KEY (`id_dokter`),
  UNIQUE KEY `id_petugas` (`id_petugas`),
  UNIQUE KEY `nomor_str` (`nomor_str`),
  CONSTRAINT `dokter_ibfk_1` FOREIGN KEY (`id_petugas`) REFERENCES `petugas_puskesmas` (`id_petugas`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `log_akun` (
  `id_log` int(11) NOT NULL AUTO_INCREMENT,
  `waktu` timestamp NOT NULL DEFAULT current_timestamp(),
  `id_pelaku` int(11) DEFAULT NULL,
  `nama_pelaku` varchar(100) DEFAULT NULL,
  `id_target` int(11) DEFAULT NULL,
  `nama_target` varchar(100) DEFAULT NULL,
  `aksi` varchar(30) NOT NULL,
  `detail` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`id_log`),
  KEY `idx_log_waktu` (`waktu`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `obat` (
  `id_obat` int(11) NOT NULL AUTO_INCREMENT,
  `nama_obat` varchar(100) NOT NULL,
  `jenis_obat` varchar(50) NOT NULL,
  `stok_tersedia` int(11) NOT NULL DEFAULT 0,
  `stok_minimum` int(11) NOT NULL DEFAULT 10,
  `satuan` varchar(30) NOT NULL,
  `updated_at` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `poli` varchar(30) DEFAULT NULL,
  PRIMARY KEY (`id_obat`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `pasien` (
  `id_pasien` int(11) NOT NULL AUTO_INCREMENT,
  `id_pengguna` int(11) NOT NULL,
  `nik` char(16) NOT NULL,
  `tanggal_lahir` date NOT NULL,
  `jenis_kelamin` enum('Laki-laki','Perempuan') NOT NULL,
  `no_hp` varchar(20) NOT NULL,
  `alamat` text DEFAULT NULL,
  PRIMARY KEY (`id_pasien`),
  UNIQUE KEY `id_pengguna` (`id_pengguna`),
  UNIQUE KEY `nik` (`nik`),
  CONSTRAINT `pasien_ibfk_1` FOREIGN KEY (`id_pengguna`) REFERENCES `pengguna` (`id_pengguna`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `pendaftaran` (
  `id_pendaftaran` int(11) NOT NULL AUTO_INCREMENT,
  `id_pasien` int(11) NOT NULL,
  `no_antrean` varchar(10) NOT NULL,
  `tanggal_kunjungan` date NOT NULL,
  `poli_tujuan` varchar(50) NOT NULL,
  `keluhan_awal` text NOT NULL,
  `status_antrean` enum('Menunggu','Dipanggil','Diperiksa','Selesai','Batal') DEFAULT 'Menunggu',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id_pendaftaran`),
  KEY `id_pasien` (`id_pasien`),
  KEY `idx_pendaftaran_poli_tgl_status` (`poli_tujuan`,`tanggal_kunjungan`,`status_antrean`),
  KEY `idx_pendaftaran_pasien_tgl` (`id_pasien`,`tanggal_kunjungan`),
  CONSTRAINT `pendaftaran_ibfk_1` FOREIGN KEY (`id_pasien`) REFERENCES `pasien` (`id_pasien`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `pengguna` (
  `id_pengguna` int(11) NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `email` varchar(100) NOT NULL,
  `password` varchar(255) NOT NULL,
  `nama_lengkap` varchar(120) NOT NULL,
  `role` enum('pasien','admin_loket','dokter','apoteker') NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `is_verified` tinyint(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id_pengguna`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `petugas_puskesmas` (
  `id_petugas` int(11) NOT NULL AUTO_INCREMENT,
  `id_pengguna` int(11) NOT NULL,
  `nip` varchar(30) NOT NULL,
  `jabatan` enum('admin_loket','dokter','apoteker') NOT NULL,
  PRIMARY KEY (`id_petugas`),
  UNIQUE KEY `id_pengguna` (`id_pengguna`),
  UNIQUE KEY `nip` (`nip`),
  CONSTRAINT `petugas_puskesmas_ibfk_1` FOREIGN KEY (`id_pengguna`) REFERENCES `pengguna` (`id_pengguna`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `rekam_medis` (
  `id_rekam_medis` int(11) NOT NULL AUTO_INCREMENT,
  `id_pendaftaran` int(11) NOT NULL,
  `id_dokter` int(11) NOT NULL,
  `tanggal_periksa` datetime DEFAULT current_timestamp(),
  `keluhan_utama` text NOT NULL,
  `hasil_pemeriksaan` text NOT NULL,
  `diagnosis` text NOT NULL,
  PRIMARY KEY (`id_rekam_medis`),
  UNIQUE KEY `id_pendaftaran` (`id_pendaftaran`),
  KEY `id_dokter` (`id_dokter`),
  KEY `idx_rekam_medis_pendaftaran` (`id_pendaftaran`),
  CONSTRAINT `rekam_medis_ibfk_1` FOREIGN KEY (`id_pendaftaran`) REFERENCES `pendaftaran` (`id_pendaftaran`) ON DELETE CASCADE,
  CONSTRAINT `rekam_medis_ibfk_2` FOREIGN KEY (`id_dokter`) REFERENCES `dokter` (`id_dokter`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
CREATE TABLE IF NOT EXISTS `resep_digital` (
  `id_resep` int(11) NOT NULL AUTO_INCREMENT,
  `id_rekam_medis` int(11) NOT NULL,
  `id_apoteker` int(11) DEFAULT NULL,
  `tanggal_resep` datetime DEFAULT current_timestamp(),
  `status_penyiapan` enum('Diterima','Sedang Disiapkan','Siap Diambil','Tidak Dapat Dipenuhi Sepenuhnya','Diserahkan') DEFAULT 'Diterima',
  `catatan_resep_luar` text DEFAULT NULL,
  PRIMARY KEY (`id_resep`),
  UNIQUE KEY `id_rekam_medis` (`id_rekam_medis`),
  KEY `id_apoteker` (`id_apoteker`),
  KEY `idx_resep_rekam_medis` (`id_rekam_medis`),
  CONSTRAINT `resep_digital_ibfk_1` FOREIGN KEY (`id_rekam_medis`) REFERENCES `rekam_medis` (`id_rekam_medis`) ON DELETE CASCADE,
  CONSTRAINT `resep_digital_ibfk_2` FOREIGN KEY (`id_apoteker`) REFERENCES `apoteker` (`id_apoteker`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

SET FOREIGN_KEY_CHECKS = 1;
