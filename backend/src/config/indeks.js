// indeks.js (dengan tambahan cakupan query Admin/Loket Semua Poli & Apoteker)
const pool = require('./database');

const DAFTAR_INDEKS = [
  ['pendaftaran', 'idx_pendaftaran_poli_tgl_status', '(poli_tujuan, tanggal_kunjungan, status_antrean)'],
  ['pendaftaran', 'idx_pendaftaran_tgl_status', '(tanggal_kunjungan, status_antrean)'],
  ['pendaftaran', 'idx_pendaftaran_pasien_tgl', '(id_pasien, tanggal_kunjungan)'],
  ['rekam_medis', 'idx_rekam_medis_pendaftaran', '(id_pendaftaran)'],
  ['resep_digital', 'idx_resep_rekam_medis', '(id_rekam_medis)'],
  ['resep_digital', 'idx_resep_status', '(status_penyiapan)'],
  ['detail_resep', 'idx_detail_resep_resep', '(id_resep)'],
];

const pastikanIndeks = async () => {
  for (const [tabel, nama, kolom] of DAFTAR_INDEKS) {
    try {
      const [ada] = await pool.query(
        `SELECT 1 FROM information_schema.statistics
         WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1`,
        [tabel, nama]
      );
      if (ada.length === 0) await pool.query(`CREATE INDEX ${nama} ON ${tabel} ${kolom}`);
    } catch (err) {
      console.warn(`Indeks ${nama} dilewati: ${err.message}`);
    }
  }
};

module.exports = { pastikanIndeks };