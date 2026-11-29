// Profil akun semua peran.
const {
  bcrypt,
  db,
  POLI_VALID,
  JK_VALID,
  EMAIL_RE,
  isTanggalLahirValid,
  isNoHpValid,
} = require('./shared');

// Ambil Detail Akun Lengkap untuk Semua Aktor
exports.getProfile = async (req, res) => {
  const { id_pengguna, role } = req.user;

  try {
    const [users] = await db.query(
      'SELECT id_pengguna, username, email, nama_lengkap, role, is_verified FROM pengguna WHERE id_pengguna = ?',
      [id_pengguna]
    );

    if (users.length === 0) {
      return res.status(404).json({ message: 'Data akun tidak ditemukan.' });
    }

    const profile = { ...users[0] };

    if (role === 'pasien') {
      const [pasienRows] = await db.query(
        'SELECT nik, tanggal_lahir, jenis_kelamin, no_hp, alamat FROM pasien WHERE id_pengguna = ?',
        [id_pengguna]
      );
      Object.assign(profile, pasienRows[0] || {});
    } else if (role === 'admin_loket') {
      const [petugasRows] = await db.query(
        'SELECT nip FROM petugas_puskesmas WHERE id_pengguna = ?',
        [id_pengguna]
      );
      Object.assign(profile, petugasRows[0] || {});
    } else if (role === 'dokter') {
      const [dokterRows] = await db.query(
        `SELECT pt.nip, d.nomor_str, d.poli
         FROM petugas_puskesmas pt
         LEFT JOIN dokter d ON d.id_petugas = pt.id_petugas
         WHERE pt.id_pengguna = ?`,
        [id_pengguna]
      );
      Object.assign(profile, dokterRows[0] || {});
    } else if (role === 'apoteker') {
      const [apotekerRows] = await db.query(
        `SELECT pt.nip, a.nomor_sika
         FROM petugas_puskesmas pt
         LEFT JOIN apoteker a ON a.id_petugas = pt.id_petugas
         WHERE pt.id_pengguna = ?`,
        [id_pengguna]
      );
      Object.assign(profile, apotekerRows[0] || {});
    }

    return res.json(profile);
  } catch (err) {
    console.error('Error getProfile:', err);
    return res.status(500).json({ message: 'Gagal mengambil detail akun.' });
  }
};

// Perbarui Detail Akun untuk Semua Aktor
exports.updateProfile = async (req, res) => {
  const { id_pengguna, role } = req.user;
  const {
    nama_lengkap,
    username,
    email,
    new_password,
    nik,
    tanggal_lahir,
    jenis_kelamin,
    no_hp,
    alamat,
    nip,
    nomor_str,
    poli,
    nomor_sika,
  } = req.body;

  if (!nama_lengkap?.trim() || !username?.trim() || !email?.trim()) {
    return res.status(400).json({ message: 'Nama lengkap, username, dan email wajib diisi.' });
  }

  const cleanUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(cleanUsername)) {
    return res.status(400).json({
      message: 'Username wajib 3–30 karakter (huruf kecil, angka, titik, atau garis bawah).',
    });
  }

  if (new_password && new_password.length < 6) {
    return res.status(400).json({ message: 'Kata sandi baru minimal 6 karakter.' });
  }

  if (!EMAIL_RE.test(email.trim())) {
    return res.status(400).json({ message: 'Format alamat email tidak valid.' });
  }
  if (role === 'pasien') {
    if (!nik || !/^\d{16}$/.test(nik)) {
      return res.status(400).json({ message: 'NIK wajib terdiri dari tepat 16 digit angka.' });
    }
    if (!isTanggalLahirValid(tanggal_lahir)) {
      return res.status(400).json({ message: 'Usia minimal 17 tahun sesuai kepemilikan KTP.' });
    }
    if (!JK_VALID.includes(jenis_kelamin)) {
      return res.status(400).json({ message: 'Jenis kelamin tidak valid.' });
    }
    if (no_hp && !isNoHpValid(no_hp)) {
      return res.status(400).json({ message: 'Nomor telepon tidak valid. Contoh: 081234567890.' });
    }
  }
  if (role === 'dokter' && poli && !POLI_VALID.includes(poli)) {
    return res.status(400).json({ message: 'Poliklinik tidak valid.' });
  }

  let nikDiganti = false;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [dupUser] = await conn.query(
      'SELECT id_pengguna FROM pengguna WHERE username = ? AND id_pengguna != ?',
      [cleanUsername, id_pengguna]
    );
    if (dupUser.length > 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Username tersebut sudah dipakai akun lain.' });
    }

    const [dupEmail] = await conn.query(
      'SELECT id_pengguna FROM pengguna WHERE email = ? AND id_pengguna != ?',
      [email.trim(), id_pengguna]
    );
    if (dupEmail.length > 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Email tersebut sudah dipakai akun lain.' });
    }

    if (new_password) {
      const hashed = await bcrypt.hash(new_password, 10);
      await conn.query(
        'UPDATE pengguna SET nama_lengkap = ?, username = ?, email = ?, password = ? WHERE id_pengguna = ?',
        [nama_lengkap.trim(), cleanUsername, email.trim(), hashed, id_pengguna]
      );
    } else {
      await conn.query(
        'UPDATE pengguna SET nama_lengkap = ?, username = ?, email = ? WHERE id_pengguna = ?',
        [nama_lengkap.trim(), cleanUsername, email.trim(), id_pengguna]
      );
    }

    if (role === 'pasien') {
      const [dupNik] = await conn.query(
        'SELECT id_pasien FROM pasien WHERE nik = ? AND id_pengguna != ?',
        [nik, id_pengguna]
      );
      if (dupNik.length > 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'NIK sudah terdaftar pada pasien lain.' });
      }

      // Verifikasi akun didasarkan pada identitas KTP/NIK: bila NIK diganti pasien,
      // status verifikasi dikembalikan agar Admin Loket memeriksa ulang.
      const [nikLama] = await conn.query('SELECT nik FROM pasien WHERE id_pengguna = ?', [id_pengguna]);
      const nikBerubah = nikLama.length > 0 && nikLama[0].nik !== nik;

      await conn.query(
        `UPDATE pasien
         SET nik = ?, tanggal_lahir = ?, jenis_kelamin = ?, no_hp = ?, alamat = ?
         WHERE id_pengguna = ?`,
        [nik, tanggal_lahir, jenis_kelamin, no_hp || '', alamat || '', id_pengguna]
      );
      if (nikBerubah) {
        await conn.query('UPDATE pengguna SET is_verified = 0 WHERE id_pengguna = ?', [id_pengguna]);
        nikDiganti = true;
      }
    } else if (role === 'admin_loket') {
      await conn.query('UPDATE petugas_puskesmas SET nip = ? WHERE id_pengguna = ?', [
        nip?.trim() || null,
        id_pengguna,
      ]);
    } else if (role === 'dokter') {
      await conn.query('UPDATE petugas_puskesmas SET nip = ? WHERE id_pengguna = ?', [
        nip?.trim() || null,
        id_pengguna,
      ]);
      await conn.query(
        `UPDATE dokter d
         JOIN petugas_puskesmas pt ON d.id_petugas = pt.id_petugas
         SET d.nomor_str = ?, d.poli = ?
         WHERE pt.id_pengguna = ?`,
        [nomor_str?.trim() || null, poli || 'Poli Umum', id_pengguna]
      );
    } else if (role === 'apoteker') {
      await conn.query('UPDATE petugas_puskesmas SET nip = ? WHERE id_pengguna = ?', [
        nip?.trim() || null,
        id_pengguna,
      ]);
      await conn.query(
        `UPDATE apoteker a
         JOIN petugas_puskesmas pt ON a.id_petugas = pt.id_petugas
         SET a.nomor_sika = ?
         WHERE pt.id_pengguna = ?`,
        [nomor_sika?.trim() || null, id_pengguna]
      );
    }

    await conn.commit();
    return res.json({
      message: nikDiganti
        ? 'Detail akun diperbarui. Karena NIK diganti, akun Anda perlu diverifikasi ulang oleh Admin Loket.'
        : 'Detail akun berhasil diperbarui.',
      ...(nikDiganti ? { is_verified: 0 } : {}),
      updatedUser: {
        nama_lengkap: nama_lengkap.trim(),
        username: cleanUsername,
        email: email.trim(),
        ...(role === 'dokter' && poli ? { poli } : {}),
      },
    });
  } catch (err) {
    await conn.rollback();
    console.error('Error updateProfile:', err);
    return res.status(500).json({ message: 'Gagal memperbarui detail akun.' });
  } finally {
    conn.release();
  }
};