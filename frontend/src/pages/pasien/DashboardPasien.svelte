<!-- frontend/src/pages/pasien/DashboardPasien.svelte -->
<script>
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import { mulaiPolling } from '../../lib/polling.js';
  import {
    Plus,
    Clock,
    Pill,
    CheckCircle2,
    Calendar,
    FileText,
    RefreshCw,
    ArrowRight,
    Activity,
    Bell,
    Info,
    Users,
    ShieldAlert,
    Lock,
    Stethoscope,
    Smile,
    Heart,
    History,
    ChevronDown,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { auth, updateUser } from '../../lib/auth.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { link } from '../../lib/router.svelte.js';
  import { scrollToEl } from '../../lib/scroll.js';
  import StatusBadge from '../../components/StatusBadge.svelte';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const RIWAYAT_STEP = 10;
  const INFO_PELAYANAN_CACHE_KEY = 'medipath_info_pelayanan_cache';
  const PASIEN_STATUS_CACHE_PREFIX = 'medipath_pasien_status_cache';

  const fmtTanggalLengkap = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const fmtTanggalSingkat = new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  function formatTanggal(val, lengkap = false) {
    if (!val) return lengkap ? 'Hari Ini' : '-';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return lengkap ? 'Hari Ini' : '-';
    return lengkap ? fmtTanggalLengkap.format(d) : fmtTanggalSingkat.format(d);
  }

  const tahapanAlur = [
    { key: 'loket', label: '1. Antrean Loket', desc: 'Menunggu panggilan poliklinik' },
    { key: 'poli', label: '2. Pemeriksaan Dokter', desc: 'Konsultasi & diagnosis medis' },
    { key: 'farmasi', label: '3. Pengambilan Obat', desc: 'Penyiapan resep di apotek' },
  ];

  const poliVisualMap = {
    'Poli Umum': {
      icon: Stethoscope,
      cardClass: 'bg-white border-teal-200/85 hover:border-tealMed/60',
      iconWrap: 'bg-tealMed text-white',
      badgeClass: 'bg-white text-tealMed border-teal-200',
      ticketClass: 'bg-tealMed-light border-teal-200 text-tealMed',
    },
    'Poli Gigi': {
      icon: Smile,
      cardClass: 'bg-white border-sky-200/85 hover:border-sky-400',
      iconWrap: 'bg-sky-600 text-white',
      badgeClass: 'bg-white text-sky-700 border-sky-200',
      ticketClass: 'bg-sky-50 border-sky-200 text-sky-700',
    },
    'Poli KIA': {
      icon: Heart,
      cardClass: 'bg-white border-rose-200/85 hover:border-rose-400',
      iconWrap: 'bg-rose-600 text-white',
      badgeClass: 'bg-white text-rose-700 border-rose-200',
      ticketClass: 'bg-rose-50 border-rose-200 text-rose-700',
    },
  };

  function getPoliVisual(namaPoli) {
    return poliVisualMap[namaPoli] || poliVisualMap['Poli Umum'];
  }

  const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function getPasienStatusCacheKey(u) {
    const uid = u?.id_user ?? u?.id ?? u?.nik ?? u?.email;
    return uid ? `${PASIEN_STATUS_CACHE_PREFIX}_${uid}` : '';
  }

  function readCachedPasienStatus(u) {
    const key = getPasienStatusCacheKey(u);
    if (!key || typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function writeCachedPasienStatus(u, payload) {
    const key = getPasienStatusCacheKey(u);
    if (!key || !payload || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(key, JSON.stringify(payload));
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  function readCachedInfoPelayanan() {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(INFO_PELAYANAN_CACHE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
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

  function buildAntreanSignature(a) {
    if (!a) return 'none';
    const items = Array.isArray(a.items) ? a.items : [];
    const itemsSig = items
      .map((it) => `${it.id_detail || ''}:${it.nama_obat || ''}:${toBool(it.is_resep_luar) ? 1 : 0}`)
      .join(',');
    return [
      a.id_pendaftaran,
      a.no_antrean,
      a.poli_tujuan,
      a.status_antrean,
      a.id_resep || '',
      a.status_penyiapan || '',
      a.sisa_antrean ?? a.antrean_sebelumnya ?? a.jumlah_menunggu ?? 0,
      a.estimasi_menit ?? a.estimasi_waktu ?? '',
      a.pesan_notifikasi || '',
      a.catatan_resep_luar || '',
      a.call_seq || 0,
      a.called_at || '',
      itemsSig,
    ].join('|');
  }

  function buildRiwayatSignature(list) {
    return `${list.length}:${list
      .map(
        (r) =>
          `${r.id_pendaftaran}-${r.no_antrean}-${r.status_antrean}-${r.status_penyiapan || ''}-${r.catatan_resep_luar || ''}`
      )
      .join('|')}`;
  }

  function buildInfoSignature(info) {
    if (!info) return 'none';
    const polis = Array.isArray(info.poliklinik)
      ? info.poliklinik.map((p) => `${p.nama}:${p.kode}:${p.jadwal}`).join(',')
      : '';
    return `${info.nama_faskes || ''}|${info.jam_operasional || ''}|${polis}`;
  }

  const CALL_ANNOUNCED_STORAGE_KEY = 'medipath_last_announced_call';
  const FARMASI_ANNOUNCED_STORAGE_KEY = 'medipath_last_announced_farmasi';
  const UNVERIFIED_WARNED_STORAGE_KEY = 'medipath_unverified_warned';

  function getUnverifiedStorageKey(u) {
    const uid = u?.id_user ?? u?.id ?? u?.nik ?? u?.email ?? 'guest';
    return `${UNVERIFIED_WARNED_STORAGE_KEY}_${uid}`;
  }

  function hasUnverifiedWarned(u) {
    if (!u || typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(getUnverifiedStorageKey(u)) === '1';
    } catch {
      return false;
    }
  }

  function markUnverifiedWarned(u) {
    if (!u || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(getUnverifiedStorageKey(u), '1');
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  function clearUnverifiedWarned(u) {
    if (!u || typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(getUnverifiedStorageKey(u));
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  function getCallEventSignature(snap) {
    if (!snap || snap.status_antrean !== 'Dipanggil') return '';
    return `${snap.id}:${snap.call_seq || 1}:${snap.called_at || ''}`;
  }

  function hasCallBeenAnnounced(snap) {
    const sig = getCallEventSignature(snap);
    if (!sig || typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(CALL_ANNOUNCED_STORAGE_KEY) === sig;
    } catch {
      return false;
    }
  }

  function markCallAsAnnounced(snap) {
    const sig = getCallEventSignature(snap);
    if (!sig || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(CALL_ANNOUNCED_STORAGE_KEY, sig);
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  function getFarmasiReadySignature(snap) {
    if (!snap || snap.status_penyiapan !== 'Siap Diambil') return '';
    return `${snap.id}:${snap.id_resep || ''}:Siap Diambil:${snap.pesan_notifikasi || ''}`;
  }

  function hasFarmasiReadyBeenAnnounced(snap) {
    const sig = getFarmasiReadySignature(snap);
    if (!sig || typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(FARMASI_ANNOUNCED_STORAGE_KEY) === sig;
    } catch {
      return false;
    }
  }

  function markFarmasiReadyAsAnnounced(snap) {
    const sig = getFarmasiReadySignature(snap);
    if (!sig || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(FARMASI_ANNOUNCED_STORAGE_KEY, sig);
    } catch {
      // Abaikan jika storage dibatasi browser
    }
  }

  function getVisitPhase(antrean, isSemuaResepLuar) {
    if (!antrean) return 'none';
    if (antrean.status_antrean === 'Batal') return 'batal';
    if (antrean.status_antrean === 'Menunggu') return 'menunggu';
    if (['Dipanggil', 'Diperiksa', 'Sedang Diperiksa'].includes(antrean.status_antrean)) {
      return 'poli';
    }
    if (antrean.status_antrean === 'Selesai') {
      const hasResep = Boolean(antrean.id_resep || antrean.status_penyiapan);
      const resepTuntas =
        !hasResep || antrean.status_penyiapan === 'Diserahkan' || toBool(isSemuaResepLuar);
      return resepTuntas ? 'selesai' : 'farmasi';
    }
    return 'menunggu';
  }

  const initialUserSnapshot = untrack(() => auth.user);
  const initialVerified =
    initialUserSnapshot?.is_verified !== undefined ? Number(initialUserSnapshot.is_verified) : 1;
  const initialInfoPelayanan = readCachedInfoPelayanan();
  const initialStatusCache = readCachedPasienStatus(initialUserSnapshot);
  const initialCachedAntrean = initialStatusCache?.antreanAktif ?? null;
  const initialCachedRiwayat = Array.isArray(initialStatusCache?.riwayat)
    ? initialStatusCache.riwayat
    : [];

  let antreanAktif = $state(initialCachedAntrean);
  let riwayatList = $state(initialCachedRiwayat);
  let infoPelayanan = $state(initialInfoPelayanan);
  let loading = $state(!initialStatusCache);
  let visibleRiwayatLimit = $state(RIWAYAT_STEP);

  let verifiedFlag = $state(initialVerified);
  let checkingVerify = $state(false);

  let warned = false;
  let prevVerified = initialVerified;
  let hasInitialStatusSync = false;
  let prevAntreanSnapshot = null;
  let activeCallToastId = null;

  let activeController = null;
  let activeIsSilent = false;
  let isDestroyed = false;
  let lastAntreanSig = initialStatusCache ? buildAntreanSignature(initialCachedAntrean) : '';
  let lastRiwayatSig = initialStatusCache ? buildRiwayatSignature(initialCachedRiwayat) : '';
  let lastInfoSig = buildInfoSignature(initialInfoPelayanan);

  let statusSectionEl = $state(null);
  let jadwalSectionEl = $state(null);
  let riwayatSectionEl = $state(null);

  const user = $derived(auth.user);
  const isUnverifiedPasien = $derived(user?.role === 'pasien' && Number(verifiedFlag) === 0);

  const visibleRiwayatList = $derived(riwayatList.slice(0, visibleRiwayatLimit));
  const hasMoreRiwayat = $derived(riwayatList.length > visibleRiwayatLimit);

  let activeSection = $state('status');
  let isProgrammaticScroll = false;
  let programmaticScrollTimer = null;

  function selectSectionTab(id, el) {
    if (!el) return;
    activeSection = id;
    isProgrammaticScroll = true;
    clearTimeout(programmaticScrollTimer);
    programmaticScrollTimer = setTimeout(() => {
      isProgrammaticScroll = false;
    }, 650);
    scrollToEl(el, { offset: -132 });
  }

  $effect(() => {
    const targets = [
      ['status', statusSectionEl],
      ['jadwal', jadwalSectionEl],
      ['riwayat', riwayatSectionEl],
    ].filter(([, el]) => el);
    if (!targets.length) return;

    let rafId = null;

    const evaluateScroll = () => {
      rafId = null;
      if (isProgrammaticScroll) return;

      const viewportH = Math.max(
        window.innerHeight || 0,
        document.documentElement.clientHeight || 0
      );
      const scrollHeight = document.documentElement.scrollHeight;
      const canScroll = scrollHeight > viewportH + 40;
      const atBottom =
        canScroll &&
        window.scrollY > 24 &&
        viewportH + Math.ceil(window.scrollY) >= scrollHeight - 110;

      if (atBottom) {
        activeSection = targets[targets.length - 1][0];
        return;
      }

      const triggerLine = Math.min(300, Math.max(180, Math.round(viewportH * 0.38)));
      let current = targets[0][0];
      for (const [id, el] of targets) {
        if (el.getBoundingClientRect().top <= triggerLine) {
          current = id;
        }
      }
      activeSection = current;
    };

    const scheduleScrollEval = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(evaluateScroll);
    };

    window.addEventListener('scroll', scheduleScrollEval, { passive: true });
    window.addEventListener('resize', scheduleScrollEval, { passive: true });
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleScrollEval);
      window.removeEventListener('resize', scheduleScrollEval);
      clearTimeout(programmaticScrollTimer);
    };
  });

  function clearActiveCallToast() {
    if (activeCallToastId !== null) {
      toast.dismiss(activeCallToastId);
      activeCallToastId = null;
    }
  }

  function showPatientCallToast(message, title = 'Panggilan Pemeriksaan Poli', soundKey = 'call') {
    clearActiveCallToast();
    activeCallToastId = toast.call(message, title, { soundKey });
  }

  function notifyAntreanTransition(nextAntrean, { isInitial = false, isManualRefresh = false } = {}) {
    const nextItems = Array.isArray(nextAntrean?.items) ? nextAntrean.items : [];
    const nextSemuaLuar =
      toBool(nextAntrean?.is_semua_resep_luar) ||
      (nextItems.length > 0 && nextItems.every((it) => toBool(it.is_resep_luar)));
    const nextHasResep = Boolean(nextAntrean?.id_resep || nextAntrean?.status_penyiapan);

    const currentSnap = nextAntrean
      ? {
          id: nextAntrean.id_pendaftaran,
          id_resep: nextAntrean.id_resep || null,
          status_antrean: nextAntrean.status_antrean || '',
          status_penyiapan: nextAntrean.status_penyiapan || '',
          pesan_notifikasi: nextAntrean.pesan_notifikasi || '',
          call_seq: Number(nextAntrean.call_seq || 0),
          called_at: nextAntrean.called_at || null,
        }
      : null;

    if (isInitial) {
      prevAntreanSnapshot = currentSnap;
      if (currentSnap?.status_antrean === 'Dipanggil') {
        markCallAsAnnounced(currentSnap);
      }
      if (
        currentSnap?.status_penyiapan === 'Siap Diambil' &&
        !hasFarmasiReadyBeenAnnounced(currentSnap)
      ) {
        markFarmasiReadyAsAnnounced(currentSnap);
        showPatientCallToast(
          currentSnap.pesan_notifikasi ||
            `Obat untuk antrean ${nextAntrean.no_antrean} sudah siap diambil di loket farmasi.`,
          'Obat Farmasi Siap Diambil',
          'farmasi'
        );
      }
      return;
    }

    const prev = prevAntreanSnapshot;
    prevAntreanSnapshot = currentSnap;

    if (!currentSnap) {
      clearActiveCallToast();
      if (isManualRefresh) {
        toast.info('Status kunjungan dan informasi poliklinik sudah paling baru.', 'Data Diperbarui');
      }
      return;
    }

    if (!prev || prev.id !== currentSnap.id) {
      if (currentSnap.status_antrean === 'Dipanggil' && !hasCallBeenAnnounced(currentSnap)) {
        markCallAsAnnounced(currentSnap);
        showPatientCallToast(
          currentSnap.pesan_notifikasi ||
            `Nomor antrean ${nextAntrean.no_antrean} dipanggil! Silakan menuju ${nextAntrean.poli_tujuan}.`,
          currentSnap.call_seq > 1
            ? `Panggilan Ulang (${currentSnap.call_seq}x)`
            : 'Panggilan Pemeriksaan Poli',
          'call'
        );
      } else if (
        currentSnap.status_penyiapan === 'Siap Diambil' &&
        !hasFarmasiReadyBeenAnnounced(currentSnap)
      ) {
        markFarmasiReadyAsAnnounced(currentSnap);
        showPatientCallToast(
          currentSnap.pesan_notifikasi ||
            `Obat untuk antrean ${nextAntrean.no_antrean} sudah siap diambil di loket farmasi.`,
          'Obat Farmasi Siap Diambil',
          'farmasi'
        );
      } else if (isManualRefresh) {
        toast.info('Status antrean dan informasi poliklinik sudah paling baru.', 'Data Diperbarui');
      }
      return;
    }

    const statusChanged = prev.status_antrean !== currentSnap.status_antrean;
    const penyiapanChanged = prev.status_penyiapan !== currentSnap.status_penyiapan;
    const pesanChanged =
      Boolean(currentSnap.pesan_notifikasi) && prev.pesan_notifikasi !== currentSnap.pesan_notifikasi;
    const callTriggered =
      currentSnap.status_antrean === 'Dipanggil' &&
      (statusChanged ||
        (currentSnap.call_seq > 0 && prev.call_seq !== currentSnap.call_seq) ||
        (currentSnap.called_at !== null && prev.called_at !== currentSnap.called_at));

    let notified = false;

    if (callTriggered && !hasCallBeenAnnounced(currentSnap)) {
      markCallAsAnnounced(currentSnap);
      const isRepeatCall = !statusChanged && currentSnap.call_seq > 1;
      showPatientCallToast(
        currentSnap.pesan_notifikasi ||
          `Nomor antrean ${nextAntrean.no_antrean} dipanggil! Silakan masuk ke ${nextAntrean.poli_tujuan}.`,
        isRepeatCall
          ? `Panggilan Ulang (${currentSnap.call_seq}x)`
          : 'Panggilan Pemeriksaan Poli',
        'call'
      );
      notified = true;
    } else if (
      penyiapanChanged &&
      currentSnap.status_penyiapan === 'Siap Diambil' &&
      !hasFarmasiReadyBeenAnnounced(currentSnap)
    ) {
      markFarmasiReadyAsAnnounced(currentSnap);
      showPatientCallToast(
        currentSnap.pesan_notifikasi ||
          `Obat untuk antrean ${nextAntrean.no_antrean} sudah siap diambil di loket farmasi.`,
        'Obat Farmasi Siap Diambil',
        'farmasi'
      );
      notified = true;
    }

    if (!notified) {
      if (penyiapanChanged && currentSnap.status_penyiapan === 'Diserahkan') {
        clearActiveCallToast();
        toast.success(
          `Obat untuk antrean ${nextAntrean.no_antrean} telah diserahkan. Semoga lekas sembuh!`,
          'Obat Telah Diterima'
        );
        notified = true;
      } else if (statusChanged && currentSnap.status_antrean === 'Batal') {
        clearActiveCallToast();
        toast.error(
          currentSnap.pesan_notifikasi ||
            `Antrean ${nextAntrean.no_antrean} (${nextAntrean.poli_tujuan}) dibatalkan.`,
          'Antrean Dibatalkan'
        );
        notified = true;
      } else if (
        statusChanged &&
        ['Diperiksa', 'Sedang Diperiksa'].includes(currentSnap.status_antrean)
      ) {
        clearActiveCallToast();
        toast.info(
          `Pemeriksaan Anda di ${nextAntrean.poli_tujuan} sedang berlangsung.`,
          'Sedang Diperiksa Dokter'
        );
        notified = true;
      } else if (statusChanged && currentSnap.status_antrean === 'Selesai') {
        clearActiveCallToast();
        if (nextSemuaLuar) {
          toast.success(
            `Pemeriksaan di ${nextAntrean.poli_tujuan} selesai. Salinan resep luar dapat ditebus di apotek luar.`,
            'Pemeriksaan Selesai'
          );
        } else if (nextHasResep) {
          toast.success(
            `Pemeriksaan di ${nextAntrean.poli_tujuan} selesai. Resep digital diteruskan ke Unit Farmasi.`,
            'Pemeriksaan Selesai'
          );
        } else {
          toast.success(
            `Seluruh rangkaian pelayanan kunjungan ${nextAntrean.no_antrean} telah selesai.`,
            'Kunjungan Selesai'
          );
        }
        notified = true;
      } else if (
        penyiapanChanged &&
        ['Diterima', 'Sedang Disiapkan'].includes(currentSnap.status_penyiapan)
      ) {
        toast.info(
          `Apoteker mulai menyiapkan obat untuk antrean ${nextAntrean.no_antrean}.`,
          'Obat Sedang Disiapkan'
        );
        notified = true;
      }
    }

    if (!notified && pesanChanged) {
      if (
        currentSnap.status_penyiapan === 'Siap Diambil' &&
        !hasFarmasiReadyBeenAnnounced(currentSnap)
      ) {
        markFarmasiReadyAsAnnounced(currentSnap);
        showPatientCallToast(currentSnap.pesan_notifikasi, 'Obat Farmasi Siap Diambil', 'farmasi');
      } else if (currentSnap.status_antrean !== 'Dipanggil') {
        toast.info(currentSnap.pesan_notifikasi, 'Pembaruan Antrean');
      }
      notified = true;
    }

    if (!notified && isManualRefresh) {
      toast.info('Status antrean dan informasi poliklinik sudah paling baru.', 'Data Diperbarui');
    }
  }

  function applyStatusPayload(data, { isManualRefresh = false } = {}) {
    const nextAntrean = data?.antreanAktif || null;
    const nextRiwayat = Array.isArray(data?.riwayat) ? data.riwayat : [];

    const nextAntreanSig = buildAntreanSignature(nextAntrean);
    const nextRiwayatSig = buildRiwayatSignature(nextRiwayat);

    if (nextAntreanSig !== lastAntreanSig) {
      lastAntreanSig = nextAntreanSig;
      antreanAktif = nextAntrean;
    }

    if (nextRiwayatSig !== lastRiwayatSig) {
      lastRiwayatSig = nextRiwayatSig;
      riwayatList = nextRiwayat;
    }

    writeCachedPasienStatus(auth.user, {
      antreanAktif: nextAntrean,
      riwayat: nextRiwayat,
    });

    const isInitial = !hasInitialStatusSync;
    hasInitialStatusSync = true;
    notifyAntreanTransition(nextAntrean, {
      isInitial,
      isManualRefresh: isManualRefresh && !isInitial,
    });
  }

  function applyInfoPayload(data) {
    const nextInfo = data || null;
    const nextInfoSig = buildInfoSignature(nextInfo);
    if (nextInfoSig !== lastInfoSig) {
      lastInfoSig = nextInfoSig;
      infoPelayanan = nextInfo;
      writeCachedInfoPelayanan(nextInfo);
    }
  }

  function applyProfilePayload(data, manualVerifyCheck = false) {
    if (!data) return;
    const latestVerified = data.is_verified !== undefined ? Number(data.is_verified) : 1;

    verifiedFlag = latestVerified;
    if (Number(auth.user?.is_verified) !== latestVerified) {
      updateUser({ is_verified: latestVerified });
    }

    if (prevVerified === 0 && latestVerified === 1) {
      clearUnverifiedWarned(auth.user);
      toast.success(
        'Identitas akun Anda telah diverifikasi oleh Admin Loket. Anda sekarang dapat mendaftar berobat dan mengambil nomor antrean.',
        'Akun Berhasil Diverifikasi'
      );
    } else if (manualVerifyCheck && latestVerified === 0) {
      toast.info(
        'Status akun masih Menunggu Verifikasi. Silakan tunjukkan KTP/NIK ke petugas loket Puskesmas Jatirangga.',
        'Belum Diverifikasi'
      );
    }

    prevVerified = latestVerified;
  }

  async function loadDataPasien(silent = false, manualVerifyCheck = false, externalSignal = null) {
    if (isDestroyed) return;
    if (silent && activeController && !activeIsSilent) return;

    if (activeController) {
      activeController.abort();
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    activeController = controller;
    activeIsSilent = silent;

    const isInitialLoad = !hasInitialStatusSync && !silent && !manualVerifyCheck;
    if (!silent && !initialStatusCache) loading = true;
    else if (!silent && !isInitialLoad) loading = true;
    if (manualVerifyCheck) checkingVerify = true;

    try {
      // Pada muat awal, prioritaskan status antrean pasien agar kartu LCP tergambar paling cepat
      if (isInitialLoad) {
        const statusRes = await api.get('/antrean/pasien-saya', { signal: controller.signal });
        if (isDestroyed || controller.signal.aborted) return;

        applyStatusPayload(statusRes.data, { isManualRefresh: false });
        loading = false;

        const muatMetadataSekunder = async () => {
          if (isDestroyed || controller.signal.aborted) return;
          const [infoRes, profileRes] = await Promise.allSettled([
            api.get('/antrean/info-pelayanan', { signal: controller.signal }),
            api.get('/auth/profile', { signal: controller.signal }),
          ]);
          if (isDestroyed || controller.signal.aborted) return;
          if (infoRes.status === 'fulfilled') applyInfoPayload(infoRes.value.data);
          if (profileRes.status === 'fulfilled') applyProfilePayload(profileRes.value.data, false);
        };

        if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(muatMetadataSekunder, { timeout: 800 });
        } else {
          setTimeout(muatMetadataSekunder, 120);
        }
        return;
      }

      const [statusRes, infoRes, profileRes] = await Promise.allSettled([
        api.get('/antrean/pasien-saya', { signal: controller.signal }),
        api.get('/antrean/info-pelayanan', { signal: controller.signal }),
        api.get('/auth/profile', { signal: controller.signal }),
      ]);

      if (isDestroyed || controller.signal.aborted) return;

      if (statusRes.status === 'fulfilled') {
        applyStatusPayload(statusRes.value.data, {
          isManualRefresh: !silent && !manualVerifyCheck,
        });
      }

      if (infoRes.status === 'fulfilled') {
        applyInfoPayload(infoRes.value.data);
      }

      if (profileRes.status === 'fulfilled') {
        applyProfilePayload(profileRes.value.data, manualVerifyCheck);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      if (activeController === controller) {
        activeController = null;
        activeIsSilent = false;
        if (!isDestroyed) {
          if (!silent) loading = false;
          if (manualVerifyCheck) checkingVerify = false;
        }
      }
    }
  }

  $effect(() => {
    isDestroyed = false;
    untrack(() => loadDataPasien(false, false));

    let stopPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        stopPolling = mulaiPolling(
          (signal) => loadDataPasien(true, false, signal),
          POLL_INTERVAL_MS
        );
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (stopPolling) stopPolling();
      if (activeController) activeController.abort();
    };
  });

  $effect(() => {
    const currentUser = user;
    if (isUnverifiedPasien && currentUser && !warned && !hasUnverifiedWarned(currentUser)) {
      warned = true;
      markUnverifiedWarned(currentUser);
      toast.warning(
        'Akun Anda belum diverifikasi oleh Admin Loket. Fitur pendaftaran berobat dan pengambilan antrean akan aktif setelah identitas KTP/NIK diverifikasi.',
        'Akun Menunggu Verifikasi',
        { silent: true }
      );
    }
  });

  function handleBlockedDaftarClick() {
    toast.warning(
      'Pendaftaran berobat belum dapat dilakukan karena akun Anda berstatus Menunggu Verifikasi Admin Loket.',
      'Akses Pendaftaran Dibatasi'
    );
  }

  const sisaAntrean = $derived(
    antreanAktif?.sisa_antrean ??
      antreanAktif?.antrean_sebelumnya ??
      antreanAktif?.jumlah_menunggu ??
      0
  );
  const estimasiMenit = $derived(
    antreanAktif?.estimasi_menit ?? antreanAktif?.estimasi_waktu ?? sisaAntrean * 10
  );

  const activeItems = $derived(Array.isArray(antreanAktif?.items) ? antreanAktif.items : []);
  const isSemuaResepLuarAktif = $derived(
    toBool(antreanAktif?.is_semua_resep_luar) ||
      (activeItems.length > 0 && activeItems.every((it) => toBool(it.is_resep_luar)))
  );
  const adaResepLuarAktif = $derived(
    toBool(antreanAktif?.ada_resep_luar) ||
      activeItems.some((it) => toBool(it.is_resep_luar)) ||
      Boolean(antreanAktif?.catatan_resep_luar)
  );

  const visitPhase = $derived(getVisitPhase(antreanAktif, isSemuaResepLuarAktif));
  const isVisitSelesai = $derived(visitPhase === 'selesai');
  const hasResepAktif = $derived(Boolean(antreanAktif?.id_resep || antreanAktif?.status_penyiapan));

  const metricTwoConfig = $derived.by(() => {
    if (visitPhase === 'selesai') {
      return {
        label: 'Status Pelayanan',
        value: 'Selesai',
        sub: !hasResepAktif
          ? 'Pemeriksaan selesai tanpa resep'
          : isSemuaResepLuarAktif
            ? 'Salinan resep luar diterbitkan'
            : 'Obat telah diterima di farmasi',
        valueClass: 'text-emeraldMed',
      };
    }
    if (visitPhase === 'farmasi') {
      const siap = antreanAktif?.status_penyiapan === 'Siap Diambil';
      return {
        label: 'Status Obat',
        value: siap ? 'Siap Diambil' : 'Disiapkan',
        sub: siap
          ? 'Silakan menuju loket farmasi'
          : 'Apoteker sedang menyiapkan obat',
        valueClass: siap ? 'text-emeraldMed' : 'text-sky-700',
      };
    }
    if (visitPhase === 'poli') {
      const dipanggil = antreanAktif?.status_antrean === 'Dipanggil';
      return {
        label: 'Status Pemeriksaan',
        value: dipanggil ? 'Dipanggil Poli' : 'Sedang Diperiksa',
        sub: dipanggil
          ? `Silakan masuk ke ${antreanAktif?.poli_tujuan}`
          : 'Konsultasi dokter berlangsung',
        valueClass: 'text-sky-700',
      };
    }
    if (visitPhase === 'batal') {
      return {
        label: 'Status Antrean',
        value: 'Dibatalkan',
        sub: 'Kunjungan dibatalkan',
        valueClass: 'text-rose-600',
      };
    }
    return {
      label: 'Estimasi Tunggu',
      value: sisaAntrean === 0 ? 'Segera Dipanggil' : `± ${estimasiMenit} Menit`,
      sub:
        sisaAntrean === 0
          ? 'Bersiap di ruang tunggu poli'
          : `Urutan ke-${sisaAntrean + 1} di ${antreanAktif?.poli_tujuan || 'poliklinik'}`,
      valueClass: 'text-ink',
    };
  });

  const notifOk = $derived(
    antreanAktif?.status_antrean === 'Dipanggil' || antreanAktif?.status_penyiapan === 'Siap Diambil'
  );

  function stepState(idx) {
    const isDone =
      visitPhase === 'selesai' ? true : visitPhase === 'farmasi' ? idx < 2 : visitPhase === 'poli' ? idx < 1 : false;

    const isCurrent =
      visitPhase === 'selesai' || visitPhase === 'batal'
        ? false
        : (visitPhase === 'menunggu' && idx === 0) ||
          (visitPhase === 'poli' && idx === 1) ||
          (visitPhase === 'farmasi' && idx === 2);
    return { isDone, isCurrent };
  }

  function stepDescription(step) {
    if (step.key !== 'farmasi') return step.desc;
    if (!hasResepAktif && visitPhase === 'selesai') return 'Tidak memerlukan resep obat';
    if (isSemuaResepLuarAktif) return 'Tebus salinan resep di apotek luar';
    if (visitPhase === 'selesai') return 'Obat telah diserahkan oleh apotek';
    if (antreanAktif?.status_penyiapan === 'Siap Diambil') return 'Obat siap diambil di loket farmasi';
    if (visitPhase === 'farmasi') return 'Obat sedang disiapkan di unit farmasi';
    return step.desc;
  }
</script>

<div class="bg-clinical-grid flex flex-col">
  <main
    id="konten-utama"
    tabindex="-1"
    class="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-7 pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-10 space-y-5 sm:space-y-6"
  >
    <!-- Header Portal Pasien -->
    <div class="page-head flex flex-col lg:flex-row lg:items-end justify-between gap-4">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-tealMed">
            Portal Pasien • {infoPelayanan?.nama_faskes || 'Puskesmas Jatirangga'}
          </span>
          <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
            <span class="live-dot shrink-0"></span>
            <span>Tersinkron real-time</span>
          </span>
        </div>
        <h1 class="font-heading text-[1.55rem] sm:text-3xl font-extrabold text-ink mt-1.5 leading-tight break-words">
          Halo, {user?.nama_lengkap || 'Pasien'}
        </h1>
        <p class="text-xs sm:text-sm text-muted mt-1 leading-relaxed">
          Pantau estimasi giliran antrean poliklinik dan status penyiapan obat farmasi Anda
        </p>
      </div>

      <div
        class="{antreanAktif
          ? 'grid grid-cols-[auto_1fr] sm:flex sm:items-center'
          : 'flex items-center'} gap-2.5 w-full sm:w-auto shrink-0"
      >
        <button
          type="button"
          onclick={() => loadDataPasien(false, false)}
          disabled={loading}
          aria-busy={loading}
          class="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 active:scale-[0.98] text-xs sm:text-sm font-semibold text-slate-800 shadow-2xs transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0"
        >
          <RefreshCw class="w-4 h-4 text-slate-600 {loading ? 'animate-spin motion-reduce:animate-none' : ''}" />
          <span>Segarkan</span>
        </button>

        {#if antreanAktif}
          {#if isUnverifiedPasien}
            <button
              type="button"
              onclick={handleBlockedDaftarClick}
              class="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-xs sm:text-sm font-semibold cursor-not-allowed whitespace-nowrap"
            >
              <Lock class="w-4 h-4 text-amber-700 shrink-0" />
              <span>Menunggu Verifikasi</span>
            </button>
          {:else}
            <a
              href="/pasien/daftar"
              use:link
              class="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-tealMed hover:bg-tealMed-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap"
            >
              <Plus class="w-4 h-4 shrink-0" />
              <span>{isVisitSelesai ? 'Daftar Kunjungan Baru' : 'Daftar Kunjungan Lain'}</span>
            </a>
          {/if}
        {/if}
      </div>
    </div>

    <!-- Navigasi bagian -->
    <nav
      aria-label="Navigasi bagian portal pasien"
      class="sticky top-[var(--topbar-h,4rem)] z-20 -mx-4 px-3 sm:mx-0 sm:px-2 bg-white border-b border-slate-200/90 shadow-[0_2px_10px_-4px_rgba(15,23,42,0.08)] sm:rounded-2xl sm:border flex items-center sm:gap-1"
    >
      {#each [
        { id: 'status', label: 'Antrean', desktopLabel: 'Status antrean', icon: Activity, el: () => statusSectionEl, show: true },
        { id: 'jadwal', label: 'Jadwal', desktopLabel: 'Jadwal poliklinik', icon: Calendar, el: () => jadwalSectionEl, show: Boolean(infoPelayanan) },
        { id: 'riwayat', label: `Riwayat (${riwayatList.length})`, desktopLabel: `Riwayat (${riwayatList.length})`, icon: History, el: () => riwayatSectionEl, show: true },
      ] as tab (tab.id)}
        {#if tab.show}
          {@const TabIcon = tab.icon}
          <button
            type="button"
            onclick={() => selectSectionTab(tab.id, tab.el())}
            aria-current={activeSection === tab.id ? 'true' : undefined}
            class="relative flex-1 sm:flex-initial min-h-[48px] px-2 sm:px-4 inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 text-xs sm:text-sm font-semibold text-muted hover:text-ink aria-[current=true]:text-tealMed transition-colors after:absolute after:inset-x-3 sm:after:inset-x-3.5 after:bottom-0 after:h-[3px] after:rounded-full after:bg-tealMed after:origin-center after:scale-x-0 aria-[current=true]:after:scale-x-100 after:transition-transform after:duration-300 after:ease-out"
          >
            <TabIcon class="w-4 h-4 shrink-0" />
            <span class="sm:hidden truncate">{tab.label}</span>
            <span class="hidden sm:inline">{tab.desktopLabel}</span>
          </button>
        {/if}
      {/each}
    </nav>

    <!-- Kartu Status Verifikasi Akun Baru (Muncul jika is_verified === 0) -->
    {#if isUnverifiedPasien}
      <div
        class="bg-amber-50/95 border border-amber-300 border-l-4 border-l-amber-500 rounded-3xl p-4 sm:p-6 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div class="flex items-start gap-3.5">
          <div
            class="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-2xs"
          >
            <ShieldAlert class="w-5 h-5" />
          </div>
          <div class="space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="font-heading font-bold text-sm sm:text-base text-amber-950">
                Akun Menunggu Verifikasi Admin Loket
              </h2>
              <span
                class="px-2.5 py-0.5 rounded-full bg-amber-200/80 text-amber-950 text-[11px] font-bold"
              >
                Belum Terverifikasi
              </span>
            </div>
            <p class="text-xs sm:text-sm text-amber-900/90 leading-relaxed max-w-2xl">
              Identitas kependudukan (NIK) Anda sedang dalam antrean verifikasi petugas loket. Selama
              status belum terverifikasi, Anda belum dapat mengambil nomor antrean poliklinik maupun
              resep obat.
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={checkingVerify}
          onclick={() => loadDataPasien(true, true)}
          class="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs font-semibold shadow-2xs transition-all duration-200 shrink-0 disabled:opacity-60"
        >
          <RefreshCw class="w-3.5 h-3.5 {checkingVerify ? 'animate-spin motion-reduce:animate-none' : ''}" />
          <span>{checkingVerify ? 'Memeriksa...' : 'Cek Status Verifikasi'}</span>
        </button>
      </div>
    {/if}

    <!-- Banner Notifikasi Giliran / Status Obat Farmasi -->
    {#if antreanAktif?.pesan_notifikasi}
      <div
        class="p-4 rounded-2xl border flex items-start gap-3 shadow-2xs transition-all duration-200 {notifOk
          ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
          : visitPhase === 'farmasi'
            ? 'bg-sky-50 border-sky-300 text-sky-950'
            : 'bg-amber-50 border-amber-300 text-amber-950'}"
      >
        <div
          class="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 {notifOk
            ? 'bg-emerald-600 text-white'
            : visitPhase === 'farmasi'
              ? 'bg-sky-600 text-white'
              : 'bg-amber-500 text-white'}"
        >
          {#if visitPhase === 'farmasi'}
            <Pill class="w-4 h-4" />
          {:else}
            <Bell class="w-4 h-4" />
          {/if}
        </div>
        <div class="space-y-0.5 min-w-0">
          <p class="text-[11px] sm:text-xs font-bold uppercase tracking-wider">
            {antreanAktif.status_antrean === 'Dipanggil'
              ? 'Panggilan Pemeriksaan Poliklinik'
              : antreanAktif.status_penyiapan === 'Siap Diambil'
                ? 'Obat Farmasi Siap Diambil'
                : visitPhase === 'farmasi'
                  ? 'Obat Sedang Disiapkan'
                  : 'Informasi Giliran Antrean'}
          </p>
          <p class="text-xs sm:text-sm font-medium leading-relaxed">{antreanAktif.pesan_notifikasi}</p>
        </div>
      </div>
    {/if}

    <!-- Bagian 1: Kartu Status Kunjungan Pasien -->
    <section bind:this={statusSectionEl} aria-label="Status Kunjungan Pasien" class="scroll-mt-36">
      {#if loading && !antreanAktif && riwayatList.length === 0}
        <div class="bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden">
          <div class="board pasien-board on-dark bg-ink px-5 pt-5 pb-12 sm:px-8 sm:pt-7 sm:pb-14 text-white">
            <span
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 ring-1 ring-white/15 text-white text-[11px] font-bold uppercase tracking-wider"
            >
              <Activity class="w-3.5 h-3.5 text-emerald-300 shrink-0 heartbeat-icon" />
              <span>Memuat Status Kunjungan</span>
            </span>
            <p class="font-heading text-2xl sm:text-3xl font-extrabold text-white tracking-tight mt-3 leading-snug">
              Memeriksa Antrean Aktif...
            </p>
            <p class="text-xs sm:text-sm text-white/75 mt-1 leading-relaxed">
              Menghubungkan ke layanan poliklinik Puskesmas Jatirangga
            </p>
          </div>
          <div class="p-4 sm:p-7">
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5 animate-pulse motion-reduce:animate-none">
              <div class="h-24 bg-slate-100 rounded-2xl"></div>
              <div class="h-24 bg-slate-100 rounded-2xl"></div>
              <div class="h-24 bg-slate-100 rounded-2xl col-span-2 sm:col-span-1"></div>
            </div>
          </div>
        </div>
      {:else if antreanAktif}
        <div class="bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden">
          <div
            class="board pasien-board on-dark relative overflow-hidden px-5 pt-5 pb-14 sm:px-8 sm:pt-7 sm:pb-16 text-white {isVisitSelesai
              ? 'bg-emerald-800'
              : visitPhase === 'batal'
                ? 'bg-rose-800'
                : 'bg-ink'}"
          >
            <div
              aria-hidden="true"
              class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.16),transparent_55%),radial-gradient(circle_at_bottom_left,rgba(103,232,249,0.12),transparent_50%)]"
            ></div>

            <svg
              aria-hidden="true"
              viewBox="0 0 900 120"
              preserveAspectRatio="none"
              class="pointer-events-none absolute inset-x-0 bottom-1 z-0 w-full h-20 sm:h-24 opacity-90"
            >
              <defs>
                <linearGradient id="pasien-ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stop-color="#38BDF8" stop-opacity="0" />
                  <stop offset="50%" stop-color="#7DD3FC" stop-opacity="0.85" />
                  <stop offset="85%" stop-color="#34D399" stop-opacity="0.95" />
                  <stop offset="100%" stop-color="#A7F3D0" stop-opacity="0" />
                </linearGradient>
              </defs>

              <path
                d="M0 78 L180 78 L198 78 L208 62 L218 92 L228 32 L240 105 L252 54 L262 78 L470 78 L488 78 L498 60 L508 94 L518 26 L530 108 L542 52 L552 78 L740 78 L758 78 L768 64 L778 90 L788 38 L800 102 L812 58 L822 78 L900 78"
                fill="none"
                stroke="rgba(186, 230, 253, 0.16)"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />

              <path
                class="ecg-trace-line"
                d="M0 78 L180 78 L198 78 L208 62 L218 92 L228 32 L240 105 L252 54 L262 78 L470 78 L488 78 L498 60 L508 94 L518 26 L530 108 L542 52 L552 78 L740 78 L758 78 L768 64 L778 90 L788 38 L800 102 L812 58 L822 78 L900 78"
                fill="none"
                stroke="url(#pasien-ecg-pulse-grad)"
                stroke-width="2.6"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>

            <div class="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-6">
              <div class="space-y-3 min-w-0">
                <span
                  class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 ring-1 ring-white/15 text-white text-[11px] font-bold uppercase tracking-wider"
                >
                  {#if isVisitSelesai}
                    <CheckCircle2 class="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                  {:else}
                    <Activity class="w-3.5 h-3.5 text-emerald-300 shrink-0 heartbeat-icon" />
                  {/if}
                  <span>
                    {isVisitSelesai
                      ? 'Kunjungan & Layanan Selesai'
                      : visitPhase === 'farmasi'
                        ? 'Proses Penyiapan Obat Farmasi'
                        : visitPhase === 'batal'
                          ? 'Antrean Dibatalkan'
                          : 'Antrean Kunjungan Aktif'}
                  </span>
                </span>

                <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-5">
                  <span class="queue-number whitespace-nowrap text-[3.5rem] sm:text-6xl lg:text-[4.25rem]">
                    {antreanAktif.no_antrean}
                  </span>

                  <span class="hidden sm:block w-px h-11 bg-white/20 shrink-0" aria-hidden="true"></span>

                  <div class="min-w-0">
                    <p class="font-heading font-bold text-lg sm:text-xl leading-snug text-white">
                      {antreanAktif.poli_tujuan}
                    </p>
                    <p class="text-xs sm:text-[13px] text-white/75 flex items-center gap-1.5 mt-1">
                      <Calendar class="w-3.5 h-3.5 shrink-0" />
                      <span>{formatTanggal(antreanAktif.tanggal_kunjungan, true)}</span>
                    </p>
                  </div>
                </div>
              </div>

              <div class="flex flex-wrap sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 pt-3 sm:pt-0 border-t border-white/15 sm:border-0 shrink-0">
                <StatusBadge status={antreanAktif.status_antrean} />
                {#if antreanAktif.status_penyiapan}
                  <span
                    class="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white/15 ring-1 ring-white/15 text-white text-xs font-semibold"
                  >
                    <Pill class="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isSemuaResepLuarAktif
                        ? `Salinan Resep Luar (${
                            antreanAktif.status_penyiapan === 'Diserahkan' ? 'Selesai' : 'Tebus di Apotek Luar'
                          })`
                        : `Farmasi: ${
                            antreanAktif.status_penyiapan === 'Diterima'
                              ? 'Sedang Disiapkan'
                              : antreanAktif.status_penyiapan
                          }`}
                    </span>
                  </span>
                {/if}
              </div>
            </div>
          </div>

          <div class="p-4 sm:p-7 space-y-5 sm:space-y-6">
            <div class="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
              <div class="p-3.5 sm:p-4 rounded-2xl bg-white border border-line">
                <div class="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold text-slate-700">
                  <span class="leading-snug">{isVisitSelesai ? 'Status Antrean' : 'Antrean di Depan'}</span>
                  <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-tealMed-light text-tealMed flex items-center justify-center shrink-0">
                    {#if isVisitSelesai}
                      <CheckCircle2 class="w-4 h-4" />
                    {:else}
                      <Users class="w-4 h-4" />
                    {/if}
                  </div>
                </div>
                <p class="font-heading text-xl sm:text-2xl font-extrabold text-ink mt-1.5 tabular-nums">
                  {isVisitSelesai ? 'Tuntas' : visitPhase === 'menunggu' ? `${sisaAntrean} Pasien` : '0 Pasien'}
                </p>
                <p class="text-[11px] text-muted mt-1 leading-snug">
                  {isVisitSelesai
                    ? 'Seluruh rangkaian layanan selesai'
                    : visitPhase === 'menunggu'
                      ? 'Menunggu panggilan poliklinik'
                      : 'Sudah melewati antrean loket'}
                </p>
              </div>

              <div class="p-3.5 sm:p-4 rounded-2xl border bg-white border-line">
                <div class="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold text-slate-700">
                  <span class="leading-snug">{metricTwoConfig.label}</span>
                  <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-tealMed bg-tealMed-light shrink-0">
                    {#if isVisitSelesai}
                      <CheckCircle2 class="w-4 h-4" />
                    {:else}
                      <Clock class="w-4 h-4" />
                    {/if}
                  </div>
                </div>
                <p class="font-heading text-xl sm:text-2xl font-extrabold mt-1.5 tabular-nums leading-tight {metricTwoConfig.valueClass}">
                  {metricTwoConfig.value}
                </p>
                <p class="text-[11px] text-muted mt-1 leading-snug">{metricTwoConfig.sub}</p>
              </div>

              <div class="col-span-2 sm:col-span-1 p-3.5 sm:p-4 rounded-2xl bg-white border border-line">
                <div class="flex items-center justify-between gap-2 text-[11px] sm:text-xs font-semibold text-slate-700">
                  <span>Keluhan Terdaftar</span>
                  <div class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-tealMed-light text-tealMed flex items-center justify-center shrink-0">
                    <FileText class="w-4 h-4" />
                  </div>
                </div>
                <p class="text-xs sm:text-sm font-semibold text-ink mt-2 line-clamp-2 leading-relaxed">
                  {antreanAktif.keluhan_awal || '-'}
                </p>
              </div>
            </div>

            <div class="space-y-2.5">
              <p class="text-[11px] font-bold uppercase tracking-wider text-muted px-0.5">
                Alur Tahapan Layanan
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {#each tahapanAlur as step, idx (step.key)}
                  {@const st = stepState(idx)}
                  <div
                    class="p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 {st.isCurrent
                      ? 'bg-sky-50/80 border-sky-500 shadow-2xs'
                      : st.isDone
                        ? 'bg-emerald-50/80 border-emerald-200'
                        : 'bg-slate-50/60 border-slate-200/80 opacity-75'}"
                  >
                    <div class="flex items-center justify-between gap-2">
                      <span
                        class="text-xs font-bold {st.isCurrent
                          ? 'text-sky-800'
                          : st.isDone
                            ? 'text-emeraldMed'
                            : 'text-slate-600'}"
                      >
                        {step.label}
                      </span>
                      {#if st.isDone}
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100/90 text-emeraldMed text-[10px] font-bold shrink-0"
                        >
                          <CheckCircle2 class="w-3 h-3" />
                          <span>Selesai</span>
                        </span>
                      {:else if st.isCurrent}
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-bold shrink-0"
                        >
                          <Clock class="w-3 h-3" />
                          <span>Berlangsung</span>
                        </span>
                      {/if}
                    </div>
                    <p class="text-xs text-muted mt-1.5 leading-relaxed">{stepDescription(step)}</p>
                  </div>
                {/each}
              </div>
            </div>

            {#if antreanAktif.catatan_resep_luar || adaResepLuarAktif}
              <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="px-2 py-0.5 rounded bg-amber-200/80 text-amber-950 text-[10px] font-bold uppercase tracking-wider"
                  >
                    Resep Luar
                  </span>
                  <strong>Catatan Dokter / Instruksi Apotek:</strong>
                </div>
                <p class="leading-relaxed">
                  {antreanAktif.catatan_resep_luar ||
                    'Obat bertanda Resep Luar silakan ditebus di apotek luar puskesmas.'}
                </p>
              </div>
            {/if}
          </div>
        </div>
      {:else}
        <div
          class="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-8 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-5"
        >
          <div class="space-y-1.5">
            <span
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-xs font-semibold"
            >
              <Clock class="w-3.5 h-3.5 text-sky-600" />
              <span>Belum Ada Kunjungan Aktif</span>
            </span>
            <h2 class="font-heading text-lg sm:text-xl font-bold text-ink pt-1">
              Daftar Pemeriksaan Poliklinik Online
            </h2>
            <p class="text-xs sm:text-sm text-muted max-w-xl leading-relaxed">
              Pilih poliklinik tujuan, isi keluhan singkat, dan dapatkan nomor antrean secara daring
              tanpa perlu mengantre fisik di loket awal.
            </p>
          </div>

          {#if isUnverifiedPasien}
            <button
              type="button"
              onclick={handleBlockedDaftarClick}
              class="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-sm font-semibold cursor-not-allowed shrink-0"
            >
              <Lock class="w-4 h-4 text-amber-700" />
              <span>Pendaftaran Terkunci (Belum Verifikasi)</span>
            </button>
          {:else}
            <a
              href="/pasien/daftar"
              use:link
              class="min-h-[48px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-tealMed hover:bg-tealMed-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0"
            >
              <Plus class="w-4 h-4" />
              <span>Daftar Berobat & Ambil Antrean</span>
              <ArrowRight class="w-4 h-4" />
            </a>
          {/if}
        </div>
      {/if}
    </section>

    <!-- Bagian 2: Informasi Jadwal Pelayanan Puskesmas -->
    {#if infoPelayanan}
      <section
        bind:this={jadwalSectionEl}
        aria-label="Informasi Jadwal Pelayanan Poliklinik"
        class="scroll-mt-36 bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-6 shadow-card space-y-4"
      >
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-2.5">
            <div
              class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"
            >
              <Info class="w-4 h-4" />
            </div>
            <div>
              <h2 class="font-heading font-bold text-sm sm:text-base text-ink">
                Informasi Jadwal Pelayanan Poliklinik
              </h2>
              <p class="text-xs text-muted">Jadwal praktik harian layanan poliklinik puskesmas</p>
            </div>
          </div>
          <span
            class="text-xs font-mono font-semibold text-slate-800 bg-slate-50 px-3 py-1.5 rounded-xl border border-slate-200 self-start sm:self-center"
          >
            {infoPelayanan.jam_operasional}
          </span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
          {#if Array.isArray(infoPelayanan.poliklinik)}
            {#each infoPelayanan.poliklinik as p (p.nama)}
              {@const visual = getPoliVisual(p.nama)}
              {@const PoliIcon = visual.icon}
              <div
                class="p-3.5 sm:p-4 rounded-2xl border transition-all duration-200 hover:-translate-y-0.5 hover:shadow-2xs {visual.cardClass}"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2.5 min-w-0">
                    <div
                      class="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 {visual.iconWrap}"
                    >
                      <PoliIcon class="w-4 h-4" />
                    </div>
                    <span class="font-heading font-bold text-sm text-ink truncate">{p.nama}</span>
                  </div>
                  <span
                    class="font-mono text-xs font-bold px-2 py-0.5 rounded-md border shrink-0 {visual.badgeClass}"
                  >
                    Kode {p.kode}
                  </span>
                </div>
                <p class="text-xs text-slate-600 mt-2.5 leading-relaxed">{p.jadwal}</p>
              </div>
            {/each}
          {/if}
        </div>
      </section>
    {/if}

    <!-- Bagian 3: Riwayat Kunjungan Pasien -->
    <section
      bind:this={riwayatSectionEl}
      aria-label="Riwayat Kunjungan Poliklinik"
      class="scroll-mt-36 bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden"
    >
      <div class="px-4 sm:px-6 py-4 border-b border-slate-200/80 flex items-start sm:items-center justify-between gap-3">
        <div class="flex items-start sm:items-center gap-2.5 min-w-0">
          <div
            class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0"
          >
            <History class="w-4 h-4" />
          </div>
          <div class="min-w-0">
            <h2 class="font-heading font-bold text-sm sm:text-base text-ink leading-snug">
              Riwayat Kunjungan Poliklinik
            </h2>
            <p class="text-xs text-muted leading-snug mt-0.5">Catatan kunjungan & status pengambilan obat Anda</p>
          </div>
        </div>
        <span
          class="px-2.5 py-1 rounded-lg bg-slate-100 text-xs font-bold text-slate-700 tabular-nums shrink-0"
        >
          {riwayatList.length} Kunjungan
        </span>
      </div>

      {#if riwayatList.length === 0}
        <div class="p-4 sm:p-5">
          <EmptyState
            title="Belum ada riwayat"
            desc="Belum ada riwayat kunjungan poliklinik yang tercatat. Kunjungan Anda akan tampil di sini setelah selesai."
            icon={History}
          />
        </div>
      {:else}
        <div class="divide-y divide-slate-200/80">
          {#each visibleRiwayatList as item (item.id_pendaftaran)}
            {@const itemList = Array.isArray(item.items) ? item.items : []}
            {@const itemSemuaLuar =
              toBool(item.is_semua_resep_luar) ||
              (itemList.length > 0 && itemList.every((it) => toBool(it.is_resep_luar)))}
            {@const itemAdaLuar =
              toBool(item.ada_resep_luar) ||
              itemList.some((it) => toBool(it.is_resep_luar)) ||
              Boolean(item.catatan_resep_luar)}
            {@const poliVisual = getPoliVisual(item.poli_tujuan)}
            {@const RiwayatIcon = poliVisual.icon}
            <div class="p-4 sm:p-5 hover:bg-slate-50/75 transition-colors duration-150 space-y-2">
              <div class="flex items-start justify-between gap-2.5">
                <div class="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    class="px-2.5 py-0.5 rounded-lg border font-mono font-bold text-xs shrink-0 {poliVisual.ticketClass}"
                  >
                    {item.no_antrean}
                  </span>
                  <span class="inline-flex items-center gap-1.5 font-bold text-sm text-ink">
                    <RiwayatIcon class="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>{item.poli_tujuan}</span>
                  </span>
                  <span class="text-xs text-muted">
                    • {formatTanggal(item.tanggal_kunjungan, false)}
                  </span>
                </div>

                <div class="shrink-0">
                  <StatusBadge status={item.status_antrean} />
                </div>
              </div>

              <p class="text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                <span class="text-muted">Keluhan:</span>
                {item.keluhan_awal}
              </p>

              {#if item.status_penyiapan}
                <div class="flex flex-wrap items-center gap-2 pt-0.5">
                  <p
                    class="inline-flex items-center gap-1.5 text-xs font-semibold {itemSemuaLuar
                      ? 'text-amber-700'
                      : 'text-emeraldMed'}"
                  >
                    <Pill class="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {itemSemuaLuar
                        ? `Salinan Resep Luar (${
                            item.status_penyiapan === 'Diserahkan' ? 'Selesai' : 'Tebus di Apotek Luar'
                          })`
                        : `Status Obat Farmasi: ${
                            item.status_penyiapan === 'Diterima' ? 'Sedang Disiapkan' : item.status_penyiapan
                          }`}
                    </span>
                  </p>
                  {#if itemAdaLuar && !itemSemuaLuar}
                    <span class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                      Ada Resep Luar
                    </span>
                  {/if}
                </div>
              {/if}

              {#if item.catatan_resep_luar}
                <p
                  class="text-xs text-amber-800 bg-amber-50/90 border border-amber-200/80 rounded-xl px-3 py-1.5 mt-1 leading-relaxed"
                >
                  <strong>Catatan Resep:</strong>
                  {item.catatan_resep_luar}
                </p>
              {/if}
            </div>
          {/each}
        </div>

        <div
          class="px-4 sm:px-6 py-3 bg-slate-50/85 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted"
        >
          <span>
            Menampilkan
            <strong class="text-ink font-semibold">{visibleRiwayatList.length}</strong>
            dari
            <strong class="text-ink font-semibold">{riwayatList.length}</strong>
            riwayat kunjungan
          </span>

          {#if hasMoreRiwayat}
            <button
              type="button"
              onclick={() => {
                visibleRiwayatLimit += RIWAYAT_STEP;
              }}
              class="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-tealMed transition-colors"
            >
              <span>Muat Lebih Banyak ({riwayatList.length - visibleRiwayatList.length} lagi)</span>
              <ChevronDown class="w-3.5 h-3.5" />
            </button>
          {/if}
        </div>
      {/if}
    </section>
  </main>
</div>

<style>
  :global(.board.pasien-board)::before {
    content: none !important;
    display: none !important;
  }

  :global(.board.pasien-board .ecg-trace-line),
  :global(.board.pasien-board .heartbeat-icon) {
    animation-delay: 1.8s !important;
  }

  section[aria-label="Informasi Jadwal Pelayanan Poliklinik"],
  section[aria-label="Riwayat Kunjungan Poliklinik"] {
    content-visibility: auto;
    contain-intrinsic-size: auto 280px;
  }
</style>