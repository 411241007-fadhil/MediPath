// Pembantu tanggal bersama (zona WIB, UTC+7). Dipakai oleh semua controller agar tidak duplikat.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

// Tanggal hari ini menurut WIB dalam format YYYY-MM-DD.
const todayWib = () => new Date(Date.now() + WIB_OFFSET_MS).toISOString().slice(0, 10);

// Memastikan teks YYYY-MM-DD adalah tanggal kalender yang nyata (menolak 31 Februari, dst).
const isIsoDate = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ''));
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
};

module.exports = { todayWib, isIsoDate };
