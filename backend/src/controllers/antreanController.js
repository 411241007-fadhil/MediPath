const pool = require('../config/database');
const { todayWib, isIsoDate } = require('../utils/tanggal');

const kodePoliMap = {
  'Poli Umum': 'A',
  'Poli Gigi': 'B',
  'Poli KIA': 'C',
};

const STATUS_AKTIF = ['Menunggu', 'Dipanggil', 'Diperiksa'];

// Menyimpan urutan & waktu panggilan per id_pendaftaran agar setiap klik Panggil
// (termasuk panggil ulang) langsung terdeteksi perangkat pasien.
const panggilanAktifMap = new Map();
const MAX_CALL_TTL_MS = 24 * 60 * 60 * 1000;

const SQL_FLAG_RESEP = `
  CASE WHEN rd.id_resep IS NOT NULL AND EXISTS (
    SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep AND dr.is_resep_luar = 1
  ) THEN 1 ELSE 0 END AS ada_resep_luar,
  CASE WHEN rd.id_resep IS NOT NULL
    AND EXISTS (SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep)
    AND NOT EXISTS (
      SELECT 1 FROM detail_resep dr WHERE dr.id_resep = rd.id_resep AND (dr.is_resep_luar = 0 OR dr.is_resep_luar IS NULL)
    ) THEN 1 ELSE 0 END AS is_semua_resep_luar`;

const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

let terakhirBersih = 0;
let terakhirHariBersih = '';

const batalkanAntreanKedaluwarsa = async () => {
  const sekarang = Date.now();
  const hariIni = todayWib();
  if (hariIni === terakhirHariBersih && sekarang - terakhirBersih < 60 * 1000) return;

  terakhirBersih = sekarang;
  terakhirHariBersih = hariIni;

  for (const [idPendaftaran, meta] of panggilanAktifMap.entries()) {
    if (sekarang - meta.called_at > MAX_CALL_TTL_MS) {
      panggilanAktifMap.delete(idPendaftaran);
    }
  }

  try {
    await pool.query(
      `UPDATE pendaftaran SET status_antrean = 'Batal'
       WHERE tanggal_kunjungan < ? AND status_antrean IN ('Menunggu', 'Dipanggil', 'Diperiksa')`,
      [hariIni]
    );
  } catch (err) {
    console.warn('Pembersihan antrean kedaluwarsa dilewati:', err.message);
  }
};

// FR-01, FR-02, FR-03, FR-04 & NFR-06: Pasien / Admin Mendaftar Berobat & Terbit Nomor Antrean
const daftarBerobat = async (req, res) => {
  const { poli_tujuan, keluhan_awal, tanggal_kunjungan, id_pasien_target } = req.body;
  const rawIdPasien = req.user.role === 'pasien' ? req.user.id_pasien : id_pasien_target;
  const id_pasien = Number(rawIdPasien);

  if (!Number.isInteger(id_pasien) || id_pasien < 1) {
    return res.status(400).json({ message: 'Identitas pasien tidak valid.' });
  }
  if (!poli_tujuan || !Object.prototype.hasOwnProperty.call(kodePoliMap, poli_tujuan)) {
    return res.status(400).json({
      field: 'poli_tujuan',
      message: 'Silakan pilih poliklinik tujuan terlebih dahulu.',
    });
  }
  if (!keluhan_awal || !String(keluhan_awal).trim()) {
    return res.status(400).json({
      field: 'keluhan_awal',
      message: 'Keluhan awal wajib diisi agar dokter dapat menyiapkan pemeriksaan.',
    });
  }

  const hariIni = todayWib();
  const tglKunjungan = tanggal_kunjungan || hariIni;
  if (!isIsoDate(tglKunjungan)) {
    return res.status(400).json({ field: 'tanggal_kunjungan', message: 'Format tanggal kunjungan tidak valid.' });
  }
  if (tglKunjungan < hariIni) {
    return res.status(400).json({
      field: 'tanggal_kunjungan',
      message: 'Tanggal kunjungan tidak boleh sebelum hari ini.',
    });
  }

  try {
    const [verifRows] = await pool.query(
      `SELECT u.is_verified, u.nama_lengkap
       FROM pasien p JOIN pengguna u ON p.id_pengguna = u.id_pengguna
       WHERE p.id_pasien = ?
       LIMIT 1`,
      [id_pasien]
    );
    if (verifRows.length === 0) {
      return res.status(404).json({ message: 'Data profil pasien tidak ditemukan.' });
    }
    if (Number(verifRows[0].is_verified) === 0) {
      return res.status(403).json({
        code: 'ACCOUNT_UNVERIFIED',
        message:
          req.user.role === 'pasien'
            ? 'Akun Anda belum diverifikasi oleh Admin Loket. Silakan verifikasi identitas KTP/NIK terlebih dahulu sebelum mendaftar berobat.'
            : `Akun pasien ${verifRows[0].nama_lengkap} masih berstatus Menunggu Verifikasi. Silakan verifikasi akun di menu Role & Verifikasi Akun terlebih dahulu.`,
      });
    }

    const prefix = kodePoliMap[poli_tujuan];
    const keluhanBersih = String(keluhan_awal).trim();

    for (let percobaan = 0; percobaan < 4; percobaan += 1) {
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query('SELECT id_pasien FROM pasien WHERE id_pasien = ? FOR UPDATE', [id_pasien]);

        const [existing] = await conn.query(
          `SELECT no_antrean FROM pendaftaran
           WHERE id_pasien = ? AND poli_tujuan = ? AND tanggal_kunjungan = ?
             AND status_antrean IN (?) LIMIT 1`,
          [id_pasien, poli_tujuan, tglKunjungan, STATUS_AKTIF]
        );
        if (existing.length > 0) {
          await conn.rollback();
          return res.status(409).json({
            message: `Anda sudah terdaftar pada ${poli_tujuan} hari ini dengan nomor antrean ${existing[0].no_antrean}.`,
          });
        }

        const [maxRows] = await conn.query(
          `SELECT COALESCE(MAX(CAST(SUBSTRING_INDEX(no_antrean, '-', -1) AS UNSIGNED)), 0) AS terakhir
           FROM pendaftaran WHERE poli_tujuan = ? AND tanggal_kunjungan = ? FOR UPDATE`,
          [poli_tujuan, tglKunjungan]
        );
        const no_antrean = `${prefix}-${String(Number(maxRows[0].terakhir) + 1).padStart(3, '0')}`;
        const [result] = await conn.query(
          `INSERT INTO pendaftaran (id_pasien, no_antrean, tanggal_kunjungan, poli_tujuan, keluhan_awal, status_antrean)
           VALUES (?, ?, ?, ?, ?, 'Menunggu')`,
          [id_pasien, no_antrean, tglKunjungan, poli_tujuan, keluhanBersih]
        );
        await conn.commit();

        return res.status(201).json({
          message: 'Pendaftaran berhasil disimpan dan nomor antrean telah diterbitkan.',
          data: {
            id_pendaftaran: result.insertId,
            no_antrean,
            poli_tujuan,
            tanggal_kunjungan: tglKunjungan,
            status_antrean: 'Menunggu',
          },
        });
      } catch (err) {
        await conn.rollback().catch(() => {});
        if (err.code !== 'ER_DUP_ENTRY' && err.code !== 'ER_LOCK_DEADLOCK') throw err;
      } finally {
        conn.release();
      }
    }
    return res.status(503).json({ message: 'Sistem sedang padat. Silakan coba daftar kembali.' });
  } catch (error) {
    console.error('Error daftarBerobat:', error);
    return res.status(500).json({
      message: 'Gagal memproses pendaftaran berobat. Silakan coba beberapa saat lagi.',
    });
  }
};

// FR-05, FR-06, FR-12: Dashboard & Status Antrean + Obat milik Pasien
const getStatusPasien = async (req, res) => {
  const id_pasien = req.user.id_pasien;

  try {
    await batalkanAntreanKedaluwarsa();

    const [[aktifRows], [riwayat]] = await Promise.all([
      pool.query(
        `SELECT pd.*, DATE_FORMAT(pd.tanggal_kunjungan, '%Y-%m-%d') AS tanggal_str,
                rd.id_resep, rd.status_penyiapan, rd.catatan_resep_luar,${SQL_FLAG_RESEP}
         FROM pendaftaran pd
         LEFT JOIN rekam_medis rm ON pd.id_pendaftaran = rm.id_pendaftaran
         LEFT JOIN resep_digital rd ON rm.id_rekam_medis = rd.id_rekam_medis
         WHERE pd.id_pasien = ?
         ORDER BY
           CASE
             WHEN pd.status_antrean IN ('Dipanggil', 'Diperiksa', 'Menunggu') THEN 1
             WHEN pd.status_antrean = 'Selesai'
               AND rd.id_resep IS NOT NULL
               AND rd.status_penyiapan IN ('Siap Diambil', 'Sedang Disiapkan', 'Disiapkan', 'Diterima') THEN 2
             WHEN pd.status_antrean = 'Selesai' THEN 3
             ELSE 4
           END ASC,
           pd.id_pendaftaran DESC
         LIMIT 1`,
        [id_pasien]
      ),
      pool.query(
        `SELECT pd.id_pendaftaran, pd.no_antrean, pd.tanggal_kunjungan, pd.poli_tujuan,
                pd.keluhan_awal, pd.status_antrean, rd.id_resep, rd.status_penyiapan, rd.catatan_resep_luar,${SQL_FLAG_RESEP}
         FROM pendaftaran pd
         LEFT JOIN rekam_medis rm ON pd.id_pendaftaran = rm.id_pendaftaran
         LEFT JOIN resep_digital rd ON rm.id_rekam_medis = rd.id_rekam_medis
         WHERE pd.id_pasien = ?
         ORDER BY pd.created_at DESC, pd.id_pendaftaran DESC
         LIMIT 100`,
        [id_pasien]
      ),
    ]);

    let antreanAktif = null;
    const hariIni = todayWib();
    const masihBerlaku =
      aktifRows.length > 0 &&
      !(
        ['Menunggu', 'Dipanggil', 'Diperiksa'].includes(aktifRows[0].status_antrean) &&
        aktifRows[0].tanggal_str < hariIni
      );

    if (masihBerlaku) {
      const current = aktifRows[0];
      const [[aheadRows], [berjalanRows]] = await Promise.all([
        pool.query(
          `SELECT COUNT(*) AS di_depan FROM pendaftaran
           WHERE poli_tujuan = ? AND tanggal_kunjungan = ?
           AND status_antrean = 'Menunggu'
           AND id_pendaftaran < ?`,
          [current.poli_tujuan, current.tanggal_kunjungan, current.id_pendaftaran]
        ),
        pool.query(
          `SELECT no_antrean FROM pendaftaran
           WHERE poli_tujuan = ? AND tanggal_kunjungan = ?
           AND status_antrean IN ('Dipanggil', 'Diperiksa')
           ORDER BY FIELD(status_antrean, 'Diperiksa', 'Dipanggil'), id_pendaftaran DESC
           LIMIT 1`,
          [current.poli_tujuan, current.tanggal_kunjungan]
        ),
      ]);

      const sisa_antrean =
        current.status_antrean === 'Menunggu' ? Number(aheadRows[0].di_depan) : 0;
      const posisi_antrean = current.status_antrean === 'Menunggu' ? sisa_antrean + 1 : 1;
      const antrean_berjalan = berjalanRows[0]?.no_antrean || null;
      const estimasi_menit = sisa_antrean * 10;
      const giliran_mendekat =
        current.status_antrean === 'Dipanggil' ||
        (current.status_antrean === 'Menunggu' && sisa_antrean <= 2);

      const callMeta = panggilanAktifMap.get(Number(current.id_pendaftaran));
      const call_seq = current.status_antrean === 'Dipanggil' ? callMeta?.seq || 1 : 0;
      const called_at = current.status_antrean === 'Dipanggil' ? callMeta?.called_at || null : null;

      const semuaResepLuar = toBool(current.is_semua_resep_luar);
      const isFarmasiAktif =
        current.status_antrean === 'Selesai' &&
        Boolean(current.id_resep) &&
        !semuaResepLuar &&
        ['Diterima', 'Sedang Disiapkan', 'Disiapkan', 'Siap Diambil'].includes(
          current.status_penyiapan
        );

      let pesan_notifikasi = null;
      if (current.status_antrean === 'Dipanggil') {
        pesan_notifikasi =
          call_seq > 1
            ? `Panggilan ulang ke-${call_seq} untuk nomor antrean ${current.no_antrean}! Silakan segera menuju ${current.poli_tujuan}.`
            : `Giliran Anda (${current.no_antrean}) sedang dipanggil! Silakan segera menuju ${current.poli_tujuan}.`;
      } else if (giliran_mendekat) {
        pesan_notifikasi =
          sisa_antrean === 0
            ? `Anda berada di urutan berikutnya (ke-1) di ${current.poli_tujuan}. Harap bersiap di depan ruang periksa.`
            : `Giliran Anda tinggal ${sisa_antrean} antrean lagi (urutan ke-${posisi_antrean}). Harap bersiap di ruang tunggu ${current.poli_tujuan}.`;
      } else if (isFarmasiAktif) {
        pesan_notifikasi =
          current.status_penyiapan === 'Siap Diambil'
            ? `Obat untuk antrean ${current.no_antrean} sudah siap diambil di Loket Farmasi Puskesmas.`
            : `Resep digital telah diterima Apotek. Obat untuk antrean ${current.no_antrean} sedang disiapkan oleh petugas farmasi.`;
      }

      antreanAktif = {
        ...current,
        ada_resep_luar: Number(current.ada_resep_luar || 0),
        is_semua_resep_luar: Number(current.is_semua_resep_luar || 0),
        sisa_antrean,
        posisi_antrean,
        antrean_berjalan,
        estimasi_menit,
        giliran_mendekat,
        call_seq,
        called_at,
        pesan_notifikasi,
      };
    }

    return res.json({ antreanAktif, riwayat });
  } catch (error) {
    console.error('Error getStatusPasien:', error);
    return res.status(500).json({ message: 'Gagal memuat status antrean pasien.' });
  }
};

// Admin Loket: Daftar Antrean Hari Ini (FR-14 & FR-25)
const getSemuaAntrean = async (req, res) => {
  const { poli, search, tanggal } = req.query;
  try {
    await batalkanAntreanKedaluwarsa();

    let sql = `
      SELECT pd.id_pendaftaran, pd.no_antrean, pd.tanggal_kunjungan, pd.poli_tujuan,
             pd.keluhan_awal, pd.status_antrean, pd.created_at,
             p.id_pasien, p.nik, p.no_hp, p.jenis_kelamin, p.tanggal_lahir, p.alamat,
             u.nama_lengkap, u.is_verified
      FROM pendaftaran pd
      JOIN pasien p ON pd.id_pasien = p.id_pasien
      JOIN pengguna u ON p.id_pengguna = u.id_pengguna
      WHERE 1=1
    `;
    const params = [];

    if (poli && poli !== 'Semua') {
      sql += ' AND pd.poli_tujuan = ?';
      params.push(poli);
    }
    if (tanggal === 'hari-ini') {
      sql += ' AND pd.tanggal_kunjungan = ?';
      params.push(todayWib());
    } else if (isIsoDate(tanggal)) {
      sql += ' AND pd.tanggal_kunjungan = ?';
      params.push(tanggal);
    }
    const cleanSearch = typeof search === 'string' ? search.trim() : '';
    if (cleanSearch) {
      sql += ' AND (u.nama_lengkap LIKE ? OR p.nik LIKE ? OR pd.no_antrean LIKE ?)';
      const likeTerm = `%${cleanSearch}%`;
      params.push(likeTerm, likeTerm, likeTerm);
    }

    sql += `
      ORDER BY
        CASE
          WHEN pd.status_antrean = 'Dipanggil' THEN 1
          WHEN pd.status_antrean = 'Menunggu' THEN 2
          WHEN pd.status_antrean = 'Diperiksa' THEN 3
          WHEN pd.status_antrean = 'Selesai' THEN 4
          ELSE 5
        END ASC,
        pd.created_at ASC,
        pd.id_pendaftaran ASC
      LIMIT 500
    `;
    const [rows] = await pool.query(sql, params);
    return res.json(rows);
  } catch (error) {
    console.error('Error getSemuaAntrean:', error);
    return res.status(500).json({ message: 'Gagal mengambil daftar antrean loket.' });
  }
};

// FR-25: Admin Loket Memanggil Pasien & Memperbarui Status Antrean
const updateStatusAntrean = async (req, res) => {
  const { id } = req.params;
  const { status_antrean } = req.body;
  const validStatus = ['Menunggu', 'Dipanggil', 'Diperiksa', 'Batal'];

  if (!validStatus.includes(status_antrean)) {
    return res.status(400).json({ message: 'Status antrean tidak valid.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT pd.status_antrean, u.is_verified, u.nama_lengkap
       FROM pendaftaran pd
       JOIN pasien p ON pd.id_pasien = p.id_pasien
       JOIN pengguna u ON p.id_pengguna = u.id_pengguna
       WHERE pd.id_pendaftaran = ?
       FOR UPDATE`,
      [id]
    );
    if (rows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Data antrean tidak ditemukan.' });
    }
    if (['Selesai', 'Batal'].includes(rows[0].status_antrean)) {
      await conn.rollback();
      return res.status(409).json({
        message: `Antrean sudah berstatus ${rows[0].status_antrean} dan tidak dapat diubah lagi.`,
      });
    }

    if (['Dipanggil', 'Diperiksa'].includes(status_antrean) && Number(rows[0].is_verified) === 0) {
      await conn.rollback();
      return res.status(403).json({
        message: `Akun pasien ${rows[0].nama_lengkap} belum diverifikasi. Silakan verifikasi akun pada menu Role & Verifikasi Akun terlebih dahulu.`,
      });
    }

    await conn.query('UPDATE pendaftaran SET status_antrean = ? WHERE id_pendaftaran = ?', [
      status_antrean,
      id,
    ]);
    await conn.commit();

    const idNum = Number(id);
    let call_seq = 0;
    if (status_antrean === 'Dipanggil') {
      const prevCall = panggilanAktifMap.get(idNum);
      call_seq = (prevCall?.seq || 0) + 1;
      panggilanAktifMap.set(idNum, {
        seq: call_seq,
        called_at: Date.now(),
      });
    } else {
      panggilanAktifMap.delete(idNum);
    }

    return res.json({
      message: `Status antrean berhasil diperbarui menjadi ${status_antrean}.`,
      call_seq,
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('Error updateStatusAntrean:', error);
    return res.status(500).json({ message: 'Gagal memperbarui status antrean.' });
  } finally {
    conn.release();
  }
};

// FR-15: Admin Loket Mencatat atau Memperbarui Keluhan Awal Pasien
const updateKeluhanAwal = async (req, res) => {
  const { id } = req.params;
  const { keluhan_awal } = req.body;

  if (!keluhan_awal || !String(keluhan_awal).trim()) {
    return res.status(400).json({ message: 'Catatan keluhan awal tidak boleh kosong.' });
  }

  try {
    const [upd] = await pool.query('UPDATE pendaftaran SET keluhan_awal = ? WHERE id_pendaftaran = ?', [
      String(keluhan_awal).trim(),
      id,
    ]);
    if (upd.affectedRows === 0) {
      return res.status(404).json({ message: 'Data antrean tidak ditemukan.' });
    }
    return res.json({ message: 'Keluhan awal pasien berhasil diperbarui.' });
  } catch (error) {
    console.error('Error updateKeluhanAwal:', error);
    return res.status(500).json({ message: 'Gagal menyimpan pembaruan keluhan awal.' });
  }
};

// FR-14: Admin Loket Mencari Data Pasien & Riwayat Administrasi
const cariDataPasien = async (req, res) => {
  const cleanQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  try {
    const likeTerm = `%${cleanQuery}%`;
    const [pasienList] = await pool.query(
      `SELECT p.id_pasien, p.nik, p.tanggal_lahir, p.jenis_kelamin, p.no_hp, p.alamat,
              u.nama_lengkap, u.email, u.is_verified
       FROM pasien p
       JOIN pengguna u ON p.id_pengguna = u.id_pengguna
       WHERE u.nama_lengkap LIKE ? OR p.nik LIKE ?
       ORDER BY u.is_verified DESC, u.nama_lengkap ASC
       LIMIT 200`,
      [likeTerm, likeTerm]
    );
    return res.json(pasienList);
  } catch (error) {
    console.error('Error cariDataPasien:', error);
    return res.status(500).json({ message: 'Gagal mencari data pasien.' });
  }
};

// FR-13: Informasi Pelayanan Puskesmas
const getInfoPelayanan = async (req, res) => {
  return res.json({
    nama_faskes: 'Puskesmas Jatirangga',
    jam_operasional: 'Senin – Sabtu, 07.30 – 14.30 WIB',
    poliklinik: [
      { nama: 'Poli Umum', kode: 'A', jadwal: 'Setiap Hari Kerja (08.00 – 14.00)' },
      { nama: 'Poli Gigi', kode: 'B', jadwal: 'Senin, Rabu, Jumat (08.00 – 13.00)' },
      { nama: 'Poli KIA', kode: 'C', jadwal: 'Selasa, Kamis, Sabtu (08.00 – 13.00)' },
    ],
  });
};

module.exports = {
  daftarBerobat,
  getStatusPasien,
  getSemuaAntrean,
  updateStatusAntrean,
  updateKeluhanAwal,
  cariDataPasien,
  getInfoPelayanan,
};