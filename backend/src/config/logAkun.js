// Log audit sederhana untuk perubahan akun (role, verifikasi, pembuatan akun petugas).
// Nama pelaku/target disalin ke baris log agar tetap terbaca walau akunnya kelak dihapus.
const pool = require('./database');

async function pastikanTabelLogAkun() {
  try {
    await pool.query(`CREATE TABLE IF NOT EXISTS log_akun (
      id_log INT AUTO_INCREMENT PRIMARY KEY,
      waktu TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      id_pelaku INT NULL,
      nama_pelaku VARCHAR(100) NULL,
      id_target INT NULL,
      nama_target VARCHAR(100) NULL,
      aksi VARCHAR(30) NOT NULL,
      detail VARCHAR(255) NULL,
      INDEX idx_log_waktu (waktu)
    )`);
  } catch (err) {
    console.error('Peringatan pastikanTabelLogAkun:', err.message);
  }
}

// `db` boleh berupa koneksi transaksi agar log ikut commit/rollback bersama perubahannya.
async function catatLogAkun(db, pelaku, target, aksi, detail) {
  await db.query(
    'INSERT INTO log_akun (id_pelaku, nama_pelaku, id_target, nama_target, aksi, detail) VALUES (?, ?, ?, ?, ?, ?)',
    [
      pelaku?.id_pengguna ?? null,
      pelaku?.nama_lengkap ?? null,
      target?.id_pengguna ?? null,
      target?.nama_lengkap ?? null,
      aksi,
      detail ? String(detail).slice(0, 255) : null,
    ]
  );
}

module.exports = { pastikanTabelLogAkun, catatLogAkun };
