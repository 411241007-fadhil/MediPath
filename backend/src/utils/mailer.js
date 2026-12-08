const https = require('https');

const ROLE_LABELS = {
  pasien: 'Pasien',
  admin_loket: 'Admin Loket',
  dokter: 'Dokter',
  apoteker: 'Apoteker',
};

function kirimRequestBrevo(apiKey, payload) {
  const body = JSON.stringify(payload);

  if (typeof globalThis.fetch === 'function') {
    return globalThis
      .fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
        },
        body,
      })
      .then(async (res) => {
        if (!res.ok) {
          const detail = await res.text().catch(() => '');
          throw new Error(`Brevo API ${res.status}: ${detail}`);
        }
      });
  }

  return new Promise((resolve, reject) => {
    const req = https.request(
      'https://api.brevo.com/v3/smtp/email',
      {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'api-key': apiKey,
          'content-length': Buffer.byteLength(body),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) return resolve();
          return reject(new Error(`Brevo API ${res.statusCode}: ${raw}`));
        });
      }
    );
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function kirimOtpResetPassword({ toEmail, nama, role, otp }) {
  const apiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.BREVO_SENDER_EMAIL || '').trim();
  const senderName = (process.env.BREVO_SENDER_NAME || 'MediPath Puskesmas Jatirangga').trim();

  if (!apiKey || !senderEmail) {
    throw new Error('Konfigurasi BREVO_API_KEY atau BREVO_SENDER_EMAIL belum diisi di .env');
  }

  const labelPeran = ROLE_LABELS[String(role || '').toLowerCase()] || 'Pengguna';

  const htmlContent = `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; color: #0f172a; background: #f8fafc; border-radius: 16px;">
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px;">
        <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #0284c7;">
          MediPath • UPTD Puskesmas Jatirangga
        </p>
        <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">
          Kode Verifikasi Reset Kata Sandi
        </h2>
        <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6; color: #334155;">
          Halo <strong>${nama}</strong> (${labelPeran}), gunakan kode verifikasi berikut untuk mengatur ulang kata sandi akun MediPath Anda:
        </p>
        <div style="margin: 20px 0; padding: 16px; text-align: center; background: #f0f9ff; border: 1px dashed #38bdf8; border-radius: 12px;">
          <span style="font-family: monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0369a1;">
            ${otp}
          </span>
        </div>
        <p style="margin: 0 0 8px; font-size: 13px; line-height: 1.5; color: #475569;">
          Kode ini berlaku selama <strong>10 menit</strong> dan hanya dapat digunakan satu kali.
        </p>
        <p style="margin: 0; font-size: 12px; line-height: 1.5; color: #94a3b8;">
          Abaikan email ini jika Anda tidak merasa mengajukan permintaan reset kata sandi.
        </p>
      </div>
    </div>
  `;

  await kirimRequestBrevo(apiKey, {
    sender: { name: senderName, email: senderEmail },
    to: [{ email: toEmail, name: nama || toEmail }],
    subject: `${otp} adalah kode verifikasi reset kata sandi MediPath`,
    htmlContent,
  });
}

module.exports = { kirimOtpResetPassword };