// indeks.js (cakupan query Poliklinik, Admin/Loket Semua Poli, dan Apoteker)
const pool = require('./database');

const DAFTAR_INDEKS = [
  ['pendaftaran', 'idx_pendaftaran_poli_tgl_status', '(poli_tujuan, tanggal_kunjungan, status_antrean)'],
  ['pendaftaran', 'idx_pendaftaran_tgl_status', '(tanggal_kunjungan, status_antrean)'],
  ['pendaftaran', 'idx_pendaftaran_pasien_tgl', '(id_pasien, tanggal_kunjungan)'],
  ['pendaftaran', 'idx_pendaftaran_pasien_tgl_id', '(id_pasien, tanggal_kunjungan, id_pendaftaran)'],
  ['rekam_medis', 'idx_rekam_medis_pendaftaran', '(id_pendaftaran)'],
  ['resep_digital', 'idx_resep_rekam_medis', '(id_rekam_medis)'],
  ['resep_digital', 'idx_resep_status', '(status_penyiapan)'],
  ['resep_digital', 'idx_resep_status_id', '(status_penyiapan, id_resep)'],
  ['resep_digital', 'idx_resep_tanggal', '(tanggal_resep)'],
  ['detail_resep', 'idx_detail_resep_resep', '(id_resep)'],
  ['detail_resep', 'idx_detail_resep_resep_luar', '(id_resep, is_resep_luar)'],
  ['obat', 'idx_obat_poli_nama', '(poli, nama_obat)'],
  ['obat', 'idx_obat_nama', '(nama_obat)'],
];

const pastikanIndeks = async () => {
  try {
    const [existingRows] = await pool.query(
      `SELECT DISTINCT table_name, index_name
       FROM information_schema.statistics
       WHERE table_schema = DATABASE()`
    );

    const existingSet = new Set(
      existingRows.map((row) => {
        const tbl = row.table_name || row.TABLE_NAME;
        const idx = row.index_name || row.INDEX_NAME;
        return `${tbl}:${idx}`;
      })
    );

    for (const [tabel, nama, kolom] of DAFTAR_INDEKS) {
      if (existingSet.has(`${tabel}:${nama}`)) continue;
      try {
        await pool.query(`CREATE INDEX ${nama} ON ${tabel} ${kolom}`);
      } catch (err) {
        console.warn(`Indeks ${nama} dilewati: ${err.message}`);
      }
    }
  } catch (err) {
    console.warn(`Pemeriksaan indeks dilewati: ${err.message}`);
  }
};

module.exports = { pastikanIndeks };