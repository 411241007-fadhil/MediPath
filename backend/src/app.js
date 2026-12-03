const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/authRoutes');
const antreanRoutes = require('./routes/antreanRoutes');
const rekamMedisRoutes = require('./routes/rekamMedisRoutes');
const resepRoutes = require('./routes/resepRoutes');
const farmasiRoutes = require('./routes/farmasiRoutes');

const app = express();

// Percayai header proxy (ngrok / reverse proxy) agar rate-limiter & IP klien akurat.
app.set('trust proxy', 1);
app.set('etag', 'weak');
app.disable('x-powered-by');

const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const NGROK_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.ngrok(-free)?\.(dev|app|io)$/;

// CORS: izinkan localhost, domain tunnel ngrok, dan origin tambahan dari CORS_ORIGIN (pisahkan dengan koma).
const originTambahanSet = new Set(
  (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean)
);

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        LOCALHOST_ORIGIN_RE.test(origin) ||
        NGROK_ORIGIN_RE.test(origin) ||
        originTambahanSet.has(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error('Origin tidak diizinkan oleh CORS.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 86400,
  })
);
app.use(express.json({ limit: '100kb' }));

// Pastikan respons API tidak di-cache browser/proxy agar sinkronisasi 3 detik selalu akurat.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', app: 'MediPath API Puskesmas Jatirangga' });
});

app.use('/api/auth', authRoutes);
app.use('/api/antrean', antreanRoutes);
app.use('/api/rekam-medis', rekamMedisRoutes);
app.use('/api/resep', resepRoutes);
app.use('/api/farmasi', farmasiRoutes);

// Rute tak dikenal & kesalahan tak terduga selalu dijawab JSON, bukan halaman HTML.
app.use('/api', (req, res) => res.status(404).json({ message: 'Endpoint tidak ditemukan.' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Format JSON tidak valid.' });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error('Error tak tertangani:', err);
  return res.status(status).json({
    message: status >= 500 ? 'Terjadi kesalahan pada server.' : err.message || 'Permintaan tidak valid.',
  });
});

module.exports = app;