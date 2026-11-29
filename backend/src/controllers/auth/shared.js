const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../../config/database');
const { catatLogAkun } = require('../../config/logAkun');
const { todayWib, isIsoDate: isKalenderNyata } = require('../../utils/tanggal');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET belum diisi di file backend/.env.');
}

const POLI_VALID = ['Poli Umum', 'Poli Gigi', 'Poli KIA'];
const JK_VALID = ['Laki-laki', 'Perempuan'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const batasUsia17Wib = () => {
  const [y, m, d] = todayWib().split('-').map(Number);
  const dt = new Date(Date.UTC(y - 17, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) {
    return `${y - 17}-${String(m).padStart(2, '0')}-28`;
  }
  return dt.toISOString().slice(0, 10);
};

// Tanggal lahir: kalender nyata, usia minimal 17 tahun, tidak sebelum 1900.
const isTanggalLahirValid = (v) => isKalenderNyata(v) && v >= '1900-01-01' && v <= batasUsia17Wib();
const isNoHpValid = (v) => /^(\+?62|0)[0-9]{8,13}$/.test(String(v || '').replace(/[\s-]/g, ''));
// Kolom petugas_puskesmas.jabatan di database berupa ENUM('admin_loket','dokter','apoteker').
const jabatanEnum = (label) =>
  /dokter/i.test(label) ? 'dokter' : /apoteker/i.test(label) ? 'apoteker' : 'admin_loket';

module.exports = {
  bcrypt, jwt, db, JWT_SECRET, catatLogAkun, todayWib, isKalenderNyata,
  POLI_VALID, JK_VALID, EMAIL_RE, isTanggalLahirValid, isNoHpValid, jabatanEnum,
};