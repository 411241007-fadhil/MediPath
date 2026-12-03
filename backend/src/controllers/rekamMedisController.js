const pool = require('../config/database');
const { todayWib } = require('../utils/tanggal');

// FR-07 & FR-17: Daftar Pasien Poliklinik & Status Pemeriksaan/Resep
const getAntreanPoliDokter = async (req, res) => {
  const poliDokter = req.user.poli || 'Poli Umum';
  try {
    const [rows] = await pool.query(
      `SELECT pd.id_pendaftaran, pd.no_antrean, pd.tanggal_kunjungan, pd.poli_tujuan,
              pd.keluhan_awal,
              CASE WHEN rd.id_resep IS NOT NULL THEN 'Selesai' ELSE pd.status_antrean END AS status_antrean,
              p.id_pasien, p.nik, p.tanggal_lahir, p.jenis_kelamin, p.no_hp,
              u.nama_lengkap,
              rm.id_rekam_medis, rm.hasil_pemeriksaan, rm.diagnosis,
              rd.id_resep, rd.status_penyiapan, rd.catatan_resep_luar,
              CASE
                WHEN rd.id_resep IS NOT NULL AND EXISTS (
                  SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep AND dr.is_resep_luar = 1
                ) THEN 1
                ELSE 0
              END AS ada_resep_luar,
              CASE
                WHEN rd.id_resep IS NOT NULL
                  AND EXISTS (SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep)
                  AND NOT EXISTS (
                    SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep AND (dr.is_resep_luar = 0 OR dr.is_resep_luar IS NULL)
                  ) THEN 1
                ELSE 0
              END AS is_semua_resep_luar
       FROM pendaftaran pd
       JOIN pasien p ON pd.id_pasien = p.id_pasien
       JOIN pengguna u ON p.id_pengguna = u.id_pengguna
       LEFT JOIN rekam_medis rm ON pd.id_pendaftaran = rm.id_pendaftaran
       LEFT JOIN resep_digital rd ON rm.id_rekam_medis = rd.id_rekam_medis
       WHERE pd.poli_tujuan = ? AND pd.tanggal_kunjungan = ? AND pd.status_antrean IN ('Dipanggil', 'Diperiksa', 'Menunggu', 'Selesai')
       ORDER BY FIELD(
         CASE WHEN rd.id_resep IS NOT NULL THEN 'Selesai' ELSE pd.status_antrean END,
         'Diperiksa', 'Dipanggil', 'Menunggu', 'Selesai'
       ), pd.tanggal_kunjungan DESC, pd.created_at ASC`,
      [poliDokter, todayWib()]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error getAntreanPoliDokter:', error);
    return res.status(500).json({ message: 'Gagal memuat daftar pasien poliklinik.' });
  }
};

// FR-17: Riwayat Kunjungan & Pemeriksaan Sebelumnya per Pasien
const getRiwayatKlinisPasien = async (req, res) => {
  const { id_pasien } = req.params;
  try {
    const [rows] = await pool.query(
      `SELECT rm.id_rekam_medis, rm.tanggal_periksa, rm.keluhan_utama,
              rm.hasil_pemeriksaan, rm.diagnosis,
              pd.poli_tujuan, pd.no_antrean,
              u.nama_lengkap AS nama_dokter
       FROM rekam_medis rm
       JOIN pendaftaran pd ON rm.id_pendaftaran = pd.id_pendaftaran
       JOIN dokter d ON rm.id_dokter = d.id_dokter
       JOIN petugas_puskesmas pt ON d.id_petugas = pt.id_petugas
       JOIN pengguna u ON pt.id_pengguna = u.id_pengguna
       WHERE pd.id_pasien = ?
       ORDER BY rm.tanggal_periksa DESC`,
      [id_pasien]
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error getRiwayatKlinisPasien:', error);
    return res.status(500).json({ message: 'Gagal memuat riwayat klinis pasien.' });
  }
};

// FR-16 (MOD-03): Simpan Catatan Pemeriksaan & Diagnosis Dokter
const simpanPemeriksaan = async (req, res) => {
  const { id_pendaftaran, keluhan_utama, hasil_pemeriksaan, diagnosis } = req.body;
  const id_dokter = req.user.id_dokter;

  const hasilBersih = String(hasil_pemeriksaan || '').trim();
  const diagnosisBersih = String(diagnosis || '').trim();
  const keluhanBersih = String(keluhan_utama || '').trim() || '-';

  if (!id_pendaftaran || !hasilBersih || !diagnosisBersih) {
    return res.status(400).json({
      message: 'Hasil pemeriksaan dan diagnosis dokter wajib diisi sebelum disimpan.',
    });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Kunci baris pendaftaran: klik ganda "Simpan" diproses bergantian, tidak membuat rekam medis ganda.
    const [pdRows] = await conn.query(
      'SELECT poli_tujuan, status_antrean FROM pendaftaran WHERE id_pendaftaran = ? FOR UPDATE',
      [id_pendaftaran]
    );
    if (pdRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Data pendaftaran tidak ditemukan.' });
    }
    if (pdRows[0].poli_tujuan !== (req.user.poli || 'Poli Umum')) {
      await conn.rollback();
      return res.status(403).json({ message: 'Pasien ini terdaftar di poliklinik lain, bukan poli Anda.' });
    }
    if (pdRows[0].status_antrean === 'Batal') {
      await conn.rollback();
      return res.status(409).json({ message: 'Pendaftaran ini sudah dibatalkan.' });
    }

    const [existing] = await conn.query(
      'SELECT id_rekam_medis FROM rekam_medis WHERE id_pendaftaran = ?',
      [id_pendaftaran]
    );

    let id_rekam_medis;
    if (existing.length > 0) {
      id_rekam_medis = existing[0].id_rekam_medis;
      await conn.query(
        `UPDATE rekam_medis
         SET keluhan_utama = ?, hasil_pemeriksaan = ?, diagnosis = ?, id_dokter = ?
         WHERE id_rekam_medis = ?`,
        [keluhanBersih, hasilBersih, diagnosisBersih, id_dokter, id_rekam_medis]
      );
    } else {
      const [result] = await conn.query(
        `INSERT INTO rekam_medis (id_pendaftaran, id_dokter, keluhan_utama, hasil_pemeriksaan, diagnosis)
         VALUES (?, ?, ?, ?, ?)`,
        [id_pendaftaran, id_dokter, keluhanBersih, hasilBersih, diagnosisBersih]
      );
      id_rekam_medis = result.insertId;
    }

    // Antrean yang sudah Selesai (resep terkirim / ditutup tanpa resep) tidak boleh mundur ke Diperiksa
    // hanya karena catatan pemeriksaan diperbarui.
    const [cekResep] = await conn.query(
      'SELECT id_resep FROM resep_digital WHERE id_rekam_medis = ?',
      [id_rekam_medis]
    );
    const nextStatus =
      cekResep.length > 0 || pdRows[0].status_antrean === 'Selesai' ? 'Selesai' : 'Diperiksa';

    await conn.query('UPDATE pendaftaran SET status_antrean = ? WHERE id_pendaftaran = ?', [
      nextStatus,
      id_pendaftaran,
    ]);
    await conn.commit();

    return res.status(201).json({
      message: 'Catatan pemeriksaan klinis berhasil disimpan ke rekam medis pasien.',
      id_rekam_medis,
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('Error simpanPemeriksaan:', error);
    return res.status(500).json({ message: 'Gagal menyimpan catatan pemeriksaan klinis.' });
  } finally {
    conn.release();
  }
};

// Selesaikan pemeriksaan jika pasien tidak memerlukan resep obat
const selesaikanTanpaResep = async (req, res) => {
  const { id_pendaftaran } = req.params;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [pdRows] = await conn.query(
      'SELECT poli_tujuan, status_antrean FROM pendaftaran WHERE id_pendaftaran = ? FOR UPDATE',
      [id_pendaftaran]
    );
    if (pdRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Data pendaftaran tidak ditemukan.' });
    }
    if (pdRows[0].poli_tujuan !== (req.user.poli || 'Poli Umum')) {
      await conn.rollback();
      return res.status(403).json({ message: 'Pasien ini terdaftar di poliklinik lain, bukan poli Anda.' });
    }
    if (pdRows[0].status_antrean === 'Batal') {
      await conn.rollback();
      return res.status(409).json({ message: 'Pendaftaran ini sudah dibatalkan.' });
    }

    const [rmRows] = await conn.query(
      'SELECT id_rekam_medis FROM rekam_medis WHERE id_pendaftaran = ?',
      [id_pendaftaran]
    );
    if (rmRows.length === 0) {
      await conn.rollback();
      return res.status(400).json({
        message: 'Simpan catatan pemeriksaan dan diagnosis terlebih dahulu.',
      });
    }

    if (pdRows[0].status_antrean !== 'Selesai') {
      await conn.query("UPDATE pendaftaran SET status_antrean = 'Selesai' WHERE id_pendaftaran = ?", [
        id_pendaftaran,
      ]);
    }

    await conn.commit();
    return res.json({ message: 'Pemeriksaan pasien ditandai selesai tanpa resep obat.' });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('Error selesaikanTanpaResep:', error);
    return res.status(500).json({ message: 'Gagal menyelesaikan status pemeriksaan pasien.' });
  } finally {
    conn.release();
  }
};

module.exports = {
  getAntreanPoliDokter,
  getRiwayatKlinisPasien,
  simpanPemeriksaan,
  selesaikanTanpaResep,
};