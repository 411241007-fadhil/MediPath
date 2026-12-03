const mysql = require('mysql2/promise');
require('dotenv').config();

const poolLimit = Number(process.env.DB_POOL_LIMIT) || 20;

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3300,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'medipath_db',
  // Kolom DATE dikirim sebagai teks 'YYYY-MM-DD' agar tidak bergeser sehari akibat zona waktu.
  dateStrings: ['DATE'],
  waitForConnections: true,
  connectionLimit: poolLimit,
  maxIdle: poolLimit,
  idleTimeout: 60000,
  connectTimeout: 10000,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
});

module.exports = pool;