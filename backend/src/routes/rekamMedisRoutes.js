const express = require('express');
const router = express.Router();
const rekamMedisController = require('../controllers/rekamMedisController');

const { verifyToken: protect } = require('../middlewares/authMiddleware');

const onlyDokter = (req, res, next) => {
  if (req.user?.role !== 'dokter') {
    return res.status(403).json({ message: 'Akses ditolak. Khusus peran dokter.' });
  }
  next();
};

router.get('/antrean-poli', protect, onlyDokter, rekamMedisController.getAntreanPoliDokter);
router.get('/riwayat/:id_pasien', protect, onlyDokter, rekamMedisController.getRiwayatKlinisPasien);
router.post('/simpan', protect, onlyDokter, rekamMedisController.simpanPemeriksaan);
router.patch(
  '/selesai/:id_pendaftaran',
  protect,
  onlyDokter,
  rekamMedisController.selesaikanTanpaResep
);

module.exports = router;