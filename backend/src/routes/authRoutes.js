const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { verifyToken, authorizeRoles } = require('../middlewares/authMiddleware');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/lupa-password/verifikasi', authController.verifyForgotPassword);
router.post('/lupa-password/reset', authController.resetForgotPassword);
router.get('/profile', verifyToken, authController.getProfile);
router.put('/profile', verifyToken, authController.updateProfile);

// Manajemen Role & Verifikasi Pasien oleh Admin Loket
router.get('/users', verifyToken, authorizeRoles('admin_loket'), authController.getAllUsers);
router.get('/log-akun', verifyToken, authorizeRoles('admin_loket'), authController.getLogAkun);
router.post(
  '/users/petugas',
  verifyToken,
  authorizeRoles('admin_loket'),
  authController.createPetugasRole
);
router.patch(
  '/users/:id/role',
  verifyToken,
  authorizeRoles('admin_loket'),
  authController.updateUserRole
);
router.patch(
  '/users/:id/verify',
  verifyToken,
  authorizeRoles('admin_loket'),
  authController.verifyPasienAccount
);

module.exports = router;