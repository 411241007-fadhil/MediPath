const express = require('express');
const router = express.Router();
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const {
  daftarBerobat,
  getStatusPasien,
  getSemuaAntrean,
  updateStatusAntrean,
  updateKeluhanAwal,
  cariDataPasien,
  getInfoPelayanan,
} = require('../controllers/antreanController');

router.get('/info-pelayanan', getInfoPelayanan);
router.post('/daftar', verifyToken, authorizeRoles('pasien', 'admin_loket'), daftarBerobat);
router.get('/pasien-saya', verifyToken, authorizeRoles('pasien'), getStatusPasien);
router.get('/loket', verifyToken, authorizeRoles('admin_loket'), getSemuaAntrean);
router.patch('/:id/status', verifyToken, authorizeRoles('admin_loket'), updateStatusAntrean);
router.patch('/:id/keluhan', verifyToken, authorizeRoles('admin_loket'), updateKeluhanAwal);
router.get('/cari-pasien', verifyToken, authorizeRoles('admin_loket'), cariDataPasien);

module.exports = router;