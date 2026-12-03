const pool = require('../config/database');

const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

// FR-19: Tampilkan Informasi Stok Obat Terkini Khusus Poli Dokter
const getStokObatDokter = async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id_obat, nama_obat, jenis_obat, stok_tersedia, stok_minimum, satuan, poli, updated_at
       FROM obat WHERE poli = ? ORDER BY nama_obat ASC`,
      [req.user.poli || 'Poli Umum']
    );
    return res.json(rows);
  } catch (error) {
    console.error('Error getStokObatDokter:', error);
    return res.status(500).json({ message: 'Gagal memuat informasi ketersediaan stok obat.' });
  }
};

// FR-08, FR-09, FR-20, FR-21 & NFR-05: Simpan & Kirim Resep Digital dengan Validasi Stok & Poli Ketat
const kirimResepDigital = async (req, res) => {
  const { id_rekam_medis, items, catatan_resep_luar } = req.body;
  const poliDokter = req.user.poli || 'Poli Umum';

  if (!id_rekam_medis) {
    return res.status(400).json({
      message: 'Simpan catatan pemeriksaan dan diagnosis terlebih dahulu sebelum membuat resep.',
    });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      message: 'Tambahkan minimal satu jenis obat ke dalam resep digital.',
    });
  }

  // Validasi item: obat wajib ada, jumlah bilangan bulat >= 1, aturan pakai terisi.
  const totalPerObat = new Map();
  const uniqueObatSet = new Set();

  for (const item of items) {
    const idObat = Number(item?.id_obat);
    const qty = Number(item?.jumlah);
    if (!item || !Number.isInteger(idObat) || idObat < 1 || !Number.isInteger(qty) || qty < 1) {
      return res.status(400).json({
        message: 'Jumlah obat pada resep harus berupa bilangan bulat minimal 1.',
      });
    }
    if (!item.aturan_pakai || !String(item.aturan_pakai).trim()) {
      return res.status(400).json({ message: 'Aturan pakai wajib diisi untuk setiap obat.' });
    }
    uniqueObatSet.add(idObat);
    if (!toBool(item.is_resep_luar)) {
      totalPerObat.set(idObat, (totalPerObat.get(idObat) || 0) + qty);
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Rekam medis harus ada dan milik poli dokter yang mengirim resep
    const [rmRows] = await conn.query(
      `SELECT rm.id_rekam_medis, rm.id_pendaftaran, pd.poli_tujuan
       FROM rekam_medis rm JOIN pendaftaran pd ON rm.id_pendaftaran = pd.id_pendaftaran
       WHERE rm.id_rekam_medis = ? FOR UPDATE`,
      [id_rekam_medis]
    );
    if (rmRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Rekam medis tidak ditemukan.' });
    }
    if (rmRows[0].poli_tujuan !== poliDokter) {
      await conn.rollback();
      return res.status(403).json({ message: 'Pasien ini terdaftar di poliklinik lain, bukan poli Anda.' });
    }

    // NFR-05 & FR-20: Periksa ulang seluruh obat resep dalam satu query terkunci terurut ID menaik
    const sortedObatIds = [...uniqueObatSet].sort((a, b) => a - b);
    const [obatRows] = await conn.query(
      'SELECT id_obat, nama_obat, stok_tersedia, satuan, poli FROM obat WHERE id_obat IN (?) ORDER BY id_obat ASC FOR UPDATE',
      [sortedObatIds]
    );

    const obatMap = new Map(obatRows.map((o) => [Number(o.id_obat), o]));
    for (const idObat of sortedObatIds) {
      const obat = obatMap.get(idObat);
      if (!obat) {
        await conn.rollback();
        return res.status(404).json({ message: 'Data obat tidak ditemukan dalam sistem.' });
      }
      if (!obat.poli || obat.poli !== poliDokter) {
        await conn.rollback();
        return res.status(400).json({
          message: obat.poli
            ? `${obat.nama_obat} adalah obat khusus ${obat.poli} dan tidak dapat diresepkan dari poli Anda.`
            : `${obat.nama_obat} belum memiliki penetapan poliklinik dan tidak dapat diresepkan.`,
        });
      }
    }

    const stokWarnings = [];
    for (const [idObat, totalDiminta] of totalPerObat.entries()) {
      const obat = obatMap.get(idObat);
      if (totalDiminta > Number(obat.stok_tersedia)) {
        stokWarnings.push(
          `${obat.nama_obat}: diminta ${totalDiminta} ${obat.satuan}, stok tersedia hanya ${obat.stok_tersedia} ${obat.satuan}`
        );
      }
    }

    // TC-05 & FR-21: Jika stok kurang dan belum ditandai sebagai Resep Luar, tahan pengiriman & beri peringatan
    if (stokWarnings.length > 0) {
      await conn.rollback();
      return res.status(400).json({
        code: 'STOK_TIDAK_MENCUKUPI',
        message: 'Peringatan: Stok obat di apotek kosong atau tidak mencukupi jumlah resep.',
        details: stokWarnings,
      });
    }

    // Cek apakah resep untuk rekam medis ini sudah pernah dikirim (NFR-06)
    const [cekResep] = await conn.query(
      'SELECT id_resep FROM resep_digital WHERE id_rekam_medis = ?',
      [id_rekam_medis]
    );
    if (cekResep.length > 0) {
      await conn.rollback();
      return res.status(409).json({
        message: 'Resep digital untuk kunjungan ini sudah dikirim ke apotek.',
      });
    }

    const [resepRes] = await conn.query(
      `INSERT INTO resep_digital (id_rekam_medis, status_penyiapan, catatan_resep_luar)
       VALUES (?, 'Sedang Disiapkan', ?)`,
      [id_rekam_medis, catatan_resep_luar ? String(catatan_resep_luar).trim() : null]
    );
    const id_resep = resepRes.insertId;

    const detailValues = items.map((item) => {
      const qty = Number(item.jumlah);
      const isLuar = toBool(item.is_resep_luar);
      return [
        id_resep,
        Number(item.id_obat),
        qty,
        isLuar ? 0 : qty,
        String(item.aturan_pakai).trim(),
        isLuar ? 1 : 0,
      ];
    });

    await conn.query(
      `INSERT INTO detail_resep (id_resep, id_obat, jumlah, jumlah_diserahkan, aturan_pakai, is_resep_luar)
       VALUES ?`,
      [detailValues]
    );

    await conn.query("UPDATE pendaftaran SET status_antrean = 'Selesai' WHERE id_pendaftaran = ?", [
      rmRows[0].id_pendaftaran,
    ]);

    await conn.commit();
    const isSemuaResepLuar = items.every((item) => toBool(item.is_resep_luar));
    return res.status(201).json({
      message: isSemuaResepLuar
        ? 'Resep luar berhasil dicatat dan salinan resep diteruskan ke Apotek.'
        : 'Resep digital berhasil dikirim ke Apotek dengan status Sedang Disiapkan.',
      id_resep,
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ message: 'Resep digital untuk kunjungan ini sudah dikirim ke apotek.' });
    }
    console.error('Error kirimResepDigital:', error);
    return res.status(500).json({
      message: 'Gagal mengirim resep digital ke apotek. Silakan coba kembali.',
    });
  } finally {
    conn.release();
  }
};

module.exports = { getStokObatDokter, kirimResepDigital };