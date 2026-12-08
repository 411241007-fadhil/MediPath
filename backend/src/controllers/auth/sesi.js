// Registrasi pasien, login, dan pemulihan kata sandi via OTP email.
const crypto = require('crypto');
const {
  bcrypt,
  jwt,
  db,
  JWT_SECRET,
  JK_VALID,
  EMAIL_RE,
  isTanggalLahirValid,
  isNoHpValid,
} = require('./shared');
const { kirimOtpResetPassword } = require('../../utils/mailer');

// Pembatas percobaan login (di memori): maks. 10 kegagalan per 10 menit per akun+IP.
const LOGIN_MAX_GAGAL = 10;
const LOGIN_JENDELA_MS = 10 * 60 * 1000;
const percobaanLogin = new Map();
let terakhirBersihLogin = 0;

const kunciLogin = (req, id) => `${req.ip}|${String(id).toLowerCase()}`;

const bersihkanLoginKedaluwarsa = (sekarang) => {
  if (percobaanLogin.size === 0 || sekarang - terakhirBersihLogin < LOGIN_JENDELA_MS) return;
  terakhirBersihLogin = sekarang;
  for (const [k, v] of percobaanLogin) {
    if (sekarang - v.mulai > LOGIN_JENDELA_MS) percobaanLogin.delete(k);
  }
};

const sudahTerkunci = (kunci) => {
  const c = percobaanLogin.get(kunci);
  if (!c) return false;
  if (Date.now() - c.mulai > LOGIN_JENDELA_MS) {
    percobaanLogin.delete(kunci);
    return false;
  }
  return c.jumlah >= LOGIN_MAX_GAGAL;
};

const catatGagal = (kunci) => {
  const sekarang = Date.now();
  bersihkanLoginKedaluwarsa(sekarang);
  if (percobaanLogin.size > 5000) {
    for (const [k, v] of percobaanLogin) {
      if (sekarang - v.mulai > LOGIN_JENDELA_MS) percobaanLogin.delete(k);
    }
  }
  const c = percobaanLogin.get(kunci);
  if (!c || sekarang - c.mulai > LOGIN_JENDELA_MS) {
    percobaanLogin.set(kunci, { jumlah: 1, mulai: sekarang });
  } else {
    c.jumlah += 1;
  }
};

function getAlamatError(rawAlamat) {
  const teks = typeof rawAlamat === 'string' ? rawAlamat.trim() : '';
  if (!teks) {
    return 'Alamat domisili wajib diisi lengkap.';
  }
  if (teks.length < 10) {
    return 'Alamat domisili terlalu singkat (minimal 10 karakter).';
  }
  if (!/[a-zA-ZÀ-ÿ]{3,}/.test(teks) || /(.)\1{4,}/.test(teks)) {
    return 'Alamat domisili tidak valid. Tuliskan nama jalan, RT/RW, kelurahan, atau kecamatan dengan benar.';
  }
  if (teks.split(/\s+/).filter(Boolean).length < 2) {
    return 'Alamat domisili belum lengkap. Sertakan minimal nama jalan/lingkungan dan kelurahan atau kecamatan.';
  }
  return '';
}

function hashKodeOtp(otp) {
  return crypto.createHash('sha256').update(String(otp)).digest('hex');
}

function samarkanEmail(email) {
  const [lokal = '', domain = ''] = String(email || '').split('@');
  if (!domain) return email;
  if (lokal.length <= 2) return `${lokal[0] || '*'}***@${domain}`;
  return `${lokal.slice(0, 2)}***${lokal.slice(-1)}@${domain}`;
}

// Registrasi Akun Pasien Mandiri (Status awal is_verified = 0 untuk diverifikasi Admin Loket)
exports.register = async (req, res) => {
  const {
    nik,
    username,
    nama_lengkap,
    tanggal_lahir,
    jenis_kelamin,
    no_hp,
    email,
    password,
    alamat,
  } = req.body;

  if (!nik || !/^\d{16}$/.test(nik)) {
    return res.status(400).json({
      field: 'nik',
      message: 'NIK wajib terdiri dari tepat 16 digit angka sesuai KTP.',
    });
  }

  const cleanUsername = (username || '').trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(cleanUsername)) {
    return res.status(400).json({
      field: 'username',
      message: 'Username wajib 3–30 karakter (huruf kecil, angka, titik, atau garis bawah tanpa spasi).',
    });
  }

  if (!nama_lengkap?.trim() || !tanggal_lahir || !jenis_kelamin || !no_hp || !email || !password) {
    return res.status(400).json({ message: 'Seluruh kolom wajib harus diisi.' });
  }
  if (!isTanggalLahirValid(tanggal_lahir)) {
    return res.status(400).json({
      field: 'tanggal_lahir',
      message: 'Usia pendaftar minimal 17 tahun sesuai kepemilikan KTP.',
    });
  }
  if (!JK_VALID.includes(jenis_kelamin)) {
    return res.status(400).json({ field: 'jenis_kelamin', message: 'Pilih jenis kelamin yang tersedia.' });
  }
  if (!isNoHpValid(no_hp)) {
    return res.status(400).json({
      field: 'no_hp',
      message: 'Nomor telepon tidak valid. Contoh: 081234567890.',
    });
  }
  const cleanEmail = String(email).trim();
  if (!EMAIL_RE.test(cleanEmail)) {
    return res.status(400).json({ field: 'email', message: 'Format alamat email tidak valid.' });
  }

  const alamatError = getAlamatError(alamat);
  if (alamatError) {
    return res.status(400).json({ field: 'alamat', message: alamatError });
  }

  if (typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({
      field: 'password',
      message: 'Kata sandi minimal terdiri dari 6 karakter.',
    });
  }
  if (password.length > 72) {
    return res.status(400).json({
      field: 'password',
      message: 'Kata sandi maksimal 72 karakter.',
    });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [[cekNik], [cekUsername], [cekEmail]] = await Promise.all([
      conn.query('SELECT id_pasien FROM pasien WHERE nik = ? LIMIT 1', [nik]),
      conn.query('SELECT id_pengguna FROM pengguna WHERE username = ? LIMIT 1', [cleanUsername]),
      conn.query('SELECT id_pengguna FROM pengguna WHERE email = ? LIMIT 1', [cleanEmail]),
    ]);

    if (cekNik.length > 0) {
      await conn.rollback();
      return res.status(400).json({ field: 'nik', message: 'NIK sudah terdaftar pada sistem.' });
    }
    if (cekUsername.length > 0) {
      await conn.rollback();
      return res.status(400).json({
        field: 'username',
        message: 'Username sudah digunakan. Silakan pilih username lain.',
      });
    }
    if (cekEmail.length > 0) {
      await conn.rollback();
      return res.status(400).json({ field: 'email', message: 'Alamat email sudah terdaftar.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [userResult] = await conn.query(
      'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 0)',
      [cleanUsername, cleanEmail, hashedPassword, nama_lengkap.trim(), 'pasien']
    );

    await conn.query(
      `INSERT INTO pasien (id_pengguna, nik, tanggal_lahir, jenis_kelamin, no_hp, alamat)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userResult.insertId, nik, tanggal_lahir, jenis_kelamin, no_hp.trim(), alamat.trim()]
    );

    await conn.commit();
    return res.status(201).json({
      message: 'Registrasi akun pasien berhasil. Silakan masuk dan lengkapi pendaftaran berobat.',
    });
  } catch (err) {
    await conn.rollback().catch(() => {});
    if (err.code === 'ER_DUP_ENTRY') {
      const field = /nik/i.test(err.message) ? 'nik' : /email/i.test(err.message) ? 'email' : 'username';
      return res.status(400).json({ field, message: 'Data sudah terdaftar pada sistem. Periksa NIK, username, dan email Anda.' });
    }
    console.error('Error register:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan server saat mendaftarkan akun.' });
  } finally {
    conn.release();
  }
};

// Login Semua Aktor via Email, Username, atau NIK
exports.login = async (req, res) => {
  const { identifier, password } = req.body;
  if (!identifier || !password || typeof identifier !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ message: 'Email/Username/NIK dan kata sandi wajib diisi.' });
  }

  try {
    const cleanId = identifier.trim();
    if (!cleanId) {
      return res.status(400).json({ message: 'Email/Username/NIK dan kata sandi wajib diisi.' });
    }

    const kunci = kunciLogin(req, cleanId);
    if (sudahTerkunci(kunci)) {
      return res.status(429).json({
        message: 'Terlalu banyak percobaan masuk yang gagal. Silakan coba lagi dalam beberapa menit.',
      });
    }

    const baseSelect = `
      SELECT u.id_pengguna, u.username, u.email, u.password, u.nama_lengkap, u.role, u.is_verified,
             p.id_pasien, p.nik, pt.id_petugas, d.id_dokter, d.poli, a.id_apoteker
      FROM pengguna u
      LEFT JOIN pasien p ON p.id_pengguna = u.id_pengguna
      LEFT JOIN petugas_puskesmas pt ON pt.id_pengguna = u.id_pengguna
      LEFT JOIN dokter d ON d.id_petugas = pt.id_petugas
      LEFT JOIN apoteker a ON a.id_petugas = pt.id_petugas`;

    let rows;
    if (/^\d{16}$/.test(cleanId)) {
      [rows] = await db.query(
        `${baseSelect}
         WHERE u.username = ? OR p.nik = ?
         ORDER BY (u.username = ?) DESC
         LIMIT 1`,
        [cleanId, cleanId, cleanId]
      );
    } else {
      [rows] = await db.query(
        `${baseSelect}
         WHERE u.email = ? OR u.username = ?
         ORDER BY (u.email = ?) DESC
         LIMIT 1`,
        [cleanId, cleanId, cleanId]
      );
    }

    if (rows.length === 0) {
      catatGagal(kunci);
      return res.status(401).json({ message: 'Akun tidak ditemukan. Periksa kembali data masuk Anda.' });
    }

    const account = rows[0];
    const isMatch = await bcrypt.compare(password, account.password);
    if (!isMatch) {
      catatGagal(kunci);
      return res.status(401).json({ message: 'Kata sandi yang Anda masukkan salah.' });
    }
    percobaanLogin.delete(kunci);

    const payload = {
      id_pengguna: account.id_pengguna,
      username: account.username,
      email: account.email,
      nama_lengkap: account.nama_lengkap,
      role: account.role,
      is_verified: account.is_verified !== undefined ? Number(account.is_verified) : 1,
      id_pasien: account.id_pasien || null,
      id_petugas: account.id_petugas || null,
      id_dokter: account.id_dokter || null,
      id_apoteker: account.id_apoteker || null,
      poli: account.poli || null,
    };

    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
    return res.json({ token, user: payload });
  } catch (err) {
    console.error('Error login:', err);
    return res.status(500).json({ message: 'Gagal memproses login pada server.' });
  }
};

// Langkah 1 Lupa Kata Sandi: Cari akun via Email/Username lalu kirim kode OTP 6 digit ke email terdaftar
exports.verifyForgotPassword = async (req, res) => {
  try {
    const cleanId = String(req.body.identifier || '').trim().toLowerCase();

    if (!cleanId) {
      return res.status(400).json({
        message: 'Email atau Username wajib diisi.',
      });
    }

    const kunci = kunciLogin(req, `otp-req:${cleanId}`);
    if (sudahTerkunci(kunci)) {
      return res.status(429).json({
        message: 'Terlalu banyak permintaan kode OTP. Silakan coba lagi dalam beberapa menit.',
      });
    }

    const [rows] = await db.query(
      `SELECT id_pengguna, username, email, nama_lengkap, role
       FROM pengguna
       WHERE LOWER(TRIM(email)) = ? OR LOWER(TRIM(username)) = ?
       LIMIT 1`,
      [cleanId, cleanId]
    );

    if (rows.length === 0) {
      catatGagal(kunci);
      return res.status(404).json({
        message: 'Email atau Username tidak ditemukan pada sistem. Periksa kembali data Anda.',
      });
    }

    const account = rows[0];
    const cleanEmail = String(account.email || '').trim();
    if (!cleanEmail || !EMAIL_RE.test(cleanEmail)) {
      return res.status(400).json({
        message:
          'Akun ini belum memiliki alamat email aktif yang valid. Silakan hubungi Admin Loket untuk memperbarui email akun.',
      });
    }

    // Jeda minimal 45 detik sebelum boleh mengirim kode OTP ulang untuk akun yang sama
    const [recentOtp] = await db.query(
      `SELECT id_otp
       FROM otp_reset_password
       WHERE id_pengguna = ?
         AND sudah_dipakai = 0
         AND dibuat_pada > DATE_SUB(NOW(), INTERVAL 45 SECOND)
       LIMIT 1`,
      [account.id_pengguna]
    );

    if (recentOtp.length > 0) {
      return res.status(429).json({
        message: 'Kode verifikasi baru saja dikirim. Tunggu 45 detik sebelum meminta kode ulang.',
      });
    }

    const otp = String(crypto.randomInt(100000, 1000000));
    const kodeHash = hashKodeOtp(otp);

    // Nonaktifkan OTP lama yang belum terpakai
    await db.query(
      'UPDATE otp_reset_password SET sudah_dipakai = 1 WHERE id_pengguna = ? AND sudah_dipakai = 0',
      [account.id_pengguna]
    );

    const [insertRes] = await db.query(
      `INSERT INTO otp_reset_password (id_pengguna, kode_hash, kadaluarsa_pada)
       VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
      [account.id_pengguna, kodeHash]
    );

    try {
      await kirimOtpResetPassword({
        toEmail: cleanEmail,
        nama: account.nama_lengkap,
        role: account.role,
        otp,
      });
    } catch (mailErr) {
      await db
        .query('UPDATE otp_reset_password SET sudah_dipakai = 1 WHERE id_otp = ?', [
          insertRes.insertId,
        ])
        .catch(() => {});
      console.error('Error kirim email OTP Brevo:', mailErr);
      return res.status(502).json({
        message:
          'Gagal mengirim kode OTP ke email. Pastikan konfigurasi email server (Brevo API) sudah aktif.',
      });
    }

    return res.json({
      verified: true,
      maskedEmail: samarkanEmail(cleanEmail),
      user: {
        nama: account.nama_lengkap,
        nama_lengkap: account.nama_lengkap,
        role: account.role,
      },
    });
  } catch (err) {
    console.error('Error verifikasi lupa password:', err);
    return res.status(500).json({
      message: 'Terjadi kesalahan pada server saat mengirim kode verifikasi.',
    });
  }
};

// Langkah 2 Lupa Kata Sandi: Verifikasi kode OTP 6 digit dari email lalu simpan kata sandi baru
exports.resetForgotPassword = async (req, res) => {
  try {
    const cleanId = String(req.body.identifier || '').trim().toLowerCase();
    const cleanOtp = String(req.body.otp || '').trim();
    const newPassword = req.body.newPassword;

    if (!cleanId) {
      return res.status(400).json({ message: 'Data akun tidak ditemukan. Silakan ulangi proses.' });
    }

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        field: 'otp',
        message: 'Kode verifikasi OTP harus terdiri dari 6 digit angka.',
      });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({
        field: 'newPassword',
        message: 'Kata sandi baru minimal terdiri dari 6 karakter.',
      });
    }

    if (newPassword.length > 72) {
      return res.status(400).json({
        field: 'newPassword',
        message: 'Kata sandi maksimal 72 karakter.',
      });
    }

    const [users] = await db.query(
      `SELECT id_pengguna, username, email, nama_lengkap
       FROM pengguna
       WHERE LOWER(TRIM(email)) = ? OR LOWER(TRIM(username)) = ?
       LIMIT 1`,
      [cleanId, cleanId]
    );

    if (users.length === 0) {
      return res.status(404).json({
        message: 'Akun tidak ditemukan. Silakan ulangi proses pemulihan.',
      });
    }

    const account = users[0];

    const [otpRows] = await db.query(
      `SELECT id_otp, kode_hash, percobaan
       FROM otp_reset_password
       WHERE id_pengguna = ?
         AND sudah_dipakai = 0
         AND kadaluarsa_pada > NOW()
       ORDER BY id_otp DESC
       LIMIT 1`,
      [account.id_pengguna]
    );

    if (otpRows.length === 0) {
      return res.status(400).json({
        field: 'otp',
        message: 'Kode OTP sudah kedaluwarsa atau tidak berlaku. Klik "Kirim ulang kode" untuk mendapatkan kode baru.',
      });
    }

    const otpRecord = otpRows[0];
    const inputHash = hashKodeOtp(cleanOtp);

    if (inputHash !== otpRecord.kode_hash) {
      const percobaanBaru = otpRecord.percobaan + 1;
      if (percobaanBaru >= 5) {
        await db.query(
          'UPDATE otp_reset_password SET percobaan = ?, sudah_dipakai = 1 WHERE id_otp = ?',
          [percobaanBaru, otpRecord.id_otp]
        );
        return res.status(400).json({
          field: 'otp',
          message: 'Kode OTP salah terlalu banyak kali dan dinonaktifkan. Silakan kirim ulang kode baru.',
        });
      }

      await db.query('UPDATE otp_reset_password SET percobaan = ? WHERE id_otp = ?', [
        percobaanBaru,
        otpRecord.id_otp,
      ]);
      return res.status(400).json({
        field: 'otp',
        message: 'Kode OTP tidak sesuai. Periksa kembali kotak masuk atau folder Spam email Anda.',
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    const conn = await db.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('UPDATE pengguna SET password = ? WHERE id_pengguna = ?', [
        hashedPassword,
        account.id_pengguna,
      ]);
      await conn.query('UPDATE otp_reset_password SET sudah_dipakai = 1 WHERE id_pengguna = ?', [
        account.id_pengguna,
      ]);
      await conn.commit();
    } catch (txErr) {
      await conn.rollback().catch(() => {});
      throw txErr;
    } finally {
      conn.release();
    }

    percobaanLogin.delete(kunciLogin(req, `otp-req:${cleanId}`));
    percobaanLogin.delete(kunciLogin(req, account.username));
    if (account.email) percobaanLogin.delete(kunciLogin(req, account.email));

    return res.json({
      success: true,
      message: `Kata sandi untuk ${account.nama_lengkap} berhasil diperbarui. Silakan masuk dengan kata sandi baru.`,
    });
  } catch (err) {
    console.error('Error reset password via OTP:', err);
    return res.status(500).json({
      message: 'Gagal memperbarui kata sandi pada server.',
    });
  }
};