require('dotenv').config();
const app = require('./src/app');
const pool = require('./src/config/database');
const { seedDefaultActors } = require('./src/controllers/authController');
const { pastikanTabelLogAkun } = require('./src/config/logAkun');
const { pastikanObatPerPoli } = require('./src/config/obatPerPoli');
const { pastikanIndeks } = require('./src/config/indeks');
const { pastikanTabelOtpReset } = require('./src/config/otpReset');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    const conn = await pool.getConnection();
    console.log(`Terhubung ke MySQL (${process.env.DB_NAME}) pada port ${process.env.DB_PORT}`);
    conn.release();

    await seedDefaultActors();
    await pastikanObatPerPoli();
    await pastikanTabelLogAkun();
    await pastikanTabelOtpReset();
    await pastikanIndeks();

    const server = app.listen(PORT, () => {
      console.log(`Server Backend MediPath berjalan di http://localhost:${PORT}`);
    });

    // Matikan dengan rapi (Ctrl+C / nodemon restart) agar koneksi database tidak menggantung.
    const tutup = () => server.close(() => pool.end().finally(() => process.exit(0)));
    process.on('SIGINT', tutup);
    process.on('SIGTERM', tutup);
  } catch (error) {
    console.error('Gagal terhubung ke database MySQL:', error.message);
    process.exit(1);
  }
};

startServer();