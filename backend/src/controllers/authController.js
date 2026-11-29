// Kontrol akun dipecah per tanggung jawab di folder ./auth. File ini hanya menyatukan ekspornya
// agar rute dan server.js tidak perlu berubah.
module.exports = {
  ...require('./auth/seed'),
  ...require('./auth/sesi'),
  ...require('./auth/profil'),
  ...require('./auth/admin'),
};
