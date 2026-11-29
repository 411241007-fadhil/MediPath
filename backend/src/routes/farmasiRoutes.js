const express = require('express');
const router = express.Router();
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const {
  getResepMasuk,
  updateStatusPenyiapan,
  konfirmasiPenyerahanObat,
  getInventarisObat,
  updateStokObat,
  tambahObatBaru,
} = require('../controllers/farmasiController');

router.get('/resep-masuk', verifyToken, authorizeRoles('apoteker'), getResepMasuk);
router.patch('/resep/:id/status', verifyToken, authorizeRoles('apoteker'), updateStatusPenyiapan);
router.post('/resep/:id/serahkan', verifyToken, authorizeRoles('apoteker'), konfirmasiPenyerahanObat);
router.get('/obat', verifyToken, authorizeRoles('apoteker'), getInventarisObat);
router.post('/obat', verifyToken, authorizeRoles('apoteker'), tambahObatBaru);
router.patch('/obat/:id', verifyToken, authorizeRoles('apoteker'), updateStokObat);

module.exports = router;