<script>
  import { untrack } from 'svelte';
  import {
    User,
    Mail,
    ShieldCheck,
    Phone,
    MapPin,
    Lock,
    Save,
    CheckCircle2,
    AlertCircle,
    ArrowLeft,
    BadgeCheck,
    Stethoscope,
    X,
    Activity,
    Building2,
    Pill,
    ClipboardList,
    Eye,
    EyeOff,
    KeyRound,
    Hash,
  } from '@lucide/svelte';
  import DateField from '../../components/DateField.svelte';
  import api from '../../lib/api.js';
  import { inisialDari } from '../../lib/format.js';
  import { auth, updateUser } from '../../lib/auth.svelte.js';
  import { link } from '../../lib/router.svelte.js';
  import { scrollToTop as scrollPageTop } from '../../lib/scroll.js';

  const roleMeta = {
    pasien: {
      label: 'Pasien Terdaftar',
      unit: 'Portal Layanan Pasien',
      subtitle: 'Kelola data kependudukan, kontak aktif, dan keamanan akun berobat Anda.',
      home: '/pasien',
      homeLabel: 'Kembali ke Portal Pasien',
      badgeBg: 'bg-sky-400/20 text-sky-100 border-sky-300/30',
      accentText: 'text-[#0D4A8C]',
      accentSoft: 'bg-sky-50 text-[#0D4A8C] border-sky-200/80',
    },
    admin_loket: {
      label: 'Admin Loket Pendaftaran',
      unit: 'Unit Admisi & Manajemen Antrean',
      subtitle: 'Kelola identitas petugas loket, NIP kepegawaian, dan kredensial akses sistem.',
      home: '/admin',
      homeLabel: 'Kembali ke Workspace Loket',
      badgeBg: 'bg-indigo-400/20 text-indigo-100 border-indigo-300/30',
      accentText: 'text-indigo-700',
      accentSoft: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    },
    dokter: {
      label: 'Dokter Pemeriksa',
      unit: 'Ruang Pemeriksaan & Resep Digital',
      subtitle: 'Kelola kredensial STR, penugasan poliklinik, dan keamanan akun praktik.',
      home: '/dokter',
      homeLabel: 'Kembali ke Workspace Dokter',
      badgeBg: 'bg-cyan-400/20 text-cyan-100 border-cyan-300/30',
      accentText: 'text-tealMed',
      accentSoft: 'bg-cyan-50 text-cyan-800 border-cyan-200/80',
    },
    apoteker: {
      label: 'Apoteker Unit Farmasi',
      unit: 'Instalasi Farmasi & Inventaris Obat',
      subtitle: 'Kelola kredensial SIKA, identitas petugas farmasi, dan keamanan akun.',
      home: '/apoteker',
      homeLabel: 'Kembali ke Workspace Farmasi',
      badgeBg: 'bg-emerald-400/20 text-emerald-100 border-emerald-300/30',
      accentText: 'text-emerald-700',
      accentSoft: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    },
  };

  function getTodayIso() {
    const now = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
  }

  function formatDateInput(val) {
    if (!val) return '';
    // Tanggal dari server sudah berbentuk YYYY-MM-DD: jangan lewat Date (menggeser hari karena zona waktu).
    const mentah = String(val);
    if (/^\d{4}-\d{2}-\d{2}/.test(mentah)) {
      const iso = mentah.slice(0, 10);
      return iso === '1900-01-01' ? '' : iso;
    }
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function isTanggalLahirValid(isoDate) {
    const clean = formatDateInput(isoDate);
    if (!clean || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return false;
    return clean >= '1900-01-01' && clean < getTodayIso();
  }

  function hitungUsia(isoDate) {
    const clean = formatDateInput(isoDate);
    if (!isTanggalLahirValid(clean)) return null;
    const [y, m, d] = clean.split('-').map(Number);
    const today = new Date();
    let age = today.getFullYear() - y;
    const bulanSekarang = today.getMonth() + 1;
    if (bulanSekarang < m || (bulanSekarang === m && today.getDate() < d)) age -= 1;
    return age >= 0 ? age : null;
  }

  const user = $derived(auth.user || {});
  const meta = $derived(
    roleMeta[user.role] || {
      label: 'Pengguna MediPath',
      unit: 'Sistem Informasi Puskesmas',
      subtitle: 'Kelola informasi profil dan keamanan akun Anda.',
      home: '/',
      homeLabel: 'Kembali ke Beranda',
      badgeBg: 'bg-white/15 text-white border-white/25',
      accentText: 'text-tealMed',
      accentSoft: 'bg-slate-100 text-slate-700 border-slate-200',
    }
  );

  const initialUser = auth.user || {};
  let form = $state({
    nama_lengkap: initialUser.nama_lengkap || '',
    username: initialUser.username || '',
    email: initialUser.email || '',
    no_hp: initialUser.no_hp || '',
    alamat: initialUser.alamat || '',
    nik: initialUser.nik || '',
    tanggal_lahir: formatDateInput(initialUser.tanggal_lahir),
    jenis_kelamin: initialUser.jenis_kelamin || 'Laki-laki',
    nip: initialUser.nip || '',
    nomor_str: initialUser.nomor_str || '',
    poli: initialUser.poli || 'Poli Umum',
    nomor_sika: initialUser.nomor_sika || '',
    new_password: '',
    konfirmasi_password: '',
  });

  let loadingProfile = $state(true);
  let saving = $state(false);
  let successMessage = $state('');
  let errorMessage = $state('');
  let showNewPassword = $state(false);
  let showConfirmPassword = $state(false);

  $effect(() => {
    let active = true;
    untrack(async () => {
      loadingProfile = true;
      try {
        const res = await api.get('/auth/profile');
        const profile = res.data || {};
        if (!active) return;

        form = {
          ...form,
          nama_lengkap: profile.nama_lengkap ?? form.nama_lengkap,
          username: profile.username ?? form.username,
          email: profile.email ?? form.email,
          no_hp: profile.no_hp ?? form.no_hp,
          alamat: profile.alamat ?? form.alamat,
          nik: profile.nik ?? form.nik,
          tanggal_lahir: formatDateInput(profile.tanggal_lahir) || form.tanggal_lahir,
          jenis_kelamin: profile.jenis_kelamin ?? form.jenis_kelamin,
          nip: profile.nip ?? form.nip,
          nomor_str: profile.nomor_str ?? form.nomor_str,
          poli: profile.poli ?? form.poli,
          nomor_sika: profile.nomor_sika ?? form.nomor_sika,
        };
      } catch (err) {
        console.error('Gagal memuat profil:', err);
      } finally {
        if (active) loadingProfile = false;
      }
    });
    return () => {
      active = false;
    };
  });

  function clearSuccess() {
    successMessage = '';
  }

  function syncLocalUserSession(updatedFields) {
    const mergedUser = { ...auth.user, ...updatedFields };
    updateUser(mergedUser);

    ['user', 'medipath_user'].forEach((key) => {
      const existing = localStorage.getItem(key);
      if (existing) {
        try {
          const parsed = JSON.parse(existing);
          localStorage.setItem(key, JSON.stringify({ ...parsed, ...updatedFields }));
        } catch {
          // Abaikan
        }
      }
    });
  }

  async function handleSimpanPerubahan(e) {
    e.preventDefault();
    successMessage = '';
    errorMessage = '';

    if (!form.nama_lengkap.trim() || !form.username.trim() || !form.email.trim()) {
      errorMessage = 'Nama lengkap, username, dan email wajib diisi.';
      scrollPageTop();
      return;
    }

    if (user.role === 'pasien' && (!form.nik || !/^\d{16}$/.test(form.nik.trim()))) {
      errorMessage = 'NIK wajib terdiri dari tepat 16 digit angka.';
      scrollPageTop();
      return;
    }

    if (user.role === 'pasien') {
      if (!form.tanggal_lahir) {
        errorMessage = 'Tanggal lahir wajib diisi lengkap dengan tanggal yang valid (HH/BB/TTTT).';
        scrollPageTop();
        return;
      }
      if (!isTanggalLahirValid(form.tanggal_lahir)) {
        errorMessage = 'Tanggal lahir tidak valid. Gunakan tanggal sebelum hari ini.';
        scrollPageTop();
        return;
      }
    }

    if (form.new_password || form.konfirmasi_password) {
      if (form.new_password.length < 6) {
        errorMessage = 'Kata sandi baru minimal terdiri dari 6 karakter.';
        scrollPageTop();
        return;
      }
      if (form.new_password !== form.konfirmasi_password) {
        errorMessage = 'Konfirmasi kata sandi baru tidak cocok.';
        scrollPageTop();
        return;
      }
    }

    saving = true;
    try {
      const payload = {
        nama_lengkap: form.nama_lengkap.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
      };

      if (form.new_password) {
        payload.new_password = form.new_password;
      }

      if (user.role === 'pasien') {
        payload.nik = form.nik.trim();
        payload.tanggal_lahir = form.tanggal_lahir || null;
        payload.jenis_kelamin = form.jenis_kelamin;
        payload.no_hp = form.no_hp.trim();
        payload.alamat = form.alamat.trim();
      } else if (user.role === 'admin_loket') {
        payload.nip = form.nip.trim();
      } else if (user.role === 'dokter') {
        payload.nip = form.nip.trim();
        payload.nomor_str = form.nomor_str.trim();
        payload.poli = form.poli;
      } else if (user.role === 'apoteker') {
        payload.nip = form.nip.trim();
        payload.nomor_sika = form.nomor_sika.trim();
      }

      const res = await api.put('/auth/profile', payload);
      const updatedUserFromServer = res.data?.updatedUser || {};

      syncLocalUserSession({ ...payload, ...updatedUserFromServer });

      form = {
        ...form,
        username: payload.username,
        new_password: '',
        konfirmasi_password: '',
      };

      const waktuSimpan = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      });
      successMessage = `${res.data?.message || 'Perubahan detail akun telah disimpan.'} (Pukul ${waktuSimpan} WIB)`;
      scrollPageTop();
    } catch (err) {
      errorMessage =
        err.response?.data?.message ||
        'Gagal menyimpan perubahan detail akun. Periksa kembali isian Anda.';
      scrollPageTop();
    } finally {
      saving = false;
    }
  }

  const tanggalLahirTidakValid = $derived(
    user.role === 'pasien' && Boolean(form.tanggal_lahir) && !isTanggalLahirValid(form.tanggal_lahir)
  );

  const usiaPasien = $derived(hitungUsia(form.tanggal_lahir));

  const initials = $derived(inisialDari(form.nama_lengkap || user.nama_lengkap, 'MP'));

  const passwordMismatch = $derived(
    Boolean(form.konfirmasi_password) && form.new_password !== form.konfirmasi_password
  );

  const passwordMatched = $derived(
    Boolean(form.new_password) &&
      form.new_password.length >= 6 &&
      form.new_password === form.konfirmasi_password
  );
</script>

<div class="min-h-screen bg-clinical-grid flex flex-col">
  <main
    id="konten-utama"
    tabindex="-1"
    class="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 pt-6 pb-[calc(7.5rem+env(safe-area-inset-bottom))] sm:pt-8 lg:pb-10 space-y-5"
  >
    <!-- Bar Navigasi Atas -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <a
        href={meta.home}
        use:link
        class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-xs sm:text-sm font-semibold text-slate-700 hover:text-[#0D4A8C] hover:border-sky-300 shadow-xs transition-colors"
      >
        <ArrowLeft class="w-4 h-4" />
        <span>{meta.homeLabel}</span>
      </a>

      <div
        class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-slate-200/90 text-[11px] font-semibold text-slate-600 shadow-xs"
      >
        <span class="relative flex h-2 w-2">
          <span
            class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"
          ></span>
          <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
        </span>
        <span>Puskesmas Jatirangga • Profil Terenkripsi</span>
      </div>
    </div>

    <!-- Notifikasi Sukses -->
    {#if successMessage}
      <div
        role="status"
        class="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-xs"
      >
        <div class="flex items-center gap-2.5">
          <CheckCircle2 class="w-5 h-5 text-emeraldMed shrink-0" />
          <span class="font-bold">{successMessage}</span>
        </div>
        <button
          type="button"
          aria-label="Tutup pesan"
          onclick={() => (successMessage = '')}
          class="p-1.5 rounded-lg text-emerald-700 hover:bg-emerald-100 transition-colors"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    {/if}

    <!-- Notifikasi Error -->
    {#if errorMessage}
      <div
        role="alert"
        class="p-4 rounded-2xl bg-rose-50 border border-rose-300 text-rose-900 text-xs sm:text-sm flex items-center justify-between gap-3 shadow-xs"
      >
        <div class="flex items-center gap-2.5">
          <AlertCircle class="w-5 h-5 text-rose-600 shrink-0" />
          <span class="font-semibold">{errorMessage}</span>
        </div>
        <button
          type="button"
          aria-label="Tutup pesan"
          onclick={() => (errorMessage = '')}
          class="p-1.5 rounded-lg text-rose-700 hover:bg-rose-100 transition-colors"
        >
          <X class="w-4 h-4" />
        </button>
      </div>
    {/if}

    <!-- Kartu Utama Detail Akun -->
    <div class="bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden">
      <!-- Hero Banner dengan Efek Denyut Jantung (ECG) -->
      <div
        class="relative overflow-hidden bg-gradient-to-br from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white p-6 sm:p-8"
      >
        <!-- Dekorasi Cahaya Ambient -->
        <div
          aria-hidden="true"
          class="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-sky-400/15 blur-3xl"
        ></div>
        <div
          aria-hidden="true"
          class="pointer-events-none absolute -bottom-24 left-12 w-56 h-56 rounded-full bg-cyan-300/10 blur-2xl"
        ></div>

        <!-- Latar Garis Gelombang Denyut Jantung (ECG Monitor) -->
        <svg
          aria-hidden="true"
          viewBox="0 0 900 120"
          preserveAspectRatio="none"
          class="pointer-events-none absolute inset-x-0 bottom-1 w-full h-24 opacity-90"
        >
          <defs>
            <linearGradient id="ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#38BDF8" stop-opacity="0" />
              <stop offset="50%" stop-color="#7DD3FC" stop-opacity="0.85" />
              <stop offset="85%" stop-color="#34D399" stop-opacity="0.95" />
              <stop offset="100%" stop-color="#A7F3D0" stop-opacity="0" />
            </linearGradient>
          </defs>

          <!-- Garis Dasar Statis -->
          <path
            d="M0 78 L180 78 L198 78 L208 62 L218 92 L228 32 L240 105 L252 54 L262 78 L470 78 L488 78 L498 60 L508 94 L518 26 L530 108 L542 52 L552 78 L740 78 L758 78 L768 64 L778 90 L788 38 L800 102 L812 58 L822 78 L900 78"
            fill="none"
            stroke="rgba(186, 230, 253, 0.16)"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />

          <!-- Gelombang Denyut Jantung Berjalan -->
          <path
            class="ecg-trace-line"
            d="M0 78 L180 78 L198 78 L208 62 L218 92 L228 32 L240 105 L252 54 L262 78 L470 78 L488 78 L498 60 L508 94 L518 26 L530 108 L542 52 L552 78 L740 78 L758 78 L768 64 L778 90 L788 38 L800 102 L812 58 L822 78 L900 78"
            fill="none"
            stroke="url(#ecg-pulse-grad)"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>

        <div class="relative z-10 flex flex-col gap-5">
          <!-- Baris Atas: Label Unit & Indikator Denyut Aktif -->
          <div class="flex flex-wrap items-center justify-between gap-2.5">
            <div class="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-sky-200">
              <Activity class="w-4 h-4 text-emerald-300 heartbeat-icon" />
              <span>{meta.unit}</span>
            </div>

            <div
              class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold text-sky-50"
            >
              <span class="relative flex h-2 w-2">
                <span
                  class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80"
                ></span>
                <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
              </span>
              {#if loadingProfile}
                <span>Menyinkronkan profil...</span>
              {:else}
                <span>Status Akun Aktif</span>
              {/if}
            </div>
          </div>

          <!-- Baris Utama: Avatar + Identitas -->
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div class="flex items-center gap-4">
              <div class="relative shrink-0">
                <div
                  class="w-16 h-16 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center font-heading font-extrabold text-2xl tracking-tight shadow-inner"
                >
                  {initials}
                </div>
                <span
                  aria-hidden="true"
                  class="absolute -bottom-1 -right-1 w-6 h-6 rounded-lg bg-emerald-500 border-2 border-[#0B4382] flex items-center justify-center shadow-xs"
                >
                  <Activity class="w-3.5 h-3.5 text-white heartbeat-icon" />
                </span>
              </div>

              <div class="min-w-0">
                <div
                  class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider {meta.badgeBg}"
                >
                  <BadgeCheck class="w-3.5 h-3.5" />
                  <span>{meta.label}</span>
                </div>
                <h1 class="font-heading text-xl sm:text-2xl font-extrabold mt-1.5 truncate">
                  {form.nama_lengkap || 'Detail Akun Pengguna'}
                </h1>
                <p class="text-xs text-sky-100/90 font-mono mt-0.5 truncate">
                  @{form.username} • {form.email}
                </p>
              </div>
            </div>
          </div>

          <!-- Ringkasan Kredensial Cepat Sesuai Role -->
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
            {#if user.role === 'pasien'}
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">NIK Kependudukan</p>
                <p class="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 truncate">
                  {form.nik || 'Belum dilengkapi'}
                </p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Usia & Gender</p>
                <p class="text-xs sm:text-sm font-semibold text-white mt-0.5">
                  {usiaPasien !== null ? `${usiaPasien} Tahun` : '-'} • {form.jenis_kelamin}
                </p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Kontak Aktif</p>
                <p class="text-xs sm:text-sm font-mono font-semibold text-white mt-0.5 truncate">
                  {form.no_hp || 'Belum diisi'}
                </p>
              </div>
            {:else if user.role === 'dokter'}
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Poliklinik Tugas</p>
                <p class="text-xs sm:text-sm font-bold text-white mt-0.5">{form.poli || 'Poli Umum'}</p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Nomor STR</p>
                <p class="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 truncate">
                  {form.nomor_str || 'Belum tercatat'}
                </p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">NIP Kepegawaian</p>
                <p class="text-xs sm:text-sm font-mono font-semibold text-white mt-0.5 truncate">
                  {form.nip || 'Belum tercatat'}
                </p>
              </div>
            {:else if user.role === 'apoteker'}
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Unit Pelayanan</p>
                <p class="text-xs sm:text-sm font-bold text-white mt-0.5">Instalasi Farmasi</p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Nomor SIKA</p>
                <p class="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 truncate">
                  {form.nomor_sika || 'Belum tercatat'}
                </p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">NIP Kepegawaian</p>
                <p class="text-xs sm:text-sm font-mono font-semibold text-white mt-0.5 truncate">
                  {form.nip || 'Belum tercatat'}
                </p>
              </div>
            {:else}
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Unit Pelayanan</p>
                <p class="text-xs sm:text-sm font-bold text-white mt-0.5">Loket Pendaftaran</p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">NIP Kepegawaian</p>
                <p class="text-xs sm:text-sm font-mono font-bold text-white mt-0.5 truncate">
                  {form.nip || 'Belum tercatat'}
                </p>
              </div>
              <div class="px-3.5 py-2.5 rounded-2xl bg-white/10 border border-white/15">
                <p class="text-[10px] uppercase tracking-wider text-sky-200 font-semibold">Wewenang Sistem</p>
                <p class="text-xs sm:text-sm font-semibold text-white mt-0.5">Antrean & Verifikasi</p>
              </div>
            {/if}
          </div>
        </div>
      </div>

      <!-- Form Edit Detail Akun -->
      <form onsubmit={handleSimpanPerubahan} class="p-6 sm:p-8 space-y-7">
        <!-- Bagian 1: Informasi Akun Dasar (Semua Role) -->
        <section class="space-y-4">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span
                class="w-8 h-8 rounded-xl border flex items-center justify-center {meta.accentSoft}"
              >
                <User class="w-4 h-4" />
              </span>
              <div>
                <h2 class="text-sm font-bold text-ink">Informasi Akun Pengguna</h2>
                <p class="text-xs text-muted">{meta.subtitle}</p>
              </div>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label for="akun-nama" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Nama Lengkap <span class="text-rose-600">*</span>
              </label>
              <input
                id="akun-nama"
                type="text"
                required
                bind:value={form.nama_lengkap}
                oninput={clearSuccess}
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C] transition-colors"
              />
            </div>

            <div>
              <label for="akun-username" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Username Login <span class="text-rose-600">*</span>
              </label>
              <input
                id="akun-username"
                type="text"
                required
                bind:value={form.username}
                oninput={clearSuccess}
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C] transition-colors"
              />
            </div>

            <div>
              <label for="akun-email" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Alamat Email <span class="text-rose-600">*</span>
              </label>
              <div class="relative">
                <Mail class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                <input
                  id="akun-email"
                  type="email"
                  required
                  bind:value={form.email}
                  oninput={clearSuccess}
                  class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C] transition-colors"
                />
              </div>
            </div>

            <div>
              <label for="akun-peran" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Peran Sistem
              </label>
              <div class="relative">
                <ShieldCheck class="w-4 h-4 text-[#0D4A8C] absolute left-3.5 top-3" />
                <input
                  id="akun-peran"
                  type="text"
                  disabled
                  value={meta.label}
                  class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 text-sm font-semibold cursor-not-allowed"
                />
              </div>
            </div>
          </div>
        </section>

        <!-- Bagian 2A: Data Kependudukan & Kontak (Khusus Pasien) -->
        {#if user.role === 'pasien'}
          <section class="space-y-4 pt-6 border-t border-slate-200/80">
            <div class="flex items-center gap-2.5">
              <span
                class="w-8 h-8 rounded-xl bg-sky-50 text-[#0D4A8C] border border-sky-200/80 flex items-center justify-center"
              >
                <BadgeCheck class="w-4 h-4" />
              </span>
              <div>
                <h2 class="text-sm font-bold text-ink">Data Kependudukan & Kontak Pasien</h2>
                <p class="text-xs text-muted">Digunakan untuk pencocokan berkas rekam medis dan nomor antrean.</p>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <label for="akun-nik" class="block text-xs sm:text-sm font-semibold text-ink">
                    NIK (16 Digit) <span class="text-rose-600">*</span>
                  </label>
                  <span
                    class="text-[11px] font-mono font-bold {form.nik.length === 16 ? 'text-emerald-600' : 'text-amber-600'}"
                  >
                    {form.nik.length}/16
                  </span>
                </div>
                <input
                  id="akun-nik"
                  type="text"
                  required
                  maxlength="16"
                  value={form.nik}
                  oninput={(e) => {
                    successMessage = '';
                    form.nik = e.target.value.replace(/\D/g, '');
                  }}
                  class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                />
              </div>

              <div>
                <label for="akun-hp" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                  Nomor HP / WhatsApp
                </label>
                <div class="relative">
                  <Phone class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                  <input
                    id="akun-hp"
                    type="text"
                    bind:value={form.no_hp}
                    oninput={clearSuccess}
                    placeholder="08xxxxxxxxxx"
                    class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                  />
                </div>
              </div>

              <div>
                <div class="flex items-center justify-between mb-1.5">
                  <span class="block text-xs sm:text-sm font-semibold text-ink">Tanggal Lahir</span>
                  {#if usiaPasien !== null}
                    <span
                      class="px-2 py-0.5 rounded-full bg-sky-50 text-[#0D4A8C] text-[11px] font-bold"
                    >
                      Usia: {usiaPasien} tahun
                    </span>
                  {/if}
                </div>
                <DateField
                  id="akun-tgl-lahir"
                  bind:value={form.tanggal_lahir}
                  showAge={false}
                  invalid={tanggalLahirTidakValid}
                />
                {#if tanggalLahirTidakValid}
                  <p class="text-xs text-rose-700 mt-1.5">Tanggal lahir tidak valid. Gunakan tanggal sebelum hari ini.</p>
                {/if}
              </div>

              <div>
                <span class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">Jenis Kelamin</span>
                <div class="grid grid-cols-2 gap-2.5">
                  {#each ['Laki-laki', 'Perempuan'] as gender}
                    <button
                      type="button"
                      onclick={() => {
                        form.jenis_kelamin = gender;
                        clearSuccess();
                      }}
                      class="py-2.5 px-3.5 rounded-xl border text-sm font-semibold transition-all {form.jenis_kelamin === gender
                        ? 'bg-[#0D4A8C] text-white border-[#0D4A8C] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-300 hover:border-sky-300'}"
                    >
                      {gender}
                    </button>
                  {/each}
                </div>
              </div>
            </div>

            <div>
              <label for="akun-alamat" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Alamat Domisili
              </label>
              <div class="relative">
                <MapPin class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                <textarea
                  id="akun-alamat"
                  rows="2"
                  bind:value={form.alamat}
                  oninput={clearSuccess}
                  class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                ></textarea>
              </div>
            </div>
          </section>
        {/if}

        <!-- Bagian 2B: Informasi Kepegawaian & Unit Tugas (Admin Loket, Dokter, Apoteker) -->
        {#if user.role !== 'pasien'}
          <section class="space-y-4 pt-6 border-t border-slate-200/80">
            <div class="flex items-center gap-2.5">
              <span
                class="w-8 h-8 rounded-xl border flex items-center justify-center {meta.accentSoft}"
              >
                {#if user.role === 'dokter'}
                  <Stethoscope class="w-4 h-4" />
                {:else if user.role === 'apoteker'}
                  <Pill class="w-4 h-4" />
                {:else}
                  <ClipboardList class="w-4 h-4" />
                {/if}
              </span>
              <div>
                <h2 class="text-sm font-bold text-ink">Informasi Kepegawaian & Unit Tugas</h2>
                <p class="text-xs text-muted">
                  {#if user.role === 'dokter'}
                    Menentukan daftar antrean pasien dan katalog obat khusus poliklinik Anda.
                  {:else if user.role === 'apoteker'}
                    Identitas resmi apoteker penanggung jawab verifikasi resep dan stok obat.
                  {:else}
                    Identitas petugas administrasi loket pendaftaran dan manajemen antrean.
                  {/if}
                </p>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label for="akun-nip" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                  NIP Petugas Puskesmas
                </label>
                <div class="relative">
                  <Hash class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                  <input
                    id="akun-nip"
                    type="text"
                    bind:value={form.nip}
                    oninput={clearSuccess}
                    placeholder="Masukkan NIP petugas"
                    class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                  />
                </div>
              </div>

              {#if user.role === 'dokter'}
                <div>
                  <label for="akun-str" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                    Nomor STR Dokter
                  </label>
                  <input
                    id="akun-str"
                    type="text"
                    bind:value={form.nomor_str}
                    oninput={clearSuccess}
                    placeholder="Contoh: STR-321100789012"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                  />
                </div>

                <div class="sm:col-span-2">
                  <label for="akun-poli" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                    Poliklinik Bertugas
                  </label>
                  <div class="relative">
                    <Building2 class="w-4 h-4 text-tealMed absolute left-3.5 top-3" />
                    <select
                      id="akun-poli"
                      bind:value={form.poli}
                      onchange={clearSuccess}
                      class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                    >
                      <option value="Poli Umum">Poli Umum</option>
                      <option value="Poli Gigi">Poli Gigi</option>
                      <option value="Poli KIA">Poli KIA</option>
                    </select>
                  </div>
                </div>
              {/if}

              {#if user.role === 'apoteker'}
                <div>
                  <label for="akun-sika" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                    Nomor SIKA Apoteker
                  </label>
                  <input
                    id="akun-sika"
                    type="text"
                    bind:value={form.nomor_sika}
                    oninput={clearSuccess}
                    placeholder="Contoh: SIKA-25418812"
                    class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                  />
                </div>
              {/if}

              {#if user.role === 'admin_loket'}
                <div>
                  <label for="akun-unit-loket" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                    Unit Kerja Operasional
                  </label>
                  <div class="relative">
                    <Building2 class="w-4 h-4 text-indigo-600 absolute left-3.5 top-3" />
                    <input
                      id="akun-unit-loket"
                      type="text"
                      disabled
                      value="Loket Pendaftaran & Antrean Rawat Jalan"
                      class="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-600 text-sm font-medium cursor-not-allowed"
                    />
                  </div>
                </div>
              {/if}
            </div>
          </section>
        {/if}

        <!-- Bagian 3: Keamanan & Ubah Kata Sandi -->
        <section class="space-y-4 pt-6 border-t border-slate-200/80">
          <div class="flex items-center gap-2.5">
            <span
              class="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center justify-center"
            >
              <KeyRound class="w-4 h-4" />
            </span>
            <div>
              <h2 class="text-sm font-bold text-ink">Keamanan & Kata Sandi</h2>
              <p class="text-xs text-muted">
                Biarkan kosong apabila Anda tidak ingin mengganti kata sandi saat ini.
              </p>
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label for="akun-pass" class="block text-xs sm:text-sm font-semibold text-ink mb-1.5">
                Kata Sandi Baru
              </label>
              <div class="relative">
                <Lock class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                <input
                  id="akun-pass"
                  type={showNewPassword ? 'text' : 'password'}
                  bind:value={form.new_password}
                  oninput={clearSuccess}
                  placeholder="Minimal 6 karakter"
                  class="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]"
                />
                <button
                  type="button"
                  aria-label={showNewPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  onclick={() => (showNewPassword = !showNewPassword)}
                  class="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-700"
                >
                  {#if showNewPassword}
                    <EyeOff class="w-4 h-4" />
                  {:else}
                    <Eye class="w-4 h-4" />
                  {/if}
                </button>
              </div>
            </div>

            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label for="akun-pass2" class="block text-xs sm:text-sm font-semibold text-ink">
                  Konfirmasi Kata Sandi Baru
                </label>
                {#if passwordMismatch}
                  <span class="text-[11px] font-semibold text-rose-600">Belum cocok</span>
                {:else if passwordMatched}
                  <span class="text-[11px] font-semibold text-emerald-600">Cocok</span>
                {/if}
              </div>
              <div class="relative">
                <Lock class="w-4 h-4 text-muted absolute left-3.5 top-3" />
                <input
                  id="akun-pass2"
                  type={showConfirmPassword ? 'text' : 'password'}
                  bind:value={form.konfirmasi_password}
                  oninput={clearSuccess}
                  placeholder="Ulangi kata sandi baru"
                  class="w-full pl-10 pr-10 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 {passwordMismatch
                    ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                    : 'border-slate-300 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C]'}"
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? 'Sembunyikan konfirmasi sandi' : 'Tampilkan konfirmasi sandi'}
                  onclick={() => (showConfirmPassword = !showConfirmPassword)}
                  class="absolute right-3 top-2.5 p-0.5 text-slate-400 hover:text-slate-700"
                >
                  {#if showConfirmPassword}
                    <EyeOff class="w-4 h-4" />
                  {:else}
                    <Eye class="w-4 h-4" />
                  {/if}
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- Footer Tombol Simpan -->
        <div class="pt-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200/80">
          <button
            type="submit"
            disabled={saving}
            class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#083366] hover:to-[#01649E] text-white font-semibold text-sm shadow-sm hover:shadow transition-all disabled:opacity-60"
          >
            <Save class="w-4 h-4" />
            <span>{saving ? 'Menyimpan Perubahan...' : 'Simpan Perubahan'}</span>
          </button>

          {#if successMessage}
            <span class="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emeraldMed">
              <CheckCircle2 class="w-4 h-4" />
              <span>Perubahan detail akun telah disimpan.</span>
            </span>
          {/if}
        </div>
      </form>
    </div>
  </main>
</div>

<style>
  .heartbeat-icon {
    animation: heartbeatPulse 1.8s ease-in-out infinite;
  }

  @keyframes heartbeatPulse {
    0%,
    100% {
      transform: scale(1);
    }
    18% {
      transform: scale(1.22);
    }
    32% {
      transform: scale(0.96);
    }
    48% {
      transform: scale(1.14);
    }
    65% {
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ecg-trace-line,
    .heartbeat-icon {
      animation: none;
    }
  }
</style>