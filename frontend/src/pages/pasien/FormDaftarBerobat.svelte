<!-- frontend/src/pages/pasien/FormDaftarBerobat.svelte -->
<script>
  import { untrack } from 'svelte';
  import { mulaiPolling } from '../../lib/polling.js';
  import {
    ArrowLeft,
    Stethoscope,
    Smile,
    Heart,
    CheckCircle2,
    AlertCircle,
    Calendar,
    ShieldAlert,
    RefreshCw,
    Sparkles,
    Ticket,
    X,
    User,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { auth, updateUser } from '../../lib/auth.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { navigate, link } from '../../lib/router.svelte.js';
  import { scrollToEl } from '../../lib/scroll.js';

  const INFO_PELAYANAN_CACHE_KEY = 'medipath_info_pelayanan_cache';

  const fmtTanggalRingkas = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  function formatTanggalRingkas(val) {
    if (!val) return 'Hari Ini';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? 'Hari Ini' : fmtTanggalRingkas.format(d);
  }

  const daftarPoli = [
    {
      nama: 'Poli Umum',
      kode: 'Kode A',
      desc: 'Pemeriksaan kesehatan umum, demam, batuk/flu, hipertensi, dan konsultasi medis.',
      icon: Stethoscope,
      activeCard: 'bg-white border-tealMed ring-2 ring-tealMed/20 shadow-xs',
      activeIcon: 'bg-tealMed text-white',
      idleIcon: 'bg-teal-50 text-tealMed',
      checkColor: 'text-tealMed',
      badgeClass: 'bg-white text-tealMed border-teal-200',
      previewBox: 'bg-tealMed-light/70 border-teal-200 text-tealMed',
    },
    {
      nama: 'Poli Gigi',
      kode: 'Kode B',
      desc: 'Pemeriksaan sakit gigi, penambalan, pencabutan gigi, dan perawatan kesehatan mulut.',
      icon: Smile,
      activeCard: 'bg-white border-sky-600 ring-2 ring-sky-500/20 shadow-xs',
      activeIcon: 'bg-sky-600 text-white',
      idleIcon: 'bg-sky-50 text-sky-600',
      checkColor: 'text-sky-600',
      badgeClass: 'bg-white text-sky-700 border-sky-200',
      previewBox: 'bg-sky-50/85 border-sky-200 text-sky-700',
    },
    {
      nama: 'Poli KIA',
      kode: 'Kode C',
      desc: 'Kesehatan Ibu dan Anak, pemeriksaan kehamilan (ANC), imunisasi, dan KB.',
      icon: Heart,
      activeCard: 'bg-white border-rose-600 ring-2 ring-rose-500/20 shadow-xs',
      activeIcon: 'bg-rose-600 text-white',
      idleIcon: 'bg-rose-50 text-rose-600',
      checkColor: 'text-rose-600',
      badgeClass: 'bg-white text-rose-700 border-rose-200',
      previewBox: 'bg-rose-50/85 border-rose-200 text-rose-700',
    },
  ];

  const quickKeluhanOptions = [
    'Demam & batuk pilek',
    'Sakit gigi / gusi bengkak',
    'Kontrol kehamilan / KIA',
    'Cek tekanan darah & pusing',
  ];

  function createRequestKey() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
  }

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function extractJadwalMap(infoData) {
    const map = {};
    const list = Array.isArray(infoData?.poliklinik) ? infoData.poliklinik : [];
    list.forEach((p) => {
      if (p?.nama) map[p.nama] = p.jadwal;
    });
    return map;
  }

  function readCachedJadwalMap() {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.sessionStorage.getItem(INFO_PELAYANAN_CACHE_KEY);
      return raw ? extractJadwalMap(JSON.parse(raw)) : {};
    } catch {
      return {};
    }
  }

  function writeCachedInfoPelayanan(data) {
    if (!data || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(INFO_PELAYANAN_CACHE_KEY, JSON.stringify(data));
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  const todayIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 31 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const initialVerified = untrack(() =>
    auth.user?.is_verified !== undefined ? Number(auth.user.is_verified) : 1
  );

  let poliTujuan = $state('');
  let tanggalKunjungan = $state(todayIso);
  let keluhanAwal = $state('');
  let jadwalMap = $state(readCachedJadwalMap());
  let errorMsg = $state('');
  let fieldErrors = $state({
    poli: '',
    tanggal: '',
    keluhan: '',
  });
  let isSubmitting = $state(false);
  let submitLock = false;
  let doubleClickDetected = false;
  let idempotencyKey = createRequestKey();

  let verifiedFlag = $state(initialVerified);
  let prevVerified = initialVerified;
  let checkingVerify = $state(false);
  let warned = false;
  let formTopEl = $state(null);

  const user = $derived(auth.user);
  const isUnverifiedPasien = $derived(user?.role === 'pasien' && Number(verifiedFlag) === 0);

  async function syncVerificationStatus(manualTrigger = false, signal = null) {
    if (auth.user?.role !== 'pasien') return;
    if (manualTrigger) checkingVerify = true;
    try {
      const res = await api.get('/auth/profile', signal ? { signal } : undefined);
      if (signal?.aborted) return;

      const latestVerified = res.data?.is_verified !== undefined ? Number(res.data.is_verified) : 1;
      verifiedFlag = latestVerified;
      if (Number(auth.user?.is_verified) !== latestVerified) {
        updateUser({ is_verified: latestVerified });
      }

      if (prevVerified === 0 && latestVerified === 1) {
        toast.success(
          'Identitas akun Anda telah diverifikasi oleh Admin Loket. Silakan ambil nomor antrean.',
          'Akun Sudah Terverifikasi'
        );
      } else if (latestVerified === 1 && manualTrigger) {
        toast.success(
          'Identitas akun Anda sudah terverifikasi. Silakan lengkapi formulir pendaftaran.',
          'Akun Sudah Terverifikasi'
        );
      } else if (latestVerified === 0 && manualTrigger) {
        toast.info(
          'Akun masih menunggu persetujuan Admin Loket. Silakan tunjukkan KTP ke petugas loket jika sudah di puskesmas.',
          'Menunggu Verifikasi Loket'
        );
      }

      prevVerified = latestVerified;
    } catch (err) {
      if (!isAbortError(err)) {
        // Abaikan jika profil gagal dimuat sementara
      }
    } finally {
      if (manualTrigger) checkingVerify = false;
    }
  }

  $effect(() => {
    const controller = new AbortController();

    const runInitialSync = () => {
      if (controller.signal.aborted) return;
      syncVerificationStatus(false, controller.signal);

      api
        .get('/antrean/info-pelayanan', { signal: controller.signal })
        .then((res) => {
          if (controller.signal.aborted || !res.data) return;
          writeCachedInfoPelayanan(res.data);
          const nextMap = extractJadwalMap(res.data);
          const changed = Object.keys(nextMap).some((k) => nextMap[k] !== jadwalMap[k]);
          if (changed) {
            jadwalMap = nextMap;
          }
        })
        .catch(() => {});
    };

    const perluCepat = untrack(() => Number(verifiedFlag) === 0);
    if (perluCepat) {
      runInitialSync();
      return () => controller.abort();
    }

    const gunakanIdle = typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function';
    const timer = gunakanIdle
      ? window.requestIdleCallback(runInitialSync, { timeout: 2200 })
      : setTimeout(runInitialSync, 1500);

    return () => {
      if (gunakanIdle) {
        window.cancelIdleCallback(timer);
      } else {
        clearTimeout(timer);
      }
      controller.abort();
    };
  });

  // Polling hanya dijalankan apabila akun pasien masih menunggu verifikasi
  $effect(() => {
    if (!isUnverifiedPasien) return;
    return mulaiPolling((signal) => syncVerificationStatus(false, signal));
  });

  $effect(() => {
    if (isUnverifiedPasien && !warned) {
      warned = true;
      toast.warning(
        'Akun Anda belum diverifikasi oleh Admin Loket. Pendaftaran antrean dibuka setelah identitas KTP/NIK diverifikasi.',
        'Akun Belum Diverifikasi'
      );
    }
  });

  function notifyDoubleSubmitBlocked() {
    if (!doubleClickDetected) {
      doubleClickDetected = true;
      toast.warning(
        'Klik kedua terdeteksi dan otomatis ditahan agar tidak terjadi antrean ganda.',
        'Klik Ganda Dicegah'
      );
    }
  }

  function handleSelectPoli(namaPoli) {
    if (submitLock || isSubmitting) return;
    poliTujuan = poliTujuan === namaPoli ? '' : namaPoli;
    if (poliTujuan) {
      fieldErrors.poli = '';
    }
  }

  function handleAddKeluhanChip(chipText) {
    if (submitLock || isSubmitting) return;
    const trimmed = keluhanAwal.trim();
    if (!trimmed) {
      keluhanAwal = chipText;
      fieldErrors.keluhan = '';
      return;
    }
    if (trimmed.toLowerCase().includes(chipText.toLowerCase())) return;
    keluhanAwal = `${trimmed}, ${chipText.toLowerCase()}`;
    fieldErrors.keluhan = '';
  }

  function scrollToTop() {
    scrollToEl(formTopEl, { offset: -96 });
  }

  async function handleSubmit(e) {
    e.preventDefault();
    e.stopPropagation();

    if (submitLock || isSubmitting) {
      notifyDoubleSubmitBlocked();
      return;
    }

    errorMsg = '';
    fieldErrors = { poli: '', tanggal: '', keluhan: '' };

    if (isUnverifiedPasien) {
      const msg =
        'Akun Anda belum diverifikasi oleh Admin Loket sehingga belum dapat mengambil nomor antrean berobat.';
      errorMsg = msg;
      toast.warning(msg, 'Akses Antrean Dibatasi');
      scrollToTop();
      return;
    }

    let hasError = false;
    const isPastDate = Boolean(tanggalKunjungan && tanggalKunjungan < todayIso);

    if (!poliTujuan) {
      fieldErrors.poli = 'Poliklinik tujuan wajib dipilih terlebih dahulu.';
      hasError = true;
    }

    if (!tanggalKunjungan || isPastDate) {
      fieldErrors.tanggal = !tanggalKunjungan
        ? 'Tanggal kunjungan wajib dipilih.'
        : 'Tanggal kunjungan tidak boleh sebelum hari ini (otomatis dikembalikan ke hari ini).';
      if (isPastDate) {
        tanggalKunjungan = todayIso;
      }
      hasError = true;
    }

    if (!keluhanAwal.trim()) {
      fieldErrors.keluhan = 'Keluhan awal wajib diisi agar dokter dapat menyiapkan pemeriksaan.';
      hasError = true;
    }

    if (hasError) {
      if (isPastDate) {
        errorMsg = 'Tanggal kunjungan kemarin ditolak. Tanggal kunjungan telah dikembalikan ke hari ini.';
        toast.warning(
          'Tanggal kunjungan tidak boleh sebelum hari ini. Tanggal otomatis dikembalikan ke hari ini.',
          'Tanggal Kunjungan Tidak Valid'
        );
      } else {
        errorMsg = 'Mohon lengkapi kolom yang ditandai merah sebelum mengirim pendaftaran.';
        toast.warning('Periksa kembali kolom yang masih kosong atau belum dipilih.', 'Data Belum Lengkap');
      }
      scrollToTop();
      return;
    }

    doubleClickDetected = false;
    submitLock = true;
    isSubmitting = true;
    let isRedirecting = false;
    const submitStartedAt = Date.now();

    try {
      const res = await api.post(
        '/antrean/daftar',
        {
          poli_tujuan: poliTujuan,
          tanggal_kunjungan: tanggalKunjungan,
          keluhan_awal: keluhanAwal.trim(),
        },
        {
          headers: {
            'X-Idempotency-Key': idempotencyKey,
          },
        }
      );

      const elapsed = Date.now() - submitStartedAt;
      if (elapsed < 650) {
        await new Promise((resolve) => setTimeout(resolve, 650 - elapsed));
      }

      const nomor = res.data?.data?.no_antrean || '';
      if (doubleClickDetected) {
        toast.success(
          nomor
            ? `Nomor antrean ${nomor} (${poliTujuan}) diterbitkan. Klik ganda berhasil ditahan (hanya 1 antrean tersimpan).`
            : 'Pendaftaran berhasil disimpan. Klik ganda berhasil ditahan.',
          'Antrean Terbit • Klik Ganda Dicegah'
        );
      } else {
        toast.success(
          nomor
            ? `Nomor antrean Anda adalah ${nomor} (${poliTujuan}).`
            : res.data?.message || 'Pendaftaran berobat berhasil disimpan!',
          'Antrean Berhasil Diterbitkan'
        );
      }

      isRedirecting = true;
      navigate('/pasien', { replace: true });
    } catch (err) {
      const msg =
        err.response?.data?.message || 'Gagal mendaftarkan antrean. Periksa kembali data Anda.';
      if (err.response?.data?.code === 'ACCOUNT_UNVERIFIED') {
        verifiedFlag = 0;
        prevVerified = 0;
        updateUser({ is_verified: 0 });
      }
      errorMsg = msg;
      toast.error(msg, 'Pendaftaran Gagal');
      idempotencyKey = createRequestKey();
      scrollToTop();
    } finally {
      if (!isRedirecting) {
        doubleClickDetected = false;
        submitLock = false;
        isSubmitting = false;
      }
    }
  }

  const activePoli = $derived(daftarPoli.find((item) => item.nama === poliTujuan) || null);
  const ActivePoliIcon = $derived(activePoli?.icon ?? Stethoscope);
</script>

<div class="min-h-screen bg-clinical-grid flex flex-col">
  <main id="konten-utama" tabindex="-1" class="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-7 space-y-4 sm:space-y-5">
    <div class="flex items-center justify-between gap-3">
      <a
        href="/pasien"
        use:link
        class="min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-50 hover:text-ink shadow-2xs transition-all duration-200 group"
      >
        <ArrowLeft class="w-4 h-4 text-slate-500 transition-transform duration-300 ease-out group-hover:-translate-x-1" />
        <span>Kembali ke Beranda Pasien</span>
      </a>
    </div>

    <!-- Banner Header Pendaftaran dengan Gelombang Denyut Jantung ECG -->
    <div class="board daftar-board on-dark relative overflow-hidden rounded-3xl px-5 pt-5 pb-14 sm:px-8 sm:pt-7 sm:pb-16 text-white">
      <svg
        aria-hidden="true"
        viewBox="0 0 900 120"
        preserveAspectRatio="none"
        class="pointer-events-none absolute inset-x-0 bottom-0 z-0 w-full h-16 sm:h-24 opacity-90"
      >
        <defs>
          <linearGradient id="daftar-ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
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
          stroke="url(#daftar-ecg-pulse-grad)"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>

      <div class="relative z-10 space-y-2.5">
        <span
          class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 ring-1 ring-white/15 text-xs font-bold uppercase tracking-wider text-signal"
        >
          <Ticket class="w-3.5 h-3.5 shrink-0" />
          <span>Pendaftaran Online Poliklinik</span>
        </span>

        <h1 class="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
          Ambil Nomor Antrean Berobat
        </h1>

        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-white/80">
          <span class="inline-flex items-center gap-1.5 font-semibold text-white">
            <User class="w-3.5 h-3.5 text-signal shrink-0" />
            <span class="break-words">{user?.nama_lengkap || 'Pasien'}</span>
          </span>
          <span class="hidden sm:inline text-white/40">•</span>
          <span>Pilih poliklinik tujuan dan tuliskan keluhan awal Anda</span>
        </div>
      </div>
    </div>

    <!-- Kartu Formulir Utama -->
    <div
      bind:this={formTopEl}
      class="scroll-mt-24 bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-7 shadow-card space-y-5 sm:space-y-6"
    >
      {#if isUnverifiedPasien}
        <div
          class="p-4 sm:p-5 rounded-2xl bg-amber-50/90 border border-amber-300 border-l-4 border-l-amber-500 space-y-3"
        >
          <div class="flex items-start gap-3">
            <div
              class="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5"
            >
              <ShieldAlert class="w-5 h-5" />
            </div>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="font-heading font-bold text-sm sm:text-base text-amber-950">
                  Akun Menunggu Verifikasi Admin Loket
                </h2>
                <span
                  class="px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-900 text-[11px] font-bold"
                >
                  Belum Terverifikasi
                </span>
              </div>
              <p class="text-xs sm:text-sm text-amber-900/90 mt-1 leading-relaxed">
                Identitas kependudukan (NIK) akun baru perlu diverifikasi terlebih dahulu oleh Admin
                Loket Puskesmas Jatirangga sebelum Anda dapat mengambil nomor antrean berobat.
              </p>
            </div>
          </div>

          <div class="pl-0 sm:pl-12">
            <button
              type="button"
              disabled={checkingVerify}
              onclick={() => syncVerificationStatus(true)}
              class="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white text-xs font-semibold shadow-2xs transition-all disabled:opacity-60"
            >
              <RefreshCw class="w-3.5 h-3.5 {checkingVerify ? 'animate-spin' : ''}" />
              <span>{checkingVerify ? 'Memeriksa Status...' : 'Periksa Status Verifikasi'}</span>
            </button>
          </div>
        </div>
      {/if}

      {#if errorMsg}
        <div
          role="alert"
          class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-rose-800 text-xs sm:text-sm"
        >
          <AlertCircle class="w-4 h-4 mt-0.5 shrink-0 text-rose-600" />
          <span class="leading-relaxed">{errorMsg}</span>
        </div>
      {/if}

      <form onsubmit={handleSubmit} novalidate class="space-y-6">
        <!-- Langkah 1: Pilih Poliklinik -->
        <div class="space-y-2.5">
          <span id="label-pilih-poli" class="block text-sm font-bold text-ink">
            1. Pilih Poliklinik Tujuan <span class="text-rose-600">*</span>
          </span>
          <div
            role="group"
            aria-labelledby="label-pilih-poli"
            class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 {fieldErrors.poli
              ? 'p-2.5 rounded-2xl bg-rose-50/50 border border-rose-300'
              : ''}"
          >
            {#each daftarPoli as item (item.nama)}
              {@const Icon = item.icon}
              {@const selected = poliTujuan === item.nama}
              <button
                type="button"
                aria-pressed={selected}
                disabled={isSubmitting}
                onclick={() => handleSelectPoli(item.nama)}
                class="text-left p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] flex items-start gap-3.5 sm:flex-col sm:justify-between disabled:opacity-70 {selected
                  ? item.activeCard
                  : fieldErrors.poli
                    ? 'bg-white border-rose-300 hover:border-rose-400'
                    : 'bg-white border-slate-200 hover:border-slate-300'}"
              >
                <div class="w-full">
                  <div class="flex items-start sm:items-center justify-between gap-2.5 sm:mb-2.5">
                    <div class="flex items-center gap-3 sm:block min-w-0">
                      <div
                        class="w-10 h-10 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-200 {selected
                          ? item.activeIcon
                          : item.idleIcon}"
                      >
                        <Icon class="w-5 h-5" />
                      </div>
                      <p class="sm:hidden font-heading font-bold text-sm text-ink truncate">
                        {item.nama}
                      </p>
                    </div>

                    {#if selected}
                      <CheckCircle2 class="w-5 h-5 shrink-0 {item.checkColor}" />
                    {:else}
                      <span
                        class="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md border shrink-0 {item.badgeClass}"
                      >
                        {item.kode}
                      </span>
                    {/if}
                  </div>

                  <p class="hidden sm:block font-heading font-bold text-sm text-ink">{item.nama}</p>
                  <p class="text-[11px] sm:text-xs text-muted mt-1.5 sm:mt-1 leading-relaxed">
                    {item.desc}
                  </p>

                  {#if jadwalMap[item.nama]}
                    <p
                      class="text-[10px] sm:text-[11px] font-semibold text-slate-700 mt-2.5 pt-2 border-t border-slate-200/70"
                    >
                      {jadwalMap[item.nama]}
                    </p>
                  {/if}
                </div>
              </button>
            {/each}
          </div>

          {#if fieldErrors.poli}
            <p class="flex items-center gap-1.5 text-xs font-medium text-rose-600">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.poli}</span>
            </p>
          {/if}
        </div>

        <!-- Langkah 2: Tanggal Kunjungan + Pintasan Cepat -->
        <div class="space-y-2.5">
          <label for="tgl-kunjungan" class="block text-sm font-bold text-ink">
            2. Tanggal Kunjungan <span class="text-rose-600">*</span>
          </label>
          <div class="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div class="relative w-full sm:w-64">
              <Calendar class="w-4 h-4 text-sky-600 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="tgl-kunjungan"
                type="date"
                required
                disabled={isSubmitting}
                bind:value={tanggalKunjungan}
                oninput={() => (fieldErrors.tanggal = '')}
                class="w-full min-h-[46px] sm:min-h-[44px] pl-10 pr-3.5 py-2.5 rounded-xl border text-base sm:text-sm bg-white focus:outline-none focus:ring-2 transition-all disabled:opacity-70 {fieldErrors.tanggal
                  ? 'border-rose-500 focus:ring-rose-500/25 focus:border-rose-600'
                  : 'border-slate-300 focus:ring-sky-500/25 focus:border-sky-600'}"
              />
            </div>

            <div class="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                disabled={isSubmitting}
                onclick={() => {
                  tanggalKunjungan = todayIso;
                  fieldErrors.tanggal = '';
                }}
                class="min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold transition-all disabled:opacity-70 {tanggalKunjungan ===
                todayIso
                  ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                  : 'bg-sky-50/70 text-sky-800 border-sky-200 hover:bg-sky-100'}"
              >
                Hari Ini
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onclick={() => {
                  tanggalKunjungan = tomorrowIso;
                  fieldErrors.tanggal = '';
                }}
                class="min-h-[44px] px-4 py-2 rounded-xl border text-xs font-semibold transition-all disabled:opacity-70 {tanggalKunjungan ===
                tomorrowIso
                  ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                  : 'bg-sky-50/70 text-sky-800 border-sky-200 hover:bg-sky-100'}"
              >
                Besok
              </button>
            </div>
          </div>

          {#if fieldErrors.tanggal}
            <p class="flex items-center gap-1.5 text-xs font-medium text-rose-600">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.tanggal}</span>
            </p>
          {/if}
        </div>

        <!-- Langkah 3: Keluhan Utama + Chip Keluhan Cepat -->
        <div class="space-y-2.5">
          <label for="keluhan-awal" class="block text-sm font-bold text-ink">
            3. Keluhan Utama / Gejala yang Dirasakan <span class="text-rose-600">*</span>
          </label>
          <textarea
            id="keluhan-awal"
            rows="3"
            required
            disabled={isSubmitting}
            bind:value={keluhanAwal}
            oninput={() => {
              if (keluhanAwal.trim()) fieldErrors.keluhan = '';
            }}
            placeholder="Contoh: Demam sejak 2 hari lalu disertai batuk berdahak dan sakit kepala..."
            class="w-full p-3.5 sm:px-4 sm:py-3 rounded-2xl border text-base sm:text-sm leading-relaxed focus:outline-none focus:ring-2 transition-all disabled:opacity-70 {fieldErrors.keluhan
              ? 'border-rose-500 bg-rose-50/30 focus:ring-rose-500/25 focus:border-rose-600'
              : 'border-slate-300 focus:ring-tealMed/25 focus:border-tealMed'}"
          ></textarea>

          {#if fieldErrors.keluhan}
            <p class="flex items-center gap-1.5 text-xs font-medium text-rose-600">
              <AlertCircle class="w-3.5 h-3.5 shrink-0" />
              <span>{fieldErrors.keluhan}</span>
            </p>
          {/if}

          <div class="flex flex-wrap items-center gap-2 pt-0.5">
            {#each quickKeluhanOptions as chip (chip)}
              <button
                type="button"
                disabled={isSubmitting}
                onclick={() => handleAddKeluhanChip(chip)}
                class="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50/85 hover:bg-amber-100 text-amber-900 border border-amber-200/80 text-xs font-medium active:scale-95 transition-all disabled:opacity-70"
              >
                <Sparkles class="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>{chip}</span>
              </button>
            {/each}
          </div>
        </div>

        <!-- Pratinjau Ringkasan Tiket Antrean -->
        {#if activePoli}
          <div
            class="p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 transition-all duration-300 {activePoli.previewBox}"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors duration-300 {activePoli.activeIcon}"
              >
                <ActivePoliIcon class="w-5 h-5" />
              </div>
              <div class="min-w-0">
                <p class="text-[11px] font-bold uppercase tracking-wider opacity-85">
                  Ringkasan Pendaftaran • {activePoli.kode}
                </p>
                <p class="text-xs sm:text-sm font-bold text-ink truncate">
                  {activePoli.nama} • {formatTanggalRingkas(tanggalKunjungan)}
                </p>
              </div>
            </div>
            <span
              class="px-2.5 py-1 rounded-lg bg-white/90 border border-current/20 font-mono text-[11px] font-bold shrink-0"
            >
              {activePoli.kode}
            </span>
          </div>
        {:else}
          <div
            class="p-3.5 sm:p-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 text-xs sm:text-sm text-muted leading-relaxed"
          >
            Belum ada poliklinik yang dipilih. Silakan pilih salah satu poliklinik di atas.
          </div>
        {/if}

        <!-- Tombol Aksi -->
        <div class="pt-2 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
          <button
            type="submit"
            disabled={isUnverifiedPasien}
            aria-busy={isSubmitting}
            onclick={(e) => {
              if (submitLock || isSubmitting) {
                e.preventDefault();
                e.stopPropagation();
                notifyDoubleSubmitBlocked();
              }
            }}
            class="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-tealMed text-white font-semibold text-sm shadow-sm transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:opacity-50 disabled:cursor-not-allowed {isSubmitting
              ? 'opacity-75 cursor-wait'
              : 'hover:bg-tealMed-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] hover:shadow'}"
          >
            <Ticket class="w-4 h-4 shrink-0" />
            <span>
              {isUnverifiedPasien
                ? 'Menunggu Verifikasi Akun'
                : isSubmitting
                  ? 'Memproses Pendaftaran...'
                  : 'Konfirmasi & Ambil Nomor'}
            </span>
          </button>

          <a
            href="/pasien"
            use:link
            class="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-3 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-100/70 text-sm font-semibold text-rose-700 transition-colors"
          >
            <X class="w-4 h-4 shrink-0" />
            <span>Batal</span>
          </a>
        </div>
      </form>
    </div>
  </main>
</div>

<style>
  /* Hilangkan garis EKG pita lama dari .board::before agar tidak bertumpuk */
  :global(.board.daftar-board)::before {
    content: none !important;
    display: none !important;
  }

  :global(.board.daftar-board) {
    contain: layout style;
  }

  :global(.board.daftar-board .ecg-trace-line) {
    animation-delay: 1.8s;
  }
</style>