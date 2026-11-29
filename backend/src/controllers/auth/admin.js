// Admin Loket: manajemen role, verifikasi pasien, dan riwayat akun.
const {
  bcrypt,
  db,
  POLI_VALID,
  EMAIL_RE,
  catatLogAkun,
} = require('./shared');

// =========================================================================
// ADMIN LOKET: MANAJEMEN ROLE (DOKTER, APOTEKER, ADMIN) & VERIFIKASI PASIEN
// =========================================================================

// Ambil Semua Pengguna (Pasien, Dokter, Apoteker, Admin Loket)
exports.getAllUsers = async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT u.id_pengguna, u.username, u.email, u.nama_lengkap, u.role, u.is_verified,
              p.id_pasien, p.nik, p.no_hp, p.jenis_kelamin, p.tanggal_lahir, p.alamat,
              pt.id_petugas, pt.nip,
              d.id_dokter, d.nomor_str, d.poli,
              a.id_apoteker, a.nomor_sika
       FROM pengguna u
       LEFT JOIN pasien p ON p.id_pengguna = u.id_pengguna
       LEFT JOIN petugas_puskesmas pt ON pt.id_pengguna = u.id_pengguna
       LEFT JOIN dokter d ON d.id_petugas = pt.id_petugas
       LEFT JOIN apoteker a ON a.id_petugas = pt.id_petugas
       ORDER BY u.is_verified ASC,
                FIELD(u.role, 'pasien', 'dokter', 'apoteker', 'admin_loket'),
                u.id_pengguna DESC`
    );
    return res.json(rows);
  } catch (err) {
    console.error('Error getAllUsers:', err);
    return res.status(500).json({ message: 'Gagal memuat daftar pengguna sistem.' });
  }
};

// Admin Loket Membuat Akun Petugas Baru (Dokter Baru / Apoteker Baru / Admin Loket)
exports.createPetugasRole = async (req, res) => {
  const {
    nama_lengkap,
    username,
    email,
    password,
    role,
    nip,
    nomor_str,
    poli,
    nomor_sika,
  } = req.body;

  const allowedRoles = ['dokter', 'apoteker', 'admin_loket'];
  if (!allowedRoles.includes(role)) {
    return res.status(400).json({ message: 'Role petugas harus dokter, apoteker, atau admin_loket.' });
  }

  if (!nama_lengkap?.trim() || !username?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ message: 'Nama lengkap, username, email, dan kata sandi wajib diisi.' });
  }

  const cleanUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(cleanUsername)) {
    return res.status(400).json({
      message: 'Username wajib 3–30 karakter (huruf kecil, angka, titik, atau garis bawah).',
    });
  }

  if (password.length < 6) {
    return res.status(400).json({ message: 'Kata sandi minimal 6 karakter.' });
  }

  if (!EMAIL_RE.test(email.trim())) {
    return res.status(400).json({ message: 'Format alamat email tidak valid.' });
  }
  if (role === 'dokter' && (!poli || !POLI_VALID.includes(poli))) {
    return res.status(400).json({ message: 'Poliklinik tugas dokter wajib dipilih dari daftar poliklinik.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [dupUser] = await conn.query('SELECT id_pengguna FROM pengguna WHERE username = ?', [
      cleanUsername,
    ]);
    if (dupUser.length > 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Username sudah terdaftar pada akun lain.' });
    }

    const [dupEmail] = await conn.query('SELECT id_pengguna FROM pengguna WHERE email = ?', [
      email.trim(),
    ]);
    if (dupEmail.length > 0) {
      await conn.rollback();
      return res.status(400).json({ message: 'Email sudah terdaftar pada akun lain.' });
    }

    const nipBersih = nip?.trim() || null;
    if (nipBersih) {
      const [dupNip] = await conn.query('SELECT id_petugas FROM petugas_puskesmas WHERE nip = ?', [nipBersih]);
      if (dupNip.length > 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'NIP sudah terdaftar pada petugas lain.' });
      }
    }
    if (role === 'dokter' && nomor_str?.trim()) {
      const [dupStr] = await conn.query('SELECT id_dokter FROM dokter WHERE nomor_str = ?', [nomor_str.trim()]);
      if (dupStr.length > 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'Nomor STR sudah terdaftar pada dokter lain.' });
      }
    }
    if (role === 'apoteker' && nomor_sika?.trim()) {
      const [dupSika] = await conn.query('SELECT id_apoteker FROM apoteker WHERE nomor_sika = ?', [nomor_sika.trim()]);
      if (dupSika.length > 0) {
        await conn.rollback();
        return res.status(400).json({ message: 'Nomor SIKA sudah terdaftar pada apoteker lain.' });
      }
    }

    const hashed = await bcrypt.hash(password, 10);
    const [uRes] = await conn.query(
      'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 1)',
      [cleanUsername, email.trim(), hashed, nama_lengkap.trim(), role]
    );
    const idPengguna = uRes.insertId;

    const [petugasCols] = await conn.query('SHOW COLUMNS FROM petugas_puskesmas');
    const hasJabatan = petugasCols.some((c) => c.Field === 'jabatan');
    const jabatanLabel = role; // sesuai ENUM jabatan: admin_loket / dokter / apoteker

    let idPetugas;
    if (hasJabatan) {
      const [ptRes] = await conn.query(
        'INSERT INTO petugas_puskesmas (id_pengguna, nip, jabatan) VALUES (?, ?, ?)',
        [idPengguna, nip?.trim() || null, jabatanLabel]
      );
      idPetugas = ptRes.insertId;
    } else {
      const [ptRes] = await conn.query(
        'INSERT INTO petugas_puskesmas (id_pengguna, nip) VALUES (?, ?)',
        [idPengguna, nip?.trim() || null]
      );
      idPetugas = ptRes.insertId;
    }

    if (role === 'dokter') {
      await conn.query('INSERT INTO dokter (id_petugas, nomor_str, poli) VALUES (?, ?, ?)', [
        idPetugas,
        nomor_str?.trim() || null,
        poli || 'Poli Umum',
      ]);
    } else if (role === 'apoteker') {
      await conn.query('INSERT INTO apoteker (id_petugas, nomor_sika) VALUES (?, ?)', [
        idPetugas,
        nomor_sika?.trim() || null,
      ]);
    }

    await catatLogAkun(conn, req.user, { id_pengguna: idPengguna, nama_lengkap }, 'Akun petugas dibuat',
      `Akun baru dengan role ${role}${role === 'dokter' ? ' (' + (poli || 'Poli Umum') + ')' : ''}`);
    await conn.commit();
    return res.status(201).json({
      message: `Akun ${role === 'dokter' ? 'Dokter' : role === 'apoteker' ? 'Apoteker' : 'Admin Loket'} baru berhasil ditambahkan.`,
    });
  } catch (err) {
    await conn.rollback();
    console.error('Error createPetugasRole:', err);
    return res.status(500).json({ message: 'Gagal menambahkan akun petugas baru.' });
  } finally {
    conn.release();
  }
};

// Admin Loket Mengatur / Mengubah Role & Detail Atribut Pengguna
exports.updateUserRole = async (req, res) => {
  const { id } = req.params;
  const { role, nip, nomor_str, poli, nomor_sika, nik } = req.body;
  const validRoles = ['pasien', 'dokter', 'apoteker', 'admin_loket'];

  if (!validRoles.includes(role)) {
    return res.status(400).json({ message: 'Role pengguna tidak valid.' });
  }
  if (role === 'dokter' && poli && !POLI_VALID.includes(poli)) {
    return res.status(400).json({ message: 'Poliklinik tidak valid.' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();

    const [users] = await conn.query('SELECT * FROM pengguna WHERE id_pengguna = ? FOR UPDATE', [id]);
    if (users.length === 0) {
      await conn.rollback();
      return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    }
    const roleLama = users[0].role;

    // Akun pasien hanya lahir dari registrasi mandiri: role-nya terkunci, dan akun petugas tidak boleh dijadikan pasien.
    if (roleLama === 'pasien' || role === 'pasien') {
      await conn.rollback();
      return res.status(400).json({
        message: 'Role akun pasien tidak dapat diubah. Akun pasien hanya dibuat lewat registrasi pasien.',
      });
    }

    // Jangan sampai sistem kehilangan seluruh Admin Loket (termasuk mencabut peran diri sendiri).
    if (roleLama === 'admin_loket' && role !== 'admin_loket') {
      const [adminLain] = await conn.query(
        "SELECT COUNT(*) AS n FROM pengguna WHERE role = 'admin_loket' AND id_pengguna <> ?",
        [id]
      );
      if (Number(adminLain[0].n) === 0) {
        await conn.rollback();
        return res.status(400).json({
          message: 'Tidak dapat mengubah peran Admin Loket terakhir. Buat akun Admin Loket lain terlebih dahulu.',
        });
      }
    }

    // Akun yang sudah punya riwayat berobat tidak boleh dialihkan dari peran pasien (data medis akan yatim).
    if (roleLama === 'pasien' && role !== 'pasien') {
      const [riwayat] = await conn.query(
        `SELECT COUNT(*) AS n FROM pendaftaran pd JOIN pasien p ON pd.id_pasien = p.id_pasien
         WHERE p.id_pengguna = ?`,
        [id]
      );
      if (Number(riwayat[0].n) > 0) {
        await conn.rollback();
        return res.status(400).json({
          message: 'Akun pasien yang sudah memiliki riwayat berobat tidak dapat dialihkan menjadi petugas.',
        });
      }
    }

    // Verifikasi pasien tidak otomatis lolos hanya karena peran disimpan ulang.
    if (role === 'pasien') {
      if (roleLama !== 'pasien') {
        await conn.query('UPDATE pengguna SET role = ?, is_verified = 0 WHERE id_pengguna = ?', [role, id]);
      }
    } else {
      await conn.query('UPDATE pengguna SET role = ?, is_verified = 1 WHERE id_pengguna = ?', [role, id]);
    }

    if (role === 'pasien') {
      const [cekPasien] = await conn.query('SELECT id_pasien FROM pasien WHERE id_pengguna = ?', [
        id,
      ]);
      if (cekPasien.length === 0) {
        // Tidak ada data identitas karangan: NIK asli wajib diisi saat peran pasien dibuat.
        if (!nik || !/^\d{16}$/.test(nik)) {
          await conn.rollback();
          return res.status(400).json({
            field: 'nik',
            message: 'NIK 16 digit wajib diisi untuk menjadikan akun ini sebagai pasien.',
          });
        }
        const [dupNik] = await conn.query('SELECT id_pasien FROM pasien WHERE nik = ?', [nik]);
        if (dupNik.length > 0) {
          await conn.rollback();
          return res.status(400).json({ field: 'nik', message: 'NIK sudah terdaftar pada pasien lain.' });
        }
        await conn.query(
          `INSERT INTO pasien (id_pengguna, nik, tanggal_lahir, jenis_kelamin, no_hp, alamat)
           VALUES (?, ?, '1900-01-01', 'Laki-laki', '-', '-')`,
          [id, nik]
        );
        // Data profil lain (tanggal lahir, jenis kelamin, telepon) harus dilengkapi pasien di menu Profil.
        await conn.query('UPDATE pengguna SET is_verified = 0 WHERE id_pengguna = ?', [id]);
      } else if (nik && /^\d{16}$/.test(nik)) {
        const [dupNik] = await conn.query(
          'SELECT id_pasien FROM pasien WHERE nik = ? AND id_pengguna <> ?',
          [nik, id]
        );
        if (dupNik.length > 0) {
          await conn.rollback();
          return res.status(400).json({ field: 'nik', message: 'NIK sudah terdaftar pada pasien lain.' });
        }
        await conn.query('UPDATE pasien SET nik = ? WHERE id_pengguna = ?', [nik, id]);
      }
    } else {
      // Pastikan baris petugas_puskesmas tersedia
      let [ptRows] = await conn.query(
        'SELECT id_petugas FROM petugas_puskesmas WHERE id_pengguna = ?',
        [id]
      );
      let idPetugas;
      const [kolomPt] = await conn.query('SHOW COLUMNS FROM petugas_puskesmas');
      const punyaJabatan = kolomPt.some((c) => c.Field === 'jabatan');
      if (ptRows.length === 0) {
        const [insPt] = punyaJabatan
          ? await conn.query(
              'INSERT INTO petugas_puskesmas (id_pengguna, nip, jabatan) VALUES (?, ?, ?)',
              [id, nip?.trim() || null, role]
            )
          : await conn.query('INSERT INTO petugas_puskesmas (id_pengguna, nip) VALUES (?, ?)', [
              id,
              nip?.trim() || null,
            ]);
        idPetugas = insPt.insertId;
      } else {
        idPetugas = ptRows[0].id_petugas;
        if (punyaJabatan) {
          await conn.query('UPDATE petugas_puskesmas SET jabatan = ? WHERE id_petugas = ?', [role, idPetugas]);
        }
        if (nip !== undefined) {
          await conn.query('UPDATE petugas_puskesmas SET nip = ? WHERE id_petugas = ?', [
            nip?.trim() || null,
            idPetugas,
          ]);
        }
      }

      if (role === 'dokter') {
        const [dokRows] = await conn.query('SELECT id_dokter FROM dokter WHERE id_petugas = ?', [
          idPetugas,
        ]);
        if (dokRows.length === 0) {
          await conn.query('INSERT INTO dokter (id_petugas, nomor_str, poli) VALUES (?, ?, ?)', [
            idPetugas,
            nomor_str?.trim() || null,
            poli || 'Poli Umum',
          ]);
        } else {
          await conn.query(
            'UPDATE dokter SET nomor_str = ?, poli = ? WHERE id_petugas = ?',
            [nomor_str?.trim() || null, poli || 'Poli Umum', idPetugas]
          );
        }
      } else if (role === 'apoteker') {
        const [aptRows] = await conn.query(
          'SELECT id_apoteker FROM apoteker WHERE id_petugas = ?',
          [idPetugas]
        );
        if (aptRows.length === 0) {
          await conn.query('INSERT INTO apoteker (id_petugas, nomor_sika) VALUES (?, ?)', [
            idPetugas,
            nomor_sika?.trim() || null,
          ]);
        } else {
          await conn.query('UPDATE apoteker SET nomor_sika = ? WHERE id_petugas = ?', [
            nomor_sika?.trim() || null,
            idPetugas,
          ]);
        }
      }
    }

    await catatLogAkun(conn, req.user, users[0], 'Role diubah',
      `${roleLama} → ${role}${role === 'dokter' ? ' (' + (poli || 'Poli Umum') + ')' : ''}`);
    await conn.commit();
    return res.json({ message: 'Role dan data tugas pengguna berhasil diperbarui.' });
  } catch (err) {
    await conn.rollback();
    console.error('Error updateUserRole:', err);
    return res.status(500).json({ message: 'Gagal memperbarui role pengguna.' });
  } finally {
    conn.release();
  }
};

// Admin Loket Memverifikasi / Membatalkan Verifikasi Akun Pasien
exports.verifyPasienAccount = async (req, res) => {
  const { id } = req.params;
  const rawVerified = req.body?.is_verified;
  const statusVal = rawVerified === undefined ? 1 : rawVerified ? 1 : 0;

  try {
    const [target] = await db.query(
      'SELECT id_pengguna, nama_lengkap, role FROM pengguna WHERE id_pengguna = ?',
      [id]
    );
    if (target.length === 0) {
      return res.status(404).json({ message: 'Akun tidak ditemukan.' });
    }
    if (target[0].role !== 'pasien') {
      return res.status(400).json({ message: 'Verifikasi hanya berlaku untuk akun pasien.' });
    }
    await db.query('UPDATE pengguna SET is_verified = ? WHERE id_pengguna = ?', [statusVal, id]);
    try {
      await catatLogAkun(
        db,
        req.user,
        target[0],
        statusVal ? 'Akun diverifikasi' : 'Verifikasi dibatalkan',
        null
      );
    } catch (e) {
      console.error('Gagal mencatat log verifikasi:', e.message);
    }
    return res.json({
      message: statusVal
        ? 'Akun pasien berhasil diverifikasi oleh Admin Loket.'
        : 'Status verifikasi akun pasien dikembalikan ke Menunggu Verifikasi.',
    });
  } catch (err) {
    console.error('Error verifyPasienAccount:', err);
    return res.status(500).json({ message: 'Gagal memperbarui status verifikasi pasien.' });
  }
};

// Riwayat perubahan akun (role, verifikasi) untuk Admin Loket
exports.getLogAkun = async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id_log, waktu, nama_pelaku, nama_target, aksi, detail FROM log_akun ORDER BY id_log DESC LIMIT 100'
    );
    return res.json(rows);
  } catch (err) {
    console.error('Error getLogAkun:', err);
    return res.status(500).json({ message: 'Gagal memuat riwayat perubahan akun.' });
  }
};