const express = require('express');
const router = express.Router();
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');
const { getStokObatDokter, kirimResepDigital } = require('../controllers/resepController');

router.get('/stok-obat', verifyToken, authorizeRoles('dokter'), getStokObatDokter);
router.post('/kirim', verifyToken, authorizeRoles('dokter'), kirimResepDigital);

module.exports = router;