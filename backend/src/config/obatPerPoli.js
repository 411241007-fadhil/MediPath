// Migrasi ringan yang aman dijalankan berulang kali:
//  1) memastikan kolom obat.poli tersedia dan memigrasikan baris lama (NULL/kosong) ke 'Poli Umum'
//  2) mengisi katalog obat dasar per poliklinik bila namanya belum ada
const pool = require('./database');

const KATALOG = [
  // [nama_obat, jenis_obat, satuan, stok, stok_minimum, poli]
  // Poli Umum
  ['Paracetamol 500 mg', 'Tablet', 'Tablet', 300, 50, 'Poli Umum'],
  ['Amoxicillin 500 mg', 'Kapsul', 'Kapsul', 200, 40, 'Poli Umum'],
  ['Antasida DOEN', 'Tablet', 'Tablet', 200, 40, 'Poli Umum'],
  ['Cetirizine 10 mg', 'Tablet', 'Tablet', 150, 30, 'Poli Umum'],
  ['CTM 4 mg', 'Tablet', 'Tablet', 200, 40, 'Poli Umum'],
  ['Ambroxol 30 mg', 'Tablet', 'Tablet', 150, 30, 'Poli Umum'],
  ['Oralit', 'Serbuk', 'Sachet', 100, 20, 'Poli Umum'],
  ['Vitamin B Kompleks', 'Tablet', 'Tablet', 200, 40, 'Poli Umum'],
  ['Metformin 500 mg', 'Tablet', 'Tablet', 150, 30, 'Poli Umum'],
  ['Amlodipine 5 mg', 'Tablet', 'Tablet', 150, 30, 'Poli Umum'],
  // Poli Gigi
  ['Asam Mefenamat 500 mg', 'Tablet', 'Tablet', 200, 40, 'Poli Gigi'],
  ['Ibuprofen 400 mg', 'Tablet', 'Tablet', 200, 40, 'Poli Gigi'],
  ['Metronidazol 500 mg', 'Tablet', 'Tablet', 150, 30, 'Poli Gigi'],
  ['Klindamisin 300 mg', 'Kapsul', 'Kapsul', 100, 20, 'Poli Gigi'],
  ['Natrium Diklofenak 50 mg', 'Tablet', 'Tablet', 100, 20, 'Poli Gigi'],
  ['Obat Kumur Chlorhexidine 0,2%', 'Cairan', 'Botol', 40, 10, 'Poli Gigi'],
  // Poli KIA
  ['Asam Folat 400 mcg', 'Tablet', 'Tablet', 200, 40, 'Poli KIA'],
  ['Tablet Tambah Darah (Fe)', 'Tablet', 'Tablet', 300, 50, 'Poli KIA'],
  ['Kalsium Laktat 500 mg', 'Tablet', 'Tablet', 200, 40, 'Poli KIA'],
  ['Vitamin B6 10 mg', 'Tablet', 'Tablet', 150, 30, 'Poli KIA'],
  ['Vitamin A 200.000 IU', 'Kapsul', 'Kapsul', 100, 20, 'Poli KIA'],
  ['Paracetamol Sirup 120 mg/5 ml', 'Sirup', 'Botol', 60, 15, 'Poli KIA'],
  ['Zinc 20 mg', 'Tablet', 'Tablet', 100, 20, 'Poli KIA'],
];

async function pastikanObatPerPoli() {
  try {
    const [kolom] = await pool.query(
      `SELECT COUNT(*) AS n FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'obat' AND COLUMN_NAME = 'poli'`
    );
    if (Number(kolom[0].n) === 0) {
      await pool.query("ALTER TABLE obat ADD COLUMN poli VARCHAR(30) NOT NULL DEFAULT 'Poli Umum'");
    } else {
      await pool.query("UPDATE obat SET poli = 'Poli Umum' WHERE poli IS NULL OR TRIM(poli) = ''");
    }

    const [ada] = await pool.query('SELECT LOWER(nama_obat) AS n FROM obat');
    const sudah = new Set(ada.map((r) => r.n));
    for (const [nama, jenis, satuan, stok, min, poli] of KATALOG) {
      if (sudah.has(nama.toLowerCase())) continue;
      await pool.query(
        'INSERT INTO obat (nama_obat, jenis_obat, stok_tersedia, stok_minimum, satuan, poli) VALUES (?, ?, ?, ?, ?, ?)',
        [nama, jenis, stok, min, satuan, poli]
      );
    }
  } catch (err) {
    console.error('Peringatan pastikanObatPerPoli:', err.message);
  }
}

module.exports = { pastikanObatPerPoli };