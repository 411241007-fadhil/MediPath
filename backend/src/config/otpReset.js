const pool = require('./database');

async function pastikanTabelOtpReset() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS otp_reset_password (
      id_otp INT AUTO_INCREMENT PRIMARY KEY,
      id_pengguna INT NOT NULL,
      kode_hash VARCHAR(64) NOT NULL,
      percobaan INT NOT NULL DEFAULT 0,
      kadaluarsa_pada DATETIME NOT NULL,
      sudah_dipakai TINYINT(1) NOT NULL DEFAULT 0,
      dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_otp_pengguna_aktif (id_pengguna, sudah_dipakai, kadaluarsa_pada)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
}

module.exports = { pastikanTabelOtpReset };