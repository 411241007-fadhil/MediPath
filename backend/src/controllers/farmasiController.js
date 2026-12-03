const pool = require('../config/database');

const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

// FR-10: Daftar Resep Digital Masuk beserta Rincian Obat & Kunjungan
const getResepMasuk = async (req, res) => {
  try {
    const [resepRows] = await pool.query(
      `SELECT rd.id_resep, rd.tanggal_resep, rd.status_penyiapan, rd.catatan_resep_luar,
              rm.diagnosis, pd.id_pendaftaran, pd.no_antrean, pd.poli_tujuan,
              u_pasien.nama_lengkap AS nama_pasien, p.nik,
              u_dokter.nama_lengkap AS nama_dokter
       FROM resep_digital rd
       JOIN rekam_medis rm ON rd.id_rekam_medis = rm.id_rekam_medis
       JOIN pendaftaran pd ON rm.id_pendaftaran = pd.id_pendaftaran
       JOIN pasien p ON pd.id_pasien = p.id_pasien
       JOIN pengguna u_pasien ON p.id_pengguna = u_pasien.id_pengguna
       JOIN dokter d ON rm.id_dokter = d.id_dokter
       JOIN petugas_puskesmas pt ON d.id_petugas = pt.id_petugas
       JOIN pengguna u_dokter ON pt.id_pengguna = u_dokter.id_pengguna
       WHERE rd.status_penyiapan <> 'Diserahkan' OR rd.tanggal_resep >= (NOW() - INTERVAL 14 DAY)
       ORDER BY FIELD(rd.status_penyiapan, 'Sedang Disiapkan', 'Diterima', 'Siap Diambil', 'Tidak Dapat Dipenuhi Sepenuhnya', 'Diserahkan'),
                rd.tanggal_resep DESC`
    );

    // Satu query untuk seluruh rincian obat (bukan satu query per resep)
    const idResepList = resepRows.map((r) => r.id_resep);
    const itemsPerResep = new Map();
    if (idResepList.length > 0) {
      const [details] = await pool.query(
        `SELECT dr.id_resep, dr.id_detail, dr.id_obat, dr.jumlah, dr.jumlah_diserahkan, dr.aturan_pakai, dr.is_resep_luar,
                o.nama_obat, o.stok_tersedia, o.satuan
         FROM detail_resep dr
         JOIN obat o ON dr.id_obat = o.id_obat
         WHERE dr.id_resep IN (?)
         ORDER BY dr.id_detail ASC`,
        [idResepList]
      );
      for (const d of details) {
        d.is_resep_luar = toBool(d.is_resep_luar) ? 1 : 0;
        let list = itemsPerResep.get(d.id_resep);
        if (!list) {
          list = [];
          itemsPerResep.set(d.id_resep, list);
        }
        list.push(d);
      }
    }
    for (const resep of resepRows) {
      resep.items = itemsPerResep.get(resep.id_resep) || [];
    }

    return res.json(resepRows);
  } catch (error) {
    console.error('Error getResepMasuk:', error);
    return res.status(500).json({ message: 'Gagal memuat daftar resep masuk apotek.' });
  }
};

// FR-11: Pembaruan Status Penyiapan Obat (Sebelum Diserahkan)
const updateStatusPenyiapan = async (req, res) => {
  const { id } = req.params;
  const { status_penyiapan } = req.body;
  const allowed = ['Diterima', 'Sedang Disiapkan', 'Siap Diambil', 'Tidak Dapat Dipenuhi Sepenuhnya'];

  if (!allowed.includes(status_penyiapan)) {
    return res.status(400).json({
      message: 'Gunakan tombol Diserahkan untuk mengonfirmasi penyerahan obat ke pasien.',
    });
  }

  try {
    // Resep yang sudah diserahkan bersifat final: stok sudah dikurangi, status tidak boleh mundur.
    const [upd] = await pool.query(
      "UPDATE resep_digital SET status_penyiapan = ?, id_apoteker = ? WHERE id_resep = ? AND status_penyiapan <> 'Diserahkan'",
      [status_penyiapan, req.user.id_apoteker, id]
    );
    if (upd.affectedRows === 0) {
      const [cek] = await pool.query('SELECT status_penyiapan FROM resep_digital WHERE id_resep = ?', [id]);
      if (cek.length === 0) return res.status(404).json({ message: 'Data resep tidak ditemukan.' });
      return res.status(409).json({
        message: 'Obat pada resep ini sudah diserahkan, statusnya tidak dapat diubah lagi.',
      });
    }
    return res.json({ message: `Status penyiapan resep diperbarui menjadi "${status_penyiapan}".` });
  } catch (error) {
    console.error('Error updateStatusPenyiapan:', error);
    return res.status(500).json({ message: 'Gagal memperbarui status penyiapan obat.' });
  }
};

// FR-22 & TC-06: Konfirmasi Obat Telah Diserahkan & Kurangi Stok Otomatis (Transaksi ACID)
const konfirmasiPenyerahanObat = async (req, res) => {
  const { id } = req.params;
  const id_apoteker = req.user.id_apoteker;

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [resepRows] = await conn.query(
      'SELECT status_penyiapan FROM resep_digital WHERE id_resep = ? FOR UPDATE',
      [id]
    );
    if (resepRows.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Data resep tidak ditemukan.' });
    }
    if (resepRows[0].status_penyiapan === 'Diserahkan') {
      await conn.rollback();
      return res.status(409).json({ message: 'Obat pada resep ini sudah dikonfirmasi diserahkan sebelumnya.' });
    }

    const [details] = await conn.query(
      'SELECT id_detail, id_obat, jumlah, jumlah_diserahkan, is_resep_luar FROM detail_resep WHERE id_resep = ? ORDER BY id_detail ASC',
      [id]
    );

    const internalItems = details.filter((item) => !toBool(item.is_resep_luar));
    const hanyaResepLuar = details.length > 0 && internalItems.length === 0;

    // Obat puskesmas harus lebih dulu ditandai "Siap Diambil"; salinan resep luar boleh langsung diserahkan.
    if (!hanyaResepLuar && !['Siap Diambil', 'Tidak Dapat Dipenuhi Sepenuhnya'].includes(resepRows[0].status_penyiapan)) {
      await conn.rollback();
      return res.status(409).json({
        message: 'Tandai resep "Siap Diambil" terlebih dahulu sebelum obat diserahkan kepada pasien.',
      });
    }

    if (internalItems.length > 0) {
      const kebutuhanPerObat = new Map();
      const rencanaSerah = [];

      for (const item of internalItems) {
        const qtySerah =
          Number(item.jumlah_diserahkan) > 0 ? Number(item.jumlah_diserahkan) : Number(item.jumlah);
        if (!Number.isInteger(qtySerah) || qtySerah < 1) {
          await conn.rollback();
          return res.status(400).json({ message: 'Jumlah obat pada resep tidak valid.' });
        }
        const idObat = Number(item.id_obat);
        kebutuhanPerObat.set(idObat, (kebutuhanPerObat.get(idObat) || 0) + qtySerah);
        rencanaSerah.push({ id_detail: item.id_detail, id_obat: idObat, qtySerah });
      }

      // Kunci seluruh baris obat yang terlibat dalam satu query terurut ID menaik untuk mencegah deadlock
      const sortedObatIds = [...kebutuhanPerObat.keys()].sort((a, b) => a - b);
      const [obatRows] = await conn.query(
        'SELECT id_obat, nama_obat, stok_tersedia FROM obat WHERE id_obat IN (?) ORDER BY id_obat ASC FOR UPDATE',
        [sortedObatIds]
      );

      const obatMap = new Map(obatRows.map((o) => [Number(o.id_obat), o]));
      for (const idObat of sortedObatIds) {
        const obat = obatMap.get(idObat);
        if (!obat) {
          await conn.rollback();
          return res.status(404).json({ message: 'Data obat pada resep tidak ditemukan di inventaris.' });
        }
        const totalQty = kebutuhanPerObat.get(idObat);
        if (Number(obat.stok_tersedia) < totalQty) {
          await conn.rollback();
          return res.status(400).json({
            message: `Stok fisik ${obat.nama_obat} tidak mencukupi (${obat.stok_tersedia} tersisa) untuk diserahkan sebanyak ${totalQty}.`,
          });
        }
      }

      for (const idObat of sortedObatIds) {
        await conn.query('UPDATE obat SET stok_tersedia = stok_tersedia - ? WHERE id_obat = ?', [
          kebutuhanPerObat.get(idObat),
          idObat,
        ]);
      }

      for (const item of rencanaSerah) {
        await conn.query('UPDATE detail_resep SET jumlah_diserahkan = ? WHERE id_detail = ?', [
          item.qtySerah,
          item.id_detail,
        ]);
      }
    }

    await conn.query(
      "UPDATE resep_digital SET status_penyiapan = 'Diserahkan', id_apoteker = ? WHERE id_resep = ?",
      [id_apoteker, id]
    );

    await conn.commit();
    return res.json({
      message: hanyaResepLuar
        ? 'Salinan resep luar dikonfirmasi telah diserahkan kepada pasien.'
        : 'Penyerahan obat dikonfirmasi. Stok obat telah dikurangi otomatis dan status pasien diperbarui menjadi Diserahkan.',
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    console.error('Error konfirmasiPenyerahanObat:', error);
    return res.status(500).json({ message: 'Gagal memproses konfirmasi penyerahan obat.' });
  } finally {
    conn.release();
  }
};

// FR-18 & FR-26: Kelola Stok Obat & Peringatan Batas Minimum
const getInventarisObat = async (req, res) => {
  try {
    const [obatList] = await pool.query(
      `SELECT id_obat, nama_obat, jenis_obat, stok_tersedia, stok_minimum, satuan, poli, updated_at,
              (stok_tersedia <= stok_minimum) AS is_stok_minimum
       FROM obat
       ORDER BY nama_obat ASC`
    );
    const stokMinimumAlert = obatList.filter((item) => Number(item.stok_tersedia) <= Number(item.stok_minimum));
    return res.json({ obatList, stokMinimumAlert });
  } catch (error) {
    console.error('Error getInventarisObat:', error);
    return res.status(500).json({ message: 'Gagal memuat data inventaris obat.' });
  }
};

// FR-18: Tambah Obat Baru atau Perbarui Jumlah Stok
const updateStokObat = async (req, res) => {
  const { id } = req.params;
  const { stok_tersedia, stok_minimum } = req.body;

  if (stok_tersedia === undefined || !Number.isInteger(Number(stok_tersedia)) || Number(stok_tersedia) < 0) {
    return res.status(400).json({ message: 'Jumlah stok harus bilangan bulat dan tidak boleh negatif.' });
  }
  if (stok_minimum !== undefined && (!Number.isInteger(Number(stok_minimum)) || Number(stok_minimum) < 0)) {
    return res.status(400).json({ message: 'Stok minimum harus bilangan bulat dan tidak boleh negatif.' });
  }

  try {
    const [upd] = await pool.query(
      'UPDATE obat SET stok_tersedia = ?, stok_minimum = COALESCE(?, stok_minimum) WHERE id_obat = ?',
      [Number(stok_tersedia), stok_minimum !== undefined ? Number(stok_minimum) : null, id]
    );
    if (upd.affectedRows === 0) {
      return res.status(404).json({ message: 'Data obat tidak ditemukan.' });
    }
    return res.json({ message: 'Jumlah stok obat berhasil diperbarui di basis data.' });
  } catch (error) {
    console.error('Error updateStokObat:', error);
    return res.status(500).json({ message: 'Gagal memperbarui stok obat.' });
  }
};

const tambahObatBaru = async (req, res) => {
  const { nama_obat, jenis_obat, stok_tersedia, stok_minimum, satuan, poli } = req.body;
  const poliObat = String(poli || '').trim();
  if (!['Poli Umum', 'Poli Gigi', 'Poli KIA'].includes(poliObat)) {
    return res.status(400).json({
      message: 'Poliklinik tujuan obat wajib dipilih (Poli Umum, Poli Gigi, atau Poli KIA).',
    });
  }

  const namaBersih = String(nama_obat || '').trim();
  const jenisBersih = String(jenis_obat || '').trim();
  const satuanBersih = String(satuan || '').trim();

  if (!namaBersih || !jenisBersih || stok_tersedia === undefined || !satuanBersih) {
    return res.status(400).json({ message: 'Nama obat, jenis, stok awal, dan satuan wajib diisi.' });
  }

  if (!Number.isInteger(Number(stok_tersedia)) || Number(stok_tersedia) < 0) {
    return res.status(400).json({ message: 'Stok awal harus bilangan bulat dan tidak boleh negatif.' });
  }

  const hasCustomMin = stok_minimum !== undefined && stok_minimum !== null && String(stok_minimum).trim() !== '';
  if (hasCustomMin && (!Number.isInteger(Number(stok_minimum)) || Number(stok_minimum) < 0)) {
    return res.status(400).json({ message: 'Stok minimum harus bilangan bulat dan tidak boleh negatif.' });
  }
  const nilaiStokMin = hasCustomMin ? Number(stok_minimum) : 10;

  try {
    const [dupe] = await pool.query('SELECT id_obat FROM obat WHERE nama_obat = ? LIMIT 1', [namaBersih]);
    if (dupe.length > 0) {
      return res.status(409).json({ message: 'Obat dengan nama tersebut sudah ada di inventaris. Ubah stoknya saja.' });
    }
    await pool.query(
      'INSERT INTO obat (nama_obat, jenis_obat, stok_tersedia, stok_minimum, satuan, poli) VALUES (?, ?, ?, ?, ?, ?)',
      [namaBersih, jenisBersih, Number(stok_tersedia), nilaiStokMin, satuanBersih, poliObat]
    );
    return res.status(201).json({ message: 'Data obat baru berhasil ditambahkan ke inventaris.' });
  } catch (error) {
    console.error('Error tambahObatBaru:', error);
    return res.status(500).json({ message: 'Gagal menambahkan obat baru.' });
  }
};

module.exports = {
  getResepMasuk,
  updateStatusPenyiapan,
  konfirmasiPenyerahanObat,
  getInventarisObat,
  updateStokObat,
  tambahObatBaru,
};