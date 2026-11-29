// Akun bawaan dan penyesuaian kolom saat server mulai.
const {
  bcrypt,
  db,
  jabatanEnum,
} = require('./shared');

// Inisialisasi Kolom Verifikasi & Akun Default 4 Peran saat Server Mulai
exports.seedDefaultActors = async () => {
  try {
    const [penggunaCols] = await db.query('SHOW COLUMNS FROM pengguna');
    const hasVerified = penggunaCols.some((c) => c.Field === 'is_verified');
    if (!hasVerified) {
      await db.query(
        'ALTER TABLE pengguna ADD COLUMN is_verified TINYINT(1) NOT NULL DEFAULT 1'
      );
    }

    const defaultPassPlain = process.env.DEFAULT_ACCOUNT_PASSWORD || 'medipath123';
    if (defaultPassPlain === 'medipath123') {
      console.warn(
        'PERINGATAN: akun bawaan memakai kata sandi default. Ganti lewat menu Profil'
      );
    }
    const defaultPass = await bcrypt.hash(defaultPassPlain, 10);

    const [petugasCols] = await db.query('SHOW COLUMNS FROM petugas_puskesmas');
    const hasJabatan = petugasCols.some((c) => c.Field === 'jabatan');

    const insertPetugas = async (idPengguna, nip, jabatan) => {
      if (hasJabatan) {
        const [res] = await db.query(
          'INSERT INTO petugas_puskesmas (id_pengguna, nip, jabatan) VALUES (?, ?, ?)',
          [idPengguna, nip, jabatanEnum(jabatan)]
        );
        return res.insertId;
      }
      const [res] = await db.query(
        'INSERT INTO petugas_puskesmas (id_pengguna, nip) VALUES (?, ?)',
        [idPengguna, nip]
      );
      return res.insertId;
    };

    // 1. Admin Loket
    const [cekAdmin] = await db.query(
      "SELECT id_pengguna FROM pengguna WHERE role = 'admin_loket' LIMIT 1"
    );
    if (cekAdmin.length === 0) {
      const [uAdmin] = await db.query(
        'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 1)',
        ['admin.loket', 'admin.a@jatirangga.id', defaultPass, 'Arief Amarulloh', 'admin_loket']
      );
      await insertPetugas(uAdmin.insertId, '199001012015031001', 'Admin Loket');
    }

    // 2. Dokter (3 Dokter sesuai 3 Poliklinik: Poli Umum, Poli Gigi, Poli KIA)
    const daftarDokterDefault = [
      {
        username: 'dr.liska',
        email: 'liska@jatirangga.id',
        nama_lengkap: 'Dr. Liska Suspeni',
        nip: '198805122014022001',
        jabatan: 'Dokter Umum',
        nomor_str: 'STR-321100123456',
        poli: 'Poli Umum',
      },
      {
        username: 'drg.hendra',
        email: 'hendra@jatirangga.id',
        nama_lengkap: 'drg. Hendra Wijaya',
        nip: '198903152016041002',
        jabatan: 'Dokter Gigi',
        nomor_str: 'STR-321100654321',
        poli: 'Poli Gigi',
      },
      {
        username: 'dr.nadia',
        email: 'nadia@jatirangga.id',
        nama_lengkap: 'Dr. Nadia Kusuma',
        nip: '199107222017032003',
        jabatan: 'Dokter KIA',
        nomor_str: 'STR-321100789012',
        poli: 'Poli KIA',
      },
    ];

    for (const dok of daftarDokterDefault) {
      const [cekPoli] = await db.query(
        'SELECT id_dokter FROM dokter WHERE poli = ? LIMIT 1',
        [dok.poli]
      );
      if (cekPoli.length === 0) {
        const [uDokter] = await db.query(
          'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 1)',
          [dok.username, dok.email, defaultPass, dok.nama_lengkap, 'dokter']
        );
        const idPetugasDokter = await insertPetugas(
          uDokter.insertId,
          dok.nip,
          dok.jabatan
        );
        await db.query('INSERT INTO dokter (id_petugas, nomor_str, poli) VALUES (?, ?, ?)', [
          idPetugasDokter,
          dok.nomor_str,
          dok.poli,
        ]);
      }
    }

    // 3. Apoteker
    const [cekApoteker] = await db.query(
      "SELECT id_pengguna FROM pengguna WHERE role = 'apoteker' LIMIT 1"
    );
    if (cekApoteker.length === 0) {
      const [uApoteker] = await db.query(
        'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 1)',
        ['apt.siti', 'siti@jatirangga.id', defaultPass, 'Siti Mudzalika', 'apoteker']
      );
      const idPetugasApoteker = await insertPetugas(
        uApoteker.insertId,
        '199208172018012002',
        'Apoteker'
      );
      await db.query('INSERT INTO apoteker (id_petugas, nomor_sika) VALUES (?, ?)', [
        idPetugasApoteker,
        'SIKA-327500987654',
      ]);
    }

    // 4. Pasien Contoh
    const [cekPasien] = await db.query(
      "SELECT id_pengguna FROM pengguna WHERE role = 'pasien' LIMIT 1"
    );
    if (cekPasien.length === 0 && process.env.SEED_PASIEN_CONTOH !== 'false') {
      const [uPasien] = await db.query(
        'INSERT INTO pengguna (username, email, password, nama_lengkap, role, is_verified) VALUES (?, ?, ?, ?, ?, 1)',
        ['abdullah', 'abdullah@pasien.id', defaultPass, 'Abdullah Nawap', 'pasien']
      );
      await db.query(
        `INSERT INTO pasien (id_pengguna, nik, tanggal_lahir, jenis_kelamin, no_hp, alamat)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          uPasien.insertId,
          '3275011205980001',
          '1998-05-12',
          'Laki-laki',
          '081234567890',
          'Jl. Raya Jatirangga No. 10, Bekasi',
        ]
      );
    }
  } catch (err) {
    console.error('Peringatan seedDefaultActors:', err.message);
  }
};

