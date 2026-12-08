<script>
  import {
    AlertCircle,
    Eye,
    EyeOff,
    ArrowRight,
    ArrowLeft,
    ShieldCheck,
    User,
    Lock,
    KeyRound,
    BadgeCheck,
    CheckCircle2,
    X,
    Ticket,
    Stethoscope,
    Pill,
    Clock,
  } from '@lucide/svelte';
  import Logo from '../../components/Logo.svelte';
  import api from '../../lib/api.js';
  import { loginUser, homeByRole } from '../../lib/auth.svelte.js';
  import { navigate, link } from '../../lib/router.svelte.js';
  import toast from '../../lib/toast.svelte.js';

  let identifier = $state('');
  let password = $state('');
  let showPassword = $state(false);
  let errorMsg = $state('');
  let isSubmitting = $state(false);

  // State Modal Lupa Kata Sandi (berlaku untuk Pasien, Admin Loket, Dokter, dan Apoteker)
  let showForgotModal = $state(false);
  let forgotStep = $state(1); // 1 = Verifikasi identitas, 2 = Buat kata sandi baru
  let forgotIdentifier = $state('');
  let forgotIdentityNumber = $state('');
  let verifiedAccount = $state(null);
  let newPassword = $state('');
  let confirmNewPassword = $state('');
  let showNewPassword = $state(false);
  let showConfirmNewPassword = $state(false);
  let forgotError = $state('');
  let forgotErrorField = $state(''); // 'identifier' | 'identityNumber' | 'both' | ''
  let forgotLoading = $state(false);

  const ROLE_LABELS = {
    pasien: 'Pasien',
    admin_loket: 'Admin Loket',
    admin: 'Admin Loket',
    loket: 'Admin Loket',
    dokter: 'Dokter',
    apoteker: 'Apoteker',
    farmasi: 'Apoteker',
  };

  function formatRoleLabel(role) {
    if (!role) return 'Pengguna';
    return ROLE_LABELS[String(role).toLowerCase()] || role;
  }

  function openForgotModal() {
    const typed = identifier.trim();
    forgotStep = 1;
    if (/^\d{16}$/.test(typed)) {
      forgotIdentifier = '';
      forgotIdentityNumber = typed;
    } else {
      forgotIdentifier = typed;
      forgotIdentityNumber = '';
    }
    verifiedAccount = null;
    newPassword = '';
    confirmNewPassword = '';
    showNewPassword = false;
    showConfirmNewPassword = false;
    forgotError = '';
    forgotErrorField = '';
    showForgotModal = true;
  }

  function closeForgotModal() {
    if (forgotLoading) return;
    showForgotModal = false;
    forgotError = '';
    forgotErrorField = '';
  }

  function handleWindowKeydown(e) {
    if (e.key === 'Escape' && showForgotModal && !forgotLoading) {
      closeForgotModal();
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    errorMsg = '';

    if (!identifier.trim() || !password) {
      errorMsg = 'Email / Username / NIK dan Kata Sandi wajib diisi.';
      return;
    }

    isSubmitting = true;
    try {
      const res = await api.post('/auth/login', { identifier, password });
      const { token, user } = res.data;
      loginUser(token, user);
      navigate(homeByRole[user.role] || '/');
    } catch (err) {
      errorMsg = err.response?.data?.message || 'Gagal masuk ke sistem. Periksa koneksi server.';
    } finally {
      isSubmitting = false;
    }
  }

  async function handleVerifyIdentity(e) {
    e.preventDefault();
    forgotError = '';
    forgotErrorField = '';

    if (!forgotIdentifier.trim() && !forgotIdentityNumber.trim()) {
      forgotError = 'Email/Username dan NIK atau NIP wajib diisi.';
      forgotErrorField = 'both';
      toast.error(forgotError);
      return;
    }
    if (!forgotIdentifier.trim()) {
      forgotError = 'Email atau Username wajib diisi.';
      forgotErrorField = 'identifier';
      toast.error(forgotError);
      return;
    }
    if (!forgotIdentityNumber.trim()) {
      forgotError = 'NIK (Pasien) atau NIP (Petugas) wajib diisi.';
      forgotErrorField = 'identityNumber';
      toast.error(forgotError);
      return;
    }

    forgotLoading = true;
    try {
      const res = await api.post('/auth/lupa-password/verifikasi', {
        identifier: forgotIdentifier.trim(),
        identityNumber: forgotIdentityNumber.trim(),
      });

      verifiedAccount = res.data.user;
      forgotStep = 2;
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Data akun tidak cocok. Periksa kembali input Anda.';
      forgotError = msg;
      forgotErrorField = err.response?.data?.field || 'both';
      toast.error(msg);
    } finally {
      forgotLoading = false;
    }
  }

  async function handleResetPassword(e) {
    e.preventDefault();
    forgotError = '';

    if (newPassword.length < 6) {
      forgotError = 'Kata sandi baru minimal 6 karakter.';
      toast.error(forgotError);
      return;
    }

    if (newPassword !== confirmNewPassword) {
      forgotError = 'Konfirmasi kata sandi baru tidak cocok.';
      toast.error(forgotError);
      return;
    }

    forgotLoading = true;
    try {
      const res = await api.post('/auth/lupa-password/reset', {
        identifier: forgotIdentifier.trim(),
        identityNumber: forgotIdentityNumber.trim(),
        newPassword,
      });

      identifier = forgotIdentifier.trim();
      password = '';
      errorMsg = '';
      showForgotModal = false;
      toast.success(
        res.data?.message || 'Kata sandi berhasil diperbarui. Silakan masuk dengan kata sandi baru.'
      );
    } catch (err) {
      const msg = err.response?.data?.message || 'Gagal memperbarui kata sandi.';
      forgotError = msg;
      toast.error(msg);
    } finally {
      forgotLoading = false;
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="min-h-dvh flex flex-col lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
  <!-- Sisi hero: ringkas sebagai header di mobile, tampil penuh di desktop -->
  <section
    aria-label="Tentang MediPath"
    class="board login-board on-dark relative overflow-hidden px-4 sm:px-8 lg:px-10 xl:px-14 py-3.5 sm:py-4 lg:py-6 lg:pb-24 flex flex-col justify-between gap-6 lg:min-h-dvh"
  >
    <!-- Latar Garis Gelombang Denyut Jantung (ECG Monitor - identik DetailAkunPage) -->
    <svg
      aria-hidden="true"
      viewBox="0 0 900 120"
      preserveAspectRatio="none"
      class="pointer-events-none absolute inset-x-0 bottom-0 lg:bottom-1 z-0 w-full h-12 sm:h-16 lg:h-24 opacity-65 lg:opacity-90"
    >
      <defs>
        <linearGradient id="login-ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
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
        stroke="url(#login-ecg-pulse-grad)"
        stroke-width="2.6"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>

    <div class="relative z-10 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <Logo size={38} tone="light" />
        <div class="leading-none min-w-0">
          <span class="font-heading font-extrabold text-[1.1rem] sm:text-[1.25rem] tracking-tight block">
            MediPath
          </span>
          <span class="text-[11px] sm:text-xs font-medium text-white/75 mt-1 block truncate">
            UPTD Puskesmas Jatirangga
          </span>
        </div>
      </div>

      <span
        class="inline-flex items-center gap-2 sm:gap-2.5 rounded-full bg-white/10 ring-1 ring-white/20 px-3 sm:pl-3.5 sm:pr-4 py-1.5 sm:py-2 text-xs sm:text-[13px] shrink-0"
      >
        <span class="live-dot shrink-0"></span>
        <span class="hidden sm:inline text-white/75">Loket buka</span>
        <span class="font-mono font-bold tabular-nums text-signal">07.30–14.30</span>
      </span>
    </div>

    <div class="hidden lg:block relative z-10 space-y-5 xl:space-y-7 my-auto" data-stagger>
      <div class="space-y-3 sm:space-y-4 max-w-xl">
        <span class="inline-flex items-center gap-2 text-[11px] sm:text-[12px] font-bold uppercase tracking-[0.16em] text-signal">
          <span class="w-6 h-px bg-signal"></span>
          Layanan poliklinik digital
        </span>
        <h2 class="font-heading text-[1.75rem] sm:text-4xl lg:text-[clamp(1.85rem,2.8vw,2.7rem)] font-extrabold leading-[1.14] tracking-[-0.02em]">
          Dari antrean sampai obat, <span class="text-signal">satu alur</span> yang bisa Anda pantau.
        </h2>
        <p class="text-sm sm:text-[15px] text-white/75 leading-relaxed max-w-md [@media(max-height:700px)]:hidden">
          Ambil nomor dari rumah, lihat giliran Anda langsung, dan tahu kapan obat siap diambil.
        </p>
      </div>

      <div class="grid sm:grid-cols-[14.5rem_minmax(0,1fr)] gap-3 items-stretch">
        <!-- Pratinjau tiket: contoh tampilan antrean pasien -->
        <div
          class="hidden sm:flex flex-col rounded-3xl bg-white text-ink p-4 [@media(max-height:700px)]:p-3 shadow-dock rotate-[-2deg] hover:rotate-0 transition-transform duration-500 ease-spring"
          aria-hidden="true"
        >
          <div class="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
            <span class="whitespace-nowrap">Nomor antrean</span>
            <span class="inline-flex [@media(max-height:700px)]:hidden items-center gap-1.5 text-tealMed">
              <span class="live-dot"></span>Langsung
            </span>
          </div>
          <p class="queue-number text-[2.75rem] [@media(max-height:700px)]:text-[2rem] text-tealMed mt-2 [@media(max-height:700px)]:mt-1">
            A-012
          </p>
          <div class="mt-auto pt-4 [@media(max-height:700px)]:pt-2">
            <div class="flex items-center justify-between rounded-2xl bg-slate-50 px-3.5 py-2.5 text-xs">
              <span class="text-muted font-medium">Poli Umum</span>
              <span class="font-bold text-amber-700">3 antrean lagi</span>
            </div>
            <div class="mt-3 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div class="h-full w-2/3 rounded-full bg-gradient-to-r from-teal-500 to-sky-400"></div>
            </div>
          </div>
        </div>

        <ol class="grid gap-2.5 [@media(max-height:700px)]:gap-2">
          {#each [
            { t: 'Ambil nomor antrean', d: 'Pilih poliklinik dan lihat giliran langsung.', i: Ticket },
            { t: 'Diperiksa dokter', d: 'Catatan tersimpan dan diteruskan ke farmasi.', i: Stethoscope },
            { t: 'Ambil obat', d: 'Pantau penyiapan obat sampai siap diambil.', i: Pill },
          ] as step, n (step.t)}
            {@const Icon = step.i}
            <li
              class="group flex items-center gap-3.5 rounded-2xl bg-white/[0.09] ring-1 ring-white/15 px-3.5 py-2.5 sm:py-3 transition-[transform,background-color] duration-300 ease-out hover:translate-x-1 hover:bg-white/[0.14]"
            >
              <span class="w-9 h-9 sm:w-10 sm:h-10 shrink-0 rounded-xl bg-white/15 flex items-center justify-center text-signal">
                <Icon class="w-[18px] h-[18px] sm:w-5 sm:h-5" />
              </span>
              <div class="min-w-0">
                <p class="font-bold text-[13px] sm:text-sm leading-snug">{step.t}</p>
                <p class="text-xs text-white/70 leading-snug mt-0.5 [@media(max-height:700px)]:hidden">{step.d}</p>
              </div>
              <span class="ml-auto font-mono text-xs font-bold text-white/45">0{n + 1}</span>
            </li>
          {/each}
        </ol>
      </div>
    </div>
  </section>

  <!-- Sisi formulir -->
  <section class="flex-1 flex items-start sm:items-center justify-center px-4 sm:px-10 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:py-8 lg:py-6 relative">
    <div class="w-full max-w-[24.5rem]">
      <div data-stagger class="rounded-[26px] bg-white ring-1 ring-ink/[0.07] shadow-card p-5 sm:p-8">
        <div class="mb-4 sm:mb-6">
          <span class="inline-flex items-center gap-1.5 rounded-full bg-tealMed-light text-tealMed text-[11px] font-bold uppercase tracking-[0.14em] px-3 py-1.5">
            <ShieldCheck class="w-3.5 h-3.5" /> Portal pelayanan
          </span>
          <h1 class="font-heading text-[1.75rem] sm:text-[2.1rem] font-extrabold text-ink tracking-[-0.03em] leading-none mt-2.5 sm:mt-3">
            Masuk
          </h1>
          <p class="text-xs sm:text-sm text-muted mt-1.5 sm:mt-2 leading-relaxed">
            Untuk pasien, admin loket, dokter, dan apoteker.
          </p>
        </div>

        {#if errorMsg}
          <div
            role="alert"
            class="mb-4 sm:mb-5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-900 text-sm"
          >
            <AlertCircle class="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
            <span>{errorMsg}</span>
          </div>
        {/if}

        <form onsubmit={handleSubmit} autocomplete="off" class="space-y-3.5 sm:space-y-4" novalidate>
          <div>
            <label for="login-identifier" class="block text-sm font-bold text-ink mb-1.5 sm:mb-2">
              Email, username, atau NIK
            </label>
            <div class="relative group">
              <User
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400 transition-colors group-focus-within:text-tealMed pointer-events-none"
              />
              <input
                id="login-identifier"
                type="text"
                name="medipath_identifier"
                autocomplete="off"
                bind:value={identifier}
                placeholder="ahmad.fauzi atau 16 digit NIK"
                class="w-full min-h-[46px] sm:min-h-[48px] pl-12 pr-4 rounded-2xl border border-slate-300 bg-white text-base text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow]"
              />
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between gap-2 mb-1.5 sm:mb-2">
              <label for="login-password" class="block text-sm font-bold text-ink">Kata sandi</label>
              <button
                type="button"
                onclick={openForgotModal}
                class="text-xs sm:text-[13px] font-bold text-tealMed hover:text-tealMed-hover transition-colors cursor-pointer"
              >
                Lupa kata sandi?
              </button>
            </div>
            <div class="relative group">
              <Lock
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400 transition-colors group-focus-within:text-tealMed pointer-events-none"
              />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                name="medipath_password"
                autocomplete="new-password"
                bind:value={password}
                placeholder="Masukkan kata sandi"
                class="w-full min-h-[46px] sm:min-h-[48px] pl-12 pr-14 rounded-2xl border border-slate-300 bg-white text-base text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow]"
              />
              <button
                type="button"
                onclick={() => (showPassword = !showPassword)}
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                aria-pressed={showPassword}
                class="absolute inset-y-0 right-0 w-14 flex items-center justify-center text-slate-500 hover:text-tealMed"
              >
                {#if showPassword}
                  <EyeOff class="w-5 h-5" />
                {:else}
                  <Eye class="w-5 h-5" />
                {/if}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            class="group w-full min-h-[46px] sm:min-h-[48px] rounded-2xl bg-tealMed text-white text-base inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{isSubmitting ? 'Memeriksa akun...' : 'Masuk'}</span>
            {#if !isSubmitting}
              <ArrowRight class="w-[18px] h-[18px] transition-transform duration-300 ease-out group-hover:translate-x-1" />
            {/if}
          </button>
        </form>

        <div class="mt-4 sm:mt-6 pt-3.5 sm:pt-5 border-t border-ink/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-2 text-sm">
          <span class="text-muted">Pasien baru dan belum punya akun?</span>
          <a href="/register" use:link class="min-h-[40px] sm:min-h-0 inline-flex items-center font-bold text-tealMed hover:text-tealMed-hover link-draw self-start">
            Daftar akun pasien
          </a>
        </div>
      </div>

      <p class="mt-3.5 sm:mt-4 px-2 flex items-start gap-2 text-xs sm:text-[13px] text-muted leading-relaxed">
        <Clock class="w-4 h-4 text-tealMed shrink-0 mt-0.5" />
        <span>Sesi tiap tab terpisah demi keamanan data medis. Loket buka 07.30–14.30 WIB.</span>
      </p>
    </div>
  </section>
</div>

<!-- Modal Lupa Kata Sandi (Berlaku untuk Pasien, Admin Loket, Dokter, dan Apoteker) -->
{#if showForgotModal}
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="forgot-modal-title"
    class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/50 backdrop-blur-[2px]"
  >
    <button
      type="button"
      aria-label="Tutup dialog"
      onclick={closeForgotModal}
      class="fixed inset-0 w-full h-full cursor-default"
    ></button>

    <div class="relative z-10 w-full max-w-[25rem] rounded-[26px] bg-white ring-1 ring-ink/[0.08] shadow-dock p-5 sm:p-7">
      <div class="flex items-start justify-between gap-3 mb-4">
        <div>
          <span class="inline-flex items-center gap-1.5 rounded-full bg-tealMed-light text-tealMed text-[11px] font-bold uppercase tracking-[0.14em] px-3 py-1">
            <KeyRound class="w-3.5 h-3.5" /> Pemulihan akun
          </span>
          <h2 id="forgot-modal-title" class="font-heading text-xl sm:text-2xl font-extrabold text-ink tracking-[-0.02em] mt-2">
            {forgotStep === 1 ? 'Reset Kata Sandi' : 'Buat Kata Sandi Baru'}
          </h2>
          <p class="text-xs sm:text-sm text-muted mt-1 leading-relaxed">
            {forgotStep === 1
              ? 'Verifikasi identitas menggunakan Email/Username serta NIK (Pasien) atau NIP (Petugas).'
              : 'Identitas terverifikasi. Masukkan kata sandi baru untuk akun Anda.'}
          </p>
        </div>

        <button
          type="button"
          onclick={closeForgotModal}
          disabled={forgotLoading}
          aria-label="Tutup"
          class="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-ink hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
        >
          <X class="w-5 h-5" />
        </button>
      </div>

      {#if forgotError}
        <div
          role="alert"
          class="mb-4 p-3 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-900 text-xs sm:text-sm"
        >
          <AlertCircle class="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
          <span>{forgotError}</span>
        </div>
      {/if}

      {#if forgotStep === 1}
        <form onsubmit={handleVerifyIdentity} autocomplete="off" class="space-y-3.5" novalidate>
          <div>
            <label for="forgot-identifier" class="block text-sm font-bold text-ink mb-1.5">
              Email atau Username
            </label>
            <div class="relative group">
              <User
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] transition-colors pointer-events-none {forgotErrorField === 'identifier' || forgotErrorField === 'both'
                  ? 'text-rose-500'
                  : 'text-slate-400 group-focus-within:text-tealMed'}"
              />
              <input
                id="forgot-identifier"
                type="text"
                autocomplete="off"
                bind:value={forgotIdentifier}
                oninput={() => {
                  if (forgotErrorField === 'identifier' || forgotErrorField === 'both') {
                    forgotErrorField = '';
                  }
                }}
                placeholder="Contoh: ahmad.fauzi atau email"
                class="w-full min-h-[46px] pl-12 pr-4 rounded-2xl border bg-white text-sm sm:text-base text-ink placeholder:text-slate-400 focus:outline-none focus:ring-4 transition-[border-color,box-shadow] {forgotErrorField === 'identifier' || forgotErrorField === 'both'
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                  : 'border-slate-300 hover:border-slate-400 focus:ring-tealMed/15 focus:border-tealMed'}"
              />
            </div>
          </div>

          <div>
            <label for="forgot-identity-number" class="block text-sm font-bold text-ink mb-1.5">
              NIK (Pasien) atau NIP (Petugas)
            </label>
            <div class="relative group">
              <BadgeCheck
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] transition-colors pointer-events-none {forgotErrorField === 'identityNumber' || forgotErrorField === 'both'
                  ? 'text-rose-500'
                  : 'text-slate-400 group-focus-within:text-tealMed'}"
              />
              <input
                id="forgot-identity-number"
                type="text"
                inputmode="numeric"
                autocomplete="off"
                bind:value={forgotIdentityNumber}
                oninput={() => {
                  if (forgotErrorField === 'identityNumber' || forgotErrorField === 'both') {
                    forgotErrorField = '';
                  }
                }}
                placeholder="Masukkan 16 digit NIK atau NIP"
                class="w-full min-h-[46px] pl-12 pr-4 rounded-2xl border bg-white text-sm sm:text-base text-ink placeholder:text-slate-400 focus:outline-none focus:ring-4 transition-[border-color,box-shadow] {forgotErrorField === 'identityNumber' || forgotErrorField === 'both'
                  ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/15'
                  : 'border-slate-300 hover:border-slate-400 focus:ring-tealMed/15 focus:border-tealMed'}"
              />
            </div>
          </div>

          <div class="pt-1 flex items-center gap-2.5">
            <button
              type="button"
              onclick={closeForgotModal}
              disabled={forgotLoading}
              class="min-h-[46px] px-4 rounded-2xl border border-slate-300 text-sm font-bold text-ink hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={forgotLoading}
              class="flex-1 min-h-[46px] rounded-2xl bg-tealMed text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 hover:bg-tealMed-hover transition-colors cursor-pointer"
            >
              <span>{forgotLoading ? 'Memverifikasi...' : 'Verifikasi Akun'}</span>
              {#if !forgotLoading}
                <ArrowRight class="w-4 h-4" />
              {/if}
            </button>
          </div>
        </form>
      {:else}
        <form onsubmit={handleResetPassword} autocomplete="off" class="space-y-3.5" novalidate>
          {#if verifiedAccount}
            <div class="p-3 rounded-2xl bg-tealMed-light/70 border border-tealMed/20 flex items-center gap-3">
              <CheckCircle2 class="w-5 h-5 text-tealMed shrink-0" />
              <div class="min-w-0">
                <p class="text-sm font-bold text-ink truncate">{verifiedAccount.nama}</p>
                <p class="text-xs font-semibold text-tealMed">
                  Peran: {formatRoleLabel(verifiedAccount.role)}
                </p>
              </div>
            </div>
          {/if}

          <div>
            <label for="forgot-new-password" class="block text-sm font-bold text-ink mb-1.5">
              Kata sandi baru
            </label>
            <div class="relative group">
              <Lock
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400 transition-colors group-focus-within:text-tealMed pointer-events-none"
              />
              <input
                id="forgot-new-password"
                type={showNewPassword ? 'text' : 'password'}
                autocomplete="new-password"
                bind:value={newPassword}
                placeholder="Minimal 6 karakter"
                class="w-full min-h-[46px] pl-12 pr-12 rounded-2xl border border-slate-300 bg-white text-sm sm:text-base text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow]"
              />
              <button
                type="button"
                onclick={() => (showNewPassword = !showNewPassword)}
                aria-label={showNewPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                class="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-500 hover:text-tealMed"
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
            <label for="forgot-confirm-password" class="block text-sm font-bold text-ink mb-1.5">
              Ulangi kata sandi baru
            </label>
            <div class="relative group">
              <Lock
                class="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-slate-400 transition-colors group-focus-within:text-tealMed pointer-events-none"
              />
              <input
                id="forgot-confirm-password"
                type={showConfirmNewPassword ? 'text' : 'password'}
                autocomplete="new-password"
                bind:value={confirmNewPassword}
                placeholder="Ketik ulang kata sandi baru"
                class="w-full min-h-[46px] pl-12 pr-12 rounded-2xl border border-slate-300 bg-white text-sm sm:text-base text-ink placeholder:text-slate-400 hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-tealMed/15 focus:border-tealMed transition-[border-color,box-shadow]"
              />
              <button
                type="button"
                onclick={() => (showConfirmNewPassword = !showConfirmNewPassword)}
                aria-label={showConfirmNewPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                class="absolute inset-y-0 right-0 w-12 flex items-center justify-center text-slate-500 hover:text-tealMed"
              >
                {#if showConfirmNewPassword}
                  <EyeOff class="w-4 h-4" />
                {:else}
                  <Eye class="w-4 h-4" />
                {/if}
              </button>
            </div>
          </div>

          <div class="pt-1 flex items-center gap-2.5">
            <button
              type="button"
              onclick={() => {
                forgotStep = 1;
                forgotError = '';
                forgotErrorField = '';
              }}
              disabled={forgotLoading}
              class="min-h-[46px] px-3.5 rounded-2xl border border-slate-300 text-sm font-bold text-ink hover:bg-slate-50 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft class="w-4 h-4" />
              <span>Kembali</span>
            </button>
            <button
              type="submit"
              disabled={forgotLoading}
              class="flex-1 min-h-[46px] rounded-2xl bg-tealMed text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 hover:bg-tealMed-hover transition-colors cursor-pointer"
            >
              <span>{forgotLoading ? 'Menyimpan...' : 'Simpan Kata Sandi'}</span>
            </button>
          </div>
        </form>
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Hilangkan garis EKG pita lama dari .board::before agar tidak bertumpuk */
  :global(.board.login-board)::before {
    content: none !important;
    display: none !important;
  }
</style>