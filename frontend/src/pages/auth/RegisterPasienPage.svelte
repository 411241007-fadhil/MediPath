<!-- frontend/src/pages/auth/RegisterPasienPage.svelte -->
<script>
  import { AlertCircle, Eye, EyeOff, ArrowLeft, Loader2 } from '@lucide/svelte';
  import Logo from '../../components/Logo.svelte';
  import DateField from '../../components/DateField.svelte';
  import api from '../../lib/api.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { navigate, link } from '../../lib/router.svelte.js';

  const BULAN_NAMA = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];

  function getMaxTanggalLahirIso(minAge = 17) {
    const now = new Date();
    const y = now.getFullYear() - minAge;
    const m = now.getMonth() + 1;
    const d = now.getDate();
    const cek = new Date(y, m - 1, d);
    const p = (n) => String(n).padStart(2, '0');
    if (cek.getMonth() !== m - 1) return `${y}-${p(m)}-28`;
    return `${y}-${p(m)}-${p(d)}`;
  }

  function isTanggalLahirValid(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return false;
    return isoDate >= '1900-01-01' && isoDate <= getMaxTanggalLahirIso(17);
  }

  function getAlamatError(rawAlamat) {
    const alamat = (rawAlamat || '').trim();
    if (!alamat) {
      return 'Alamat domisili wajib diisi lengkap.';
    }
    if (alamat.length < 10) {
      return 'Alamat domisili terlalu singkat. Cantumkan nama jalan/blok, RT/RW, kelurahan, dan kecamatan (minimal 10 karakter).';
    }
    if (!/[a-zA-ZÀ-ÿ]{3,}/.test(alamat) || /(.)\1{4,}/.test(alamat)) {
      return 'Alamat domisili tidak valid. Tuliskan nama jalan, RT/RW, kelurahan, atau kecamatan dengan benar.';
    }
    if (alamat.split(/\s+/).filter(Boolean).length < 2) {
      return 'Alamat domisili belum lengkap. Sertakan minimal nama jalan/lingkungan dan kelurahan atau kecamatan.';
    }
    return '';
  }

  let form = $state({
    nik: '',
    username: '',
    nama_lengkap: '',
    jenis_kelamin: 'Laki-laki',
    tanggal_lahir: '',
    no_hp: '',
    email: '',
    password: '',
    alamat: '',
  });

  // Saran tanggal lahir & jenis kelamin dari NIK (digit 7–12 = HHBBTT; perempuan hari +40).
  const saranNik = $derived.by(() => {
    if (!/^\d{16}$/.test(form.nik)) return null;
    let hari = Number(form.nik.slice(6, 8));
    const bulan = Number(form.nik.slice(8, 10));
    const yy = Number(form.nik.slice(10, 12));
    let jk = 'Laki-laki';
    if (hari > 40) {
      hari -= 40;
      jk = 'Perempuan';
    }
    const tahun = yy <= new Date().getFullYear() % 100 ? 2000 + yy : 1900 + yy;
    const dt = new Date(tahun, bulan - 1, hari);
    if (dt.getFullYear() !== tahun || dt.getMonth() !== bulan - 1 || dt.getDate() !== hari) return null;
    const iso = `${tahun}-${String(bulan).padStart(2, '0')}-${String(hari).padStart(2, '0')}`;
    if (iso < '1900-01-01' || iso > getMaxTanggalLahirIso(17)) return null;
    return { iso, jk, label: `${hari} ${BULAN_NAMA[bulan - 1]} ${tahun}` };
  });

  function pakaiSaranNik() {
    if (!saranNik) return;
    form.tanggal_lahir = saranNik.iso;
    form.jenis_kelamin = saranNik.jk;
  }

  let showPassword = $state(false);
  let errors = $state({});
  let serverError = $state('');
  let isSubmitting = $state(false);
  let dateInputHas8Digits = $state(false);

  $effect(() => {
    if (form.tanggal_lahir && errors.tanggal_lahir && isTanggalLahirValid(form.tanggal_lahir)) {
      const { tanggal_lahir: _, ...rest } = errors;
      errors = rest;
      dateInputHas8Digits = false;
    }
  });

  $effect(() => {
    if (errors.alamat && !getAlamatError(form.alamat)) {
      const { alamat: _, ...rest } = errors;
      errors = rest;
    }
  });

  function readDateFieldRaw() {
    if (typeof document === 'undefined') return '';
    return document.getElementById('reg-tgl-lahir')?.value?.trim() || '';
  }

  function validate() {
    const newErrors = {};
    const rawTgl = readDateFieldRaw();
    const digitsOnly = rawTgl.replace(/\D/g, '');
    dateInputHas8Digits = digitsOnly.length === 8;

    if (!/^\d{16}$/.test(form.nik)) {
      newErrors.nik = 'NIK wajib terdiri dari tepat 16 digit angka sesuai KTP.';
    }
    if (!/^[a-z0-9._]{3,30}$/.test(form.username.trim().toLowerCase())) {
      newErrors.username =
        'Username wajib 3–30 karakter (huruf kecil, angka, titik, atau garis bawah tanpa spasi).';
    }
    if (!form.nama_lengkap.trim()) {
      newErrors.nama_lengkap = 'Nama lengkap wajib diisi.';
    }
    if (!form.tanggal_lahir) {
      if (digitsOnly.length === 8) {
        const isoFromRaw = `${digitsOnly.slice(4, 8)}-${digitsOnly.slice(2, 4)}-${digitsOnly.slice(0, 2)}`;
        const [y, mo, d] = [
          Number(digitsOnly.slice(4, 8)),
          Number(digitsOnly.slice(2, 4)),
          Number(digitsOnly.slice(0, 2)),
        ];
        const dt = new Date(y, mo - 1, d);
        const kalenderSah =
          dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
        if (!kalenderSah) {
          newErrors.tanggal_lahir = 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.';
        } else if (isoFromRaw > getMaxTanggalLahirIso(17)) {
          newErrors.tanggal_lahir = 'Usia minimal 17 tahun sesuai kepemilikan KTP.';
        } else if (isoFromRaw < '1900-01-01') {
          newErrors.tanggal_lahir = 'Tahun lahir tidak boleh sebelum 1900.';
        } else {
          newErrors.tanggal_lahir = 'Tanggal lahir tidak valid.';
        }
      } else {
        newErrors.tanggal_lahir = 'Tanggal lahir wajib diisi lengkap (HH/BB/TTTT).';
      }
    } else if (!isTanggalLahirValid(form.tanggal_lahir)) {
      newErrors.tanggal_lahir = 'Usia minimal 17 tahun sesuai kepemilikan KTP.';
    }
    if (!form.no_hp.trim()) {
      newErrors.no_hp = 'Nomor telepon aktif wajib diisi.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      newErrors.email = 'Format alamat email tidak valid.';
    }
    const alamatErr = getAlamatError(form.alamat);
    if (alamatErr) {
      newErrors.alamat = alamatErr;
    }
    if (form.password.length < 6) {
      newErrors.password = 'Kata sandi minimal 6 karakter.';
    }
    errors = newErrors;
    return Object.keys(newErrors).length === 0;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isSubmitting) return;

    serverError = '';
    if (!validate()) {
      const rawTgl = readDateFieldRaw();
      const hasEmptyRequired =
        !form.nik.trim() ||
        !form.nama_lengkap.trim() ||
        (!form.tanggal_lahir && rawTgl.replace(/\D/g, '').length === 0) ||
        !form.no_hp.trim() ||
        !form.email.trim() ||
        !form.alamat.trim() ||
        !form.username.trim() ||
        !form.password;

      const errorMessages = Object.values(errors);
      if (errorMessages.length === 1) {
        toast.warning(
          errorMessages[0],
          hasEmptyRequired ? 'Data Belum Lengkap' : 'Data Belum Valid'
        );
      } else if (hasEmptyRequired) {
        toast.warning(
          'Mohon lengkapi dan periksa kembali kolom yang bertanda merah sebelum melanjutkan.',
          'Data Belum Lengkap'
        );
      } else {
        toast.warning(
          'Mohon periksa kembali kolom yang bertanda merah sebelum melanjutkan.',
          'Data Belum Valid'
        );
      }
      return;
    }

    isSubmitting = true;
    try {
      await api.post('/auth/register', {
        ...form,
        nama_lengkap: form.nama_lengkap.trim(),
        email: form.email.trim().toLowerCase(),
        alamat: form.alamat.trim(),
        username: form.username.trim().toLowerCase(),
      });

      toast.success(
        'Silakan masuk menggunakan Email, Username, atau NIK yang baru didaftarkan.',
        'Pendaftaran Akun Berhasil'
      );
      navigate('/login');
    } catch (err) {
      const data = err.response?.data;
      if (data?.field) {
        errors = { ...errors, [data.field]: data.message };
        toast.error(data.message, 'Validasi Pendaftaran');
      } else {
        const msg = data?.message || 'Gagal mendaftarkan akun. Silakan coba kembali.';
        serverError = msg;
        toast.error(msg, 'Pendaftaran Gagal');
      }
    } finally {
      isSubmitting = false;
    }
  }

  function unlock(e) {
    if (e.currentTarget?.hasAttribute('readonly')) {
      e.currentTarget.removeAttribute('readonly');
    }
  }

  const field =
    'w-full h-[52px] px-4 rounded-xl border bg-white text-base sm:text-[15px] text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow] disabled:opacity-65';
  const fieldOk = 'border-slate-300';
  const fieldBad = 'border-rose-400 bg-rose-50/40';
  const label = 'block text-sm font-semibold text-ink mb-2';
</script>

<div class="min-h-screen">
  <div class="max-w-3xl mx-auto px-4 sm:px-8 pt-5 sm:pt-12 pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:pb-16">
    <div class="flex items-center justify-between gap-4 mb-6 sm:mb-8">
      <a
        href="/login"
        use:link
        class="inline-flex items-center gap-2 min-h-[44px] text-sm font-semibold text-muted hover:text-ink group"
      >
        <ArrowLeft class="w-4 h-4 shrink-0 transition-transform duration-300 ease-out group-hover:-translate-x-1" />
        <span>Kembali ke halaman masuk</span>
      </a>
      <Logo size={32} />
    </div>

    <div data-stagger class="space-y-5 sm:space-y-6">
      <div class="board register-board on-dark rounded-3xl sm:rounded-[28px] p-6 sm:p-10 md:p-12">
        <!-- Latar Garis Gelombang Denyut Jantung (ECG Monitor) -->
        <svg
          aria-hidden="true"
          viewBox="0 0 900 120"
          preserveAspectRatio="none"
          class="pointer-events-none absolute inset-x-0 bottom-1 z-0 w-full h-20 sm:h-24 opacity-90"
        >
          <defs>
            <linearGradient id="register-ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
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
            stroke="url(#register-ecg-pulse-grad)"
            stroke-width="2.6"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>

        <div class="relative z-10">
          <span class="inline-flex items-center gap-2 rounded-full bg-white/10 ring-1 ring-white/15 px-3.5 py-1.5 text-xs font-bold tracking-wide text-signal">
            <span class="live-dot"></span>
            Pasien baru
          </span>
          <h1 class="font-heading text-[1.75rem] min-[380px]:text-[2rem] sm:text-5xl font-extrabold tracking-[-0.04em] leading-[1.06] sm:leading-[1.02] mt-4 sm:mt-5 max-w-xl">
            Daftar akun pasien
          </h1>
          <p class="text-sm sm:text-base text-white/75 mt-3 sm:mt-4 leading-relaxed max-w-lg">
            Isi data sesuai KTP. Akun akan diverifikasi petugas loket sebelum Anda bisa mengambil antrean.
          </p>
        </div>
      </div>

      {#if serverError}
        <div
          role="alert"
          class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-900 text-sm"
        >
          <AlertCircle class="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
          <span>{serverError}</span>
        </div>
      {/if}

      <div class="rounded-3xl sm:rounded-[28px] bg-white ring-1 ring-ink/[0.07] shadow-card p-5 sm:p-9">
        <form onsubmit={handleSubmit} autocomplete="off" class="space-y-8 sm:space-y-10" novalidate>
          <!-- 1. Identitas -->
          <fieldset class="space-y-4 sm:space-y-5">
            <legend class="flex items-center gap-3 mb-1 w-full">
              <span class="w-8 h-8 rounded-xl bg-tealMed-light text-tealMed ring-1 ring-tealMed/20 font-mono text-sm font-bold flex items-center justify-center shrink-0">1</span>
              <span class="font-heading text-base sm:text-lg font-bold text-ink">Identitas</span>
              <span class="flex-1 h-px bg-line"></span>
            </legend>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <div class="flex items-center justify-between mb-2">
                  <label for="reg-nik" class="text-sm font-semibold text-ink">NIK (16 digit)</label>
                  <span
                    class="font-mono text-xs font-semibold tabular-nums {form.nik.length === 16 ? 'text-emerald-700' : 'text-muted'}"
                  >
                    {form.nik.length}/16
                  </span>
                </div>
                <input
                  id="reg-nik"
                  type="text"
                  inputmode="numeric"
                  name="medipath_reg_nik"
                  autocomplete="off"
                  readonly
                  onfocus={unlock}
                  onclick={unlock}
                  maxlength="16"
                  disabled={isSubmitting}
                  value={form.nik}
                  oninput={(e) => (form.nik = e.target.value.replace(/\D/g, ''))}
                  placeholder="3275xxxxxxxxxxxx"
                  aria-invalid={errors.nik ? 'true' : undefined}
                  class="{field} font-mono {errors.nik ? fieldBad : fieldOk}"
                />
                {#if errors.nik}<p class="text-xs text-rose-700 mt-1.5">{errors.nik}</p>{/if}
              </div>

              <div>
                <label for="reg-nama" class={label}>Nama lengkap</label>
                <input
                  id="reg-nama"
                  type="text"
                  name="medipath_reg_fullname"
                  autocomplete="off"
                  readonly
                  onfocus={unlock}
                  onclick={unlock}
                  disabled={isSubmitting}
                  bind:value={form.nama_lengkap}
                  placeholder="Sesuai KTP"
                  aria-invalid={errors.nama_lengkap ? 'true' : undefined}
                  class="{field} {errors.nama_lengkap ? fieldBad : fieldOk}"
                />
                {#if errors.nama_lengkap}<p class="text-xs text-rose-700 mt-1.5">{errors.nama_lengkap}</p>{/if}
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-12 gap-4 sm:gap-5">
              <div class="sm:col-span-7">
                <span class={label}>Tanggal lahir</span>
                <DateField
                  id="reg-tgl-lahir"
                  bind:value={form.tanggal_lahir}
                  invalid={!!errors.tanggal_lahir || (Boolean(form.tanggal_lahir) && !isTanggalLahirValid(form.tanggal_lahir))}
                />
                {#if saranNik && (form.tanggal_lahir !== saranNik.iso || form.jenis_kelamin !== saranNik.jk)}
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onclick={pakaiSaranNik}
                    class="mt-2 inline-flex items-center gap-2 rounded-full bg-tealMed/10 hover:bg-tealMed/15 active:scale-[0.98] text-tealMed text-xs font-semibold px-3.5 py-2 min-h-[36px] transition"
                  >
                    Isi dari NIK: {saranNik.label} · {saranNik.jk}
                  </button>
                {/if}
                {#if errors.tanggal_lahir && !dateInputHas8Digits}
                  <p class="text-xs text-rose-700 mt-1.5">{errors.tanggal_lahir}</p>
                {:else if form.tanggal_lahir && !isTanggalLahirValid(form.tanggal_lahir)}
                  <p class="text-xs text-rose-700 mt-1.5">Usia minimal 17 tahun sesuai kepemilikan KTP.</p>
                {/if}
              </div>

              <div class="sm:col-span-5">
                <span class={label}>Jenis kelamin</span>
                <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Jenis kelamin">
                  {#each ['Laki-laki', 'Perempuan'] as jk (jk)}
                    <button
                      type="button"
                      role="radio"
                      disabled={isSubmitting}
                      aria-checked={form.jenis_kelamin === jk}
                      onclick={() => (form.jenis_kelamin = jk)}
                      class="h-[52px] px-3 rounded-xl border text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tealMed/15 {form.jenis_kelamin === jk
                        ? 'bg-tealMed text-white border-tealMed shadow-2xs'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'}"
                    >
                      {jk}
                    </button>
                  {/each}
                </div>
              </div>
            </div>
          </fieldset>

          <!-- 2. Kontak -->
          <fieldset class="space-y-4 sm:space-y-5">
            <legend class="flex items-center gap-3 mb-1 w-full">
              <span class="w-8 h-8 rounded-xl bg-tealMed-light text-tealMed ring-1 ring-tealMed/20 font-mono text-sm font-bold flex items-center justify-center shrink-0">2</span>
              <span class="font-heading text-base sm:text-lg font-bold text-ink">Kontak dan alamat</span>
              <span class="flex-1 h-px bg-line"></span>
            </legend>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label for="reg-hp" class={label}>Nomor telepon / WhatsApp</label>
                <input
                  id="reg-hp"
                  type="tel"
                  inputmode="tel"
                  name="medipath_reg_phone"
                  autocomplete="off"
                  readonly
                  onfocus={unlock}
                  onclick={unlock}
                  disabled={isSubmitting}
                  value={form.no_hp}
                  oninput={(e) => (form.no_hp = e.target.value.replace(/\D/g, ''))}
                  placeholder="0812xxxxxxxx"
                  aria-invalid={errors.no_hp ? 'true' : undefined}
                  class="{field} font-mono {errors.no_hp ? fieldBad : fieldOk}"
                />
                {#if errors.no_hp}<p class="text-xs text-rose-700 mt-1.5">{errors.no_hp}</p>{/if}
              </div>

              <div>
                <label for="reg-email" class={label}>Alamat email</label>
                <input
                  id="reg-email"
                  type="email"
                  name="medipath_reg_email"
                  autocomplete="off"
                  readonly
                  onfocus={unlock}
                  onclick={unlock}
                  disabled={isSubmitting}
                  bind:value={form.email}
                  placeholder="nama@email.com"
                  aria-invalid={errors.email ? 'true' : undefined}
                  class="{field} {errors.email ? fieldBad : fieldOk}"
                />
                {#if errors.email}<p class="text-xs text-rose-700 mt-1.5">{errors.email}</p>{/if}
              </div>
            </div>

            <div>
              <label for="reg-alamat" class={label}>Alamat domisili</label>
              <textarea
                id="reg-alamat"
                name="medipath_reg_address"
                rows="3"
                required
                disabled={isSubmitting}
                bind:value={form.alamat}
                placeholder="Nama jalan, RT/RW, kelurahan, kecamatan"
                aria-invalid={errors.alamat ? 'true' : undefined}
                class="w-full px-4 py-3 rounded-xl border bg-white text-base sm:text-[15px] text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow] disabled:opacity-65 {errors.alamat ? fieldBad : fieldOk}"
              ></textarea>
              {#if errors.alamat}<p class="text-xs text-rose-700 mt-1.5">{errors.alamat}</p>{/if}
            </div>
          </fieldset>

          <!-- 3. Akun -->
          <fieldset class="space-y-4 sm:space-y-5">
            <legend class="flex items-center gap-3 mb-1 w-full">
              <span class="w-8 h-8 rounded-xl bg-tealMed-light text-tealMed ring-1 ring-tealMed/20 font-mono text-sm font-bold flex items-center justify-center shrink-0">3</span>
              <span class="font-heading text-base sm:text-lg font-bold text-ink">Akun masuk</span>
              <span class="flex-1 h-px bg-line"></span>
            </legend>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
              <div>
                <label for="reg-username" class={label}>Username</label>
                <input
                  id="reg-username"
                  type="text"
                  name="medipath_reg_username"
                  autocomplete="off"
                  autocapitalize="none"
                  readonly
                  onfocus={unlock}
                  onclick={unlock}
                  disabled={isSubmitting}
                  value={form.username}
                  oninput={(e) => (form.username = e.target.value.toLowerCase().replace(/\s/g, ''))}
                  placeholder="ahmad.fauzi"
                  aria-invalid={errors.username ? 'true' : undefined}
                  class="{field} {errors.username ? fieldBad : fieldOk}"
                />
                {#if errors.username}<p class="text-xs text-rose-700 mt-1.5">{errors.username}</p>{/if}
              </div>

              <div>
                <label for="reg-password" class={label}>Kata sandi</label>
                <div class="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    name="medipath_reg_password"
                    autocomplete="new-password"
                    readonly
                    onfocus={unlock}
                    onclick={unlock}
                    disabled={isSubmitting}
                    bind:value={form.password}
                    placeholder="Minimal 6 karakter"
                    aria-invalid={errors.password ? 'true' : undefined}
                    class="{field} pr-12 {errors.password ? fieldBad : fieldOk}"
                  />
                  <button
                    type="button"
                    onclick={() => (showPassword = !showPassword)}
                    aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                    aria-pressed={showPassword}
                    class="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-500 hover:text-ink transition-colors"
                  >
                    {#if showPassword}
                      <EyeOff class="w-[18px] h-[18px]" />
                    {:else}
                      <Eye class="w-[18px] h-[18px]" />
                    {/if}
                  </button>
                </div>
                {#if errors.password}<p class="text-xs text-rose-700 mt-1.5">{errors.password}</p>{/if}
              </div>
            </div>
          </fieldset>

          <div class="space-y-4 pt-1">
            <button
              type="submit"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
              class="w-full h-[54px] rounded-2xl bg-tealMed hover:bg-tealMed/90 active:scale-[0.99] text-white text-base font-semibold shadow-sm inline-flex items-center justify-center gap-2 transition-all duration-150 disabled:opacity-65 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tealMed/25"
            >
              {#if isSubmitting}
                <Loader2 class="w-5 h-5 animate-spin shrink-0" />
                <span>Menyimpan pendaftaran...</span>
              {:else}
                <span>Daftar akun pasien</span>
              {/if}
            </button>

            <p class="text-center text-sm text-muted">
              Sudah punya akun?
              <a href="/login" use:link class="text-tealMed font-semibold link-draw">Masuk di sini</a>
            </p>
          </div>
        </form>
      </div>
    </div>
  </div>
</div>

<style>
  /* Hilangkan garis EKG pita lama dari .board::before agar tidak bertumpuk */
  :global(.board.register-board)::before {
    content: none !important;
    display: none !important;
  }
</style>