const jwt = require('jsonwebtoken');
const pool = require('../config/database');

// Token hanya dipakai untuk mengenali akun. Peran, status verifikasi, poli, dan id profil
// dibaca ulang dari database di setiap permintaan, sehingga perubahan peran/poli oleh Admin
// berlaku seketika dan akun yang sudah dihapus tidak bisa lagi memakai token lama.
const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      message: 'Akses ditolak. Silakan masuk ke akun Anda terlebih dahulu.',
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      message: 'Akses ditolak. Silakan masuk ke akun Anda terlebih dahulu.',
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      message: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
    });
  }

  if (!decoded || !decoded.id_pengguna) {
    return res.status(401).json({
      message: 'Token sesi tidak valid. Silakan masuk kembali.',
    });
  }

  try {
    const [rows] = await pool.query(
      `SELECT u.id_pengguna, u.username, u.email, u.nama_lengkap, u.role, u.is_verified,
              p.id_pasien, pt.id_petugas, d.id_dokter, d.poli, a.id_apoteker
       FROM pengguna u
       LEFT JOIN pasien p ON p.id_pengguna = u.id_pengguna
       LEFT JOIN petugas_puskesmas pt ON pt.id_pengguna = u.id_pengguna
       LEFT JOIN dokter d ON d.id_petugas = pt.id_petugas
       LEFT JOIN apoteker a ON a.id_petugas = pt.id_petugas
       WHERE u.id_pengguna = ?
       LIMIT 1`,
      [decoded.id_pengguna]
    );
    if (rows.length === 0) {
      return res.status(401).json({
        message: 'Akun tidak ditemukan atau sudah dihapus. Silakan masuk kembali.',
      });
    }
    const akun = rows[0];
    req.user = {
      ...decoded,
      ...akun,
      is_verified: Number(akun.is_verified),
      id_pasien: akun.id_pasien || null,
      id_petugas: akun.id_petugas || null,
      id_dokter: akun.id_dokter || null,
      id_apoteker: akun.id_apoteker || null,
      poli: akun.poli || null,
    };
    return next();
  } catch (error) {
    console.error('Error verifyToken:', error);
    return res.status(500).json({ message: 'Gagal memverifikasi sesi. Silakan coba lagi.' });
  }
};

const authorizeRoles = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        message: 'Akses ditolak. Peran akun Anda tidak berwenang mengakses fitur ini.',
      });
    }
    next();
  };
};

module.exports = { verifyToken, authorizeRoles };