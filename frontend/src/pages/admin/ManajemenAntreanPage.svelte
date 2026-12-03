<!-- frontend/src/pages/admin/ManajemenAntreanPage.svelte -->
<script>
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import { kunciGulir } from '../../lib/modal.js';
  import { mulaiPolling } from '../../lib/polling.js';
  import {
    Volume2,
    UserPlus,
    RefreshCw,
    CheckCircle2,
    XCircle,
    LogIn,
    X,
    Search,
    Stethoscope,
    Smile,
    Heart,
    Loader2,
    ShieldAlert,
    ArrowRight,
    AlertCircle,
    Layers,
    Sparkles,
    Ticket,
    ChevronDown,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { inisialDari } from '../../lib/format.js';
  import { scrollBoxTo } from '../../lib/scroll.js';
  import StatusBadge from '../../components/StatusBadge.svelte';
  import { toast, confirm } from '../../lib/toast.svelte.js';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const PAGE_STEP = 15;

  const poliWalkInOptions = [
    {
      nama: 'Poli Umum',
      kode: 'Kode A',
      sub: 'Pemeriksaan umum & demam',
      icon: Stethoscope,
      activeCard: 'bg-sky-50/90 border-[#0D4A8C] ring-2 ring-[#0D4A8C]/20 shadow-xs',
      activeIcon: 'bg-[#0D4A8C] text-white',
      idleIcon: 'bg-sky-50 text-[#0D4A8C]',
      activeBadge: 'bg-white text-[#0D4A8C] border-sky-200',
      filterActive: 'bg-[#0D4A8C] text-white border-[#0D4A8C] shadow-xs',
      pillClass: 'bg-sky-50/90 text-[#0D4A8C] border-sky-200/90',
      ticketClass: 'bg-sky-50 border-sky-200/90 text-[#0D4A8C]',
      previewBox: 'bg-sky-50/85 border-sky-200 text-[#0D4A8C]',
      submitBtn: 'bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C]',
    },
    {
      nama: 'Poli Gigi',
      kode: 'Kode B',
      sub: 'Perawatan gigi & mulut',
      icon: Smile,
      activeCard: 'bg-cyan-50/90 border-[#0284C7] ring-2 ring-cyan-500/20 shadow-xs',
      activeIcon: 'bg-[#0284C7] text-white',
      idleIcon: 'bg-cyan-50 text-[#0284C7]',
      activeBadge: 'bg-white text-cyan-800 border-cyan-200',
      filterActive: 'bg-[#0284C7] text-white border-[#0284C7] shadow-xs',
      pillClass: 'bg-cyan-50/90 text-cyan-800 border-cyan-200/90',
      ticketClass: 'bg-cyan-50 border-cyan-200/90 text-cyan-800',
      previewBox: 'bg-cyan-50/85 border-cyan-200 text-cyan-800',
      submitBtn: 'bg-gradient-to-r from-[#0369A1] to-[#0284C7] hover:from-[#075985] hover:to-[#0369A1]',
    },
    {
      nama: 'Poli KIA',
      kode: 'Kode C',
      sub: 'Ibu, anak & imunisasi',
      icon: Heart,
      activeCard: 'bg-rose-50/85 border-rose-600 ring-2 ring-rose-500/20 shadow-xs',
      activeIcon: 'bg-rose-600 text-white',
      idleIcon: 'bg-rose-50 text-rose-600',
      activeBadge: 'bg-white text-rose-700 border-rose-200',
      filterActive: 'bg-rose-600 text-white border-rose-600 shadow-xs',
      pillClass: 'bg-rose-50/90 text-rose-700 border-rose-200/90',
      ticketClass: 'bg-rose-50 border-rose-200/90 text-rose-700',
      previewBox: 'bg-rose-50/80 border-rose-200 text-rose-700',
      submitBtn: 'bg-rose-600 hover:bg-rose-700',
    },
  ];

  const poliThemeMap = new Map(poliWalkInOptions.map((item) => [item.nama, item]));

  const quickKeluhanChips = [
    'Demam dan batuk pilek',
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

  function getPoliTheme(poliNama) {
    return poliThemeMap.get(poliNama) || null;
  }

  function poliIconColor(nama) {
    return nama === 'Poli Umum'
      ? 'text-[#0D4A8C]'
      : nama === 'Poli Gigi'
        ? 'text-[#0284C7]'
        : 'text-rose-600';
  }

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function hasSamePayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_pendaftaran !== b.id_pendaftaran ||
        a.status_antrean !== b.status_antrean ||
        a.poli_tujuan !== b.poli_tujuan ||
        (a.keluhan_awal || '') !== (b.keluhan_awal || '')
      ) {
        return false;
      }
    }
    return true;
  }

  // Render modal langsung di document.body agar posisi fixed selalu terkunci ke viewport
  function portal(node) {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      },
    };
  }

  let antreanList = $state([]);
  let filterPoli = $state('Semua');
  let visibleLimit = $state(PAGE_STEP);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);
  let tablePulse = $state(false);
  let apiError = $state('');
  let updatingId = $state(null);
  let isDesktop = $state(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  let activeController = null;
  let activeIsSilent = false;
  let hasInitialFetch = false;
  let isDestroyed = false;
  let activeStatusToastId = null;

  // State Modal Walk-In Loket
  let showWalkInModal = $state(false);
  let modalVisible = $state(false);
  let pasienOptions = $state([]);
  let initialPasienCache = [];
  let loadingPasien = $state(false);
  let searchPasienQuery = $state('');
  let walkInForm = $state({
    id_pasien_target: '',
    poli_tujuan: '',
    keluhan_awal: '',
  });
  let walkInErrors = $state({
    pasien: '',
    poli: '',
    keluhan: '',
  });
  let savingWalkIn = $state(false);
  let walkInLock = false;
  let walkInRequestKey = createRequestKey();

  let searchInputEl = $state(null);
  let modalScrollEl = $state(null);

  let closeModalTimer = null;
  let focusModalTimer = null;
  let searchDebounceTimer = null;
  let syncedBadgeTimer = null;
  let tablePulseTimer = null;
  let searchController = null;
  let searchReqSeq = 0;

  async function loadAntrean(silent = false, isManualRefresh = false, externalSignal = null) {
    if (isDestroyed) return;

    if (silent && (refreshing || (activeController && !activeIsSilent))) {
      return;
    }
    if (isManualRefresh && refreshing) return;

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
    const startedAt = Date.now();

    if (isManualRefresh) {
      refreshing = true;
      justRefreshed = false;
      if (syncedBadgeTimer) {
        clearTimeout(syncedBadgeTimer);
        syncedBadgeTimer = null;
      }
    }

    if (!silent) {
      loading = true;
      apiError = '';
    }

    try {
      const res = await api.get('/antrean/loket?tanggal=hari-ini', {
        signal: controller.signal,
      });

      if (isDestroyed || controller.signal.aborted) return;

      if (isManualRefresh) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 340) {
          await new Promise((resolve) => setTimeout(resolve, 340 - elapsed));
        }
        if (isDestroyed || controller.signal.aborted) return;
      }

      const nextData = Array.isArray(res.data) ? res.data : [];
      if (!hasInitialFetch || !hasSamePayload(antreanList, nextData)) {
        hasInitialFetch = true;
        antreanList = nextData;
      }

      if (apiError) apiError = '';

      if (isManualRefresh) {
        justRefreshed = true;
        tablePulse = true;
        toast.success('Daftar antrean loket berhasil diperbarui.');

        if (tablePulseTimer) clearTimeout(tablePulseTimer);
        tablePulseTimer = setTimeout(() => {
          tablePulse = false;
          tablePulseTimer = null;
        }, 280);

        syncedBadgeTimer = setTimeout(() => {
          justRefreshed = false;
          syncedBadgeTimer = null;
        }, 1400);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;
      const msg = err.response?.data?.message || 'Gagal memuat daftar antrean loket.';
      if (!silent) {
        apiError = msg;
        toast.error(msg);
      }
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      if (activeController === controller) {
        activeController = null;
        activeIsSilent = false;
        if (!isDestroyed) {
          if (!silent) loading = false;
          if (isManualRefresh) refreshing = false;
        }
      }
    }
  }

  $effect(() => {
    isDestroyed = false;
    untrack(() => loadAntrean(false, false));

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 768px)')
        : null;
    if (mq) isDesktop = mq.matches;
    const onMqChange = (e) => {
      isDesktop = e.matches;
    };
    mq?.addEventListener('change', onMqChange);

    let stopPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        stopPolling = mulaiPolling(
          (signal) => loadAntrean(true, false, signal),
          POLL_INTERVAL_MS
        );
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (stopPolling) stopPolling();
      mq?.removeEventListener('change', onMqChange);
      clearModalTimers();
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (tablePulseTimer) clearTimeout(tablePulseTimer);
      if (activeController) activeController.abort();
    };
  });

  function handleSelectFilterPoli(nextPoli) {
    if (nextPoli === filterPoli) return;
    filterPoli = nextPoli;
    visibleLimit = PAGE_STEP;
  }

  function clearModalTimers() {
    if (closeModalTimer) {
      clearTimeout(closeModalTimer);
      closeModalTimer = null;
    }
    if (focusModalTimer) {
      clearTimeout(focusModalTimer);
      focusModalTimer = null;
    }
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (searchController) {
      searchController.abort();
      searchController = null;
    }
  }

  function resetWalkInState() {
    searchReqSeq += 1;
    walkInForm = {
      id_pasien_target: '',
      poli_tujuan: '',
      keluhan_awal: '',
    };
    walkInErrors = {
      pasien: '',
      poli: '',
      keluhan: '',
    };
    searchPasienQuery = '';
    loadingPasien = false;
    walkInRequestKey = createRequestKey();
  }

  function handleCloseWalkIn() {
    if (savingWalkIn || walkInLock) return;
    clearModalTimers();
    modalVisible = false;
    closeModalTimer = setTimeout(() => {
      closeModalTimer = null;
      showWalkInModal = false;
      resetWalkInState();
    }, 240);
  }

  $effect(() => {
    if (!showWalkInModal) return;

    const bukaKunci = kunciGulir();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleCloseWalkIn();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      bukaKunci();
    };
  });

  async function handleOpenWalkIn() {
    clearModalTimers();
    resetWalkInState();
    if (initialPasienCache.length > 0) {
      pasienOptions = initialPasienCache;
    }

    showWalkInModal = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        modalVisible = true;
        focusModalTimer = setTimeout(() => {
          focusModalTimer = null;
          searchInputEl?.focus({ preventScroll: true });
        }, 160);
      });
    });

    const seq = ++searchReqSeq;
    const controller = new AbortController();
    searchController = controller;
    loadingPasien = true;
    try {
      const res = await api.get('/antrean/cari-pasien?q=', { signal: controller.signal });
      if (seq !== searchReqSeq || controller.signal.aborted) return;
      const list = Array.isArray(res.data) ? res.data : [];
      initialPasienCache = list;
      pasienOptions = list;
    } catch (err) {
      if (seq !== searchReqSeq || isAbortError(err)) return;
      toast.error(err.response?.data?.message || 'Gagal memuat daftar pasien terdaftar.');
    } finally {
      if (searchController === controller) {
        searchController = null;
      }
      if (seq === searchReqSeq) {
        loadingPasien = false;
      }
    }
  }

  function handleSearchPasienModal(q) {
    searchPasienQuery = q;
    if (searchDebounceTimer) {
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = null;
    }
    if (searchController) {
      searchController.abort();
      searchController = null;
    }

    const trimmed = q.trim();
    if (!trimmed && initialPasienCache.length > 0) {
      searchReqSeq += 1;
      pasienOptions = initialPasienCache;
      loadingPasien = false;
      return;
    }

    const seq = ++searchReqSeq;
    loadingPasien = true;

    searchDebounceTimer = setTimeout(async () => {
      searchDebounceTimer = null;
      const controller = new AbortController();
      searchController = controller;
      try {
        const res = await api.get(`/antrean/cari-pasien?q=${encodeURIComponent(q)}`, {
          signal: controller.signal,
        });
        if (seq !== searchReqSeq || controller.signal.aborted) return;
        const list = Array.isArray(res.data) ? res.data : [];
        pasienOptions = list;
      } catch (err) {
        if (isAbortError(err)) return;
      } finally {
        if (searchController === controller) {
          searchController = null;
        }
        if (seq === searchReqSeq) {
          loadingPasien = false;
        }
      }
    }, 180);
  }

  function handleSelectPasienWalkIn(pasien) {
    if (savingWalkIn || walkInLock) return;
    const targetId = String(pasien.id_pasien);
    walkInForm.id_pasien_target = walkInForm.id_pasien_target === targetId ? '' : targetId;
    if (walkInForm.id_pasien_target) {
      walkInErrors.pasien = '';
    }
  }

  function handleSelectPoliWalkIn(namaPoli) {
    if (savingWalkIn || walkInLock) return;
    walkInForm.poli_tujuan = walkInForm.poli_tujuan === namaPoli ? '' : namaPoli;
    if (walkInForm.poli_tujuan) {
      walkInErrors.poli = '';
    }
  }

  function handleSelectKeluhanChip(chipText) {
    if (savingWalkIn || walkInLock) return;
    const current = walkInForm.keluhan_awal.trim();
    if (!current) {
      walkInForm.keluhan_awal = chipText;
      walkInErrors.keluhan = '';
      return;
    }
    if (current.toLowerCase().includes(chipText.toLowerCase())) return;
    walkInForm.keluhan_awal = `${current}, ${chipText.toLowerCase()}`;
    walkInErrors.keluhan = '';
  }

  function tampilkanNotifTunggal(tipe, pesan, judul, durasi = 3200) {
    if (activeStatusToastId !== null) {
      toast.dismiss(activeStatusToastId);
      activeStatusToastId = null;
    }
    if (tipe === 'success') {
      activeStatusToastId = toast.success(pesan, judul, { duration: durasi });
    } else if (tipe === 'warning') {
      activeStatusToastId = toast.warning(pesan, judul, { duration: durasi });
    } else {
      activeStatusToastId = toast.info(pesan, judul, { duration: durasi });
    }
  }

  async function handleUbahStatus(row, statusBaru) {
    if (!row || updatingId === row.id_pendaftaran) return;

    if (statusBaru === 'Batal') {
      updatingId = row.id_pendaftaran;
      const agreed = await confirm({
        title: 'Batalkan Antrean Pasien?',
        message: `Apakah Anda yakin ingin membatalkan nomor antrean ${row.no_antrean} atas nama ${row.nama_lengkap}?`,
        confirmText: 'Ya, Batalkan Antrean',
        cancelText: 'Kembali',
        variant: 'danger',
      });
      if (!agreed) {
        updatingId = null;
        return;
      }
    } else {
      updatingId = row.id_pendaftaran;
    }

    try {
      const res = await api.patch(`/antrean/${row.id_pendaftaran}/status`, {
        status_antrean: statusBaru,
      });

      if (statusBaru === 'Dipanggil') {
        const callSeq = Number(res.data?.call_seq || 1);
        const sedangPanggilUlang = callSeq > 1 || row.status_antrean === 'Dipanggil';
        tampilkanNotifTunggal(
          'info',
          `Sinyal panggilan ${sedangPanggilUlang ? `ulang (ke-${callSeq}) ` : ''}untuk ${row.no_antrean} (${row.nama_lengkap}) dikirim ke perangkat pasien.`,
          sedangPanggilUlang ? 'Panggilan Ulang Terkirim' : 'Panggilan Terkirim',
          2400
        );
      } else if (statusBaru === 'Diperiksa') {
        tampilkanNotifTunggal(
          'success',
          `Pasien ${row.nama_lengkap} (${row.no_antrean}) ditandai sedang diperiksa di ${row.poli_tujuan}.`,
          'Masuk Ruang Poliklinik'
        );
      } else if (statusBaru === 'Batal') {
        tampilkanNotifTunggal(
          'warning',
          `Antrean ${row.no_antrean} (${row.nama_lengkap}) telah dibatalkan.`,
          'Antrean Dibatalkan'
        );
      }

      await loadAntrean(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui status antrean.');
    } finally {
      updatingId = null;
    }
  }

  async function handleDaftarWalkIn(e) {
    e.preventDefault();
    e.stopPropagation();

    if (walkInLock || savingWalkIn) return;

    walkInErrors = { pasien: '', poli: '', keluhan: '' };
    let hasError = false;

    if (!walkInForm.id_pasien_target) {
      walkInErrors.pasien = 'Pasien terdaftar wajib dipilih terlebih dahulu.';
      hasError = true;
    }

    if (!walkInForm.poli_tujuan) {
      walkInErrors.poli = 'Poliklinik tujuan wajib dipilih terlebih dahulu.';
      hasError = true;
    }

    if (!walkInForm.keluhan_awal.trim()) {
      walkInErrors.keluhan = 'Keluhan awal pasien wajib diisi.';
      hasError = true;
    }

    if (hasError) {
      toast.warning(
        'Lengkapi pilihan pasien, poliklinik, dan keluhan awal terlebih dahulu.',
        'Data Walk-In Belum Lengkap'
      );
      if (walkInErrors.pasien || walkInErrors.poli) {
        scrollBoxTo(modalScrollEl, 0);
      }
      return;
    }

    walkInLock = true;
    savingWalkIn = true;
    try {
      const res = await api.post(
        '/antrean/daftar',
        {
          id_pasien_target: Number(walkInForm.id_pasien_target),
          poli_tujuan: walkInForm.poli_tujuan,
          keluhan_awal: walkInForm.keluhan_awal.trim(),
        },
        {
          headers: {
            'X-Idempotency-Key': walkInRequestKey,
          },
        }
      );

      const poliTujuan = walkInForm.poli_tujuan;
      clearModalTimers();
      modalVisible = false;
      closeModalTimer = setTimeout(() => {
        closeModalTimer = null;
        showWalkInModal = false;
        resetWalkInState();
      }, 240);

      toast.success(
        res.data?.data?.no_antrean
          ? `Nomor antrean ${res.data.data.no_antrean} (${poliTujuan}) berhasil diterbitkan.`
          : 'Nomor antrean loket berhasil diterbitkan.',
        'Antrean Walk-In Terbit'
      );
      await loadAntrean(true);
    } catch (err) {
      walkInRequestKey = createRequestKey();
      toast.error(err.response?.data?.message || 'Gagal menerbitkan antrean loket.');
    } finally {
      walkInLock = false;
      savingWalkIn = false;
    }
  }

  const safeList = $derived(Array.isArray(antreanList) ? antreanList : []);

  const queueSummary = $derived.by(() => {
    const byPoli = {
      'Poli Umum': [],
      'Poli Gigi': [],
      'Poli KIA': [],
    };
    let dipanggil = null;

    for (let i = 0; i < safeList.length; i++) {
      const item = safeList[i];
      if (!dipanggil && item.status_antrean === 'Dipanggil') {
        dipanggil = item;
      }
      if (byPoli[item.poli_tujuan]) {
        byPoli[item.poli_tujuan].push(item);
      }
    }

    return {
      byPoli,
      counts: {
        Semua: safeList.length,
        'Poli Umum': byPoli['Poli Umum'].length,
        'Poli Gigi': byPoli['Poli Gigi'].length,
        'Poli KIA': byPoli['Poli KIA'].length,
      },
      sedangDipanggil: dipanggil,
    };
  });

  const filteredList = $derived(
    filterPoli === 'Semua' ? safeList : queueSummary.byPoli[filterPoli] || []
  );
  const visibleList = $derived(filteredList.slice(0, visibleLimit));
  const hasMore = $derived(filteredList.length > visibleLimit);
  const sedangDipanggil = $derived(queueSummary.sedangDipanggil);

  const selectedWalkInPasien = $derived(
    pasienOptions.find((p) => String(p.id_pasien) === String(walkInForm.id_pasien_target)) || null
  );
  const activePoliTheme = $derived(getPoliTheme(walkInForm.poli_tujuan));
  const ActivePoliIcon = $derived(activePoliTheme?.icon ?? Ticket);

  const filterTabs = [
    {
      nama: 'Semua',
      icon: Layers,
      activeClass: 'bg-[#072448] text-white border-[#072448] shadow-xs',
      idleIconClass: 'text-slate-500',
    },
    ...poliWalkInOptions.map((item) => ({
      nama: item.nama,
      icon: item.icon,
      activeClass: item.filterActive,
      idleIconClass: poliIconColor(item.nama),
    })),
  ];

  const initialsOf = (nama) => inisialDari(nama, 'P');
</script>

<div class="bg-clinical-grid flex flex-col">
  <div
    class="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4 lg:pb-8 gap-6 lg:gap-8"
  >
    <main id="konten-utama" tabindex="-1" class="flex-1 min-w-0 space-y-5 sm:space-y-6">
      <div class="page-head flex flex-col sm:flex-row sm:items-end justify-between gap-3.5">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0D4A8C]">
              Kendali Antrean Loket
            </span>
            <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <span class="live-dot shrink-0"></span>
              <span>Real Time</span>
            </span>
          </div>
          <h1 class="font-heading text-xl sm:text-2xl font-bold text-ink">Manajemen Antrean Loket</h1>
          <p class="text-xs sm:text-sm text-muted">
            Panggil nomor antrean pasien, arahkan ke poliklinik, atau terbitkan antrean loket
          </p>
        </div>

        <div class="flex flex-col min-[380px]:flex-row sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onclick={() => loadAntrean(false, true)}
            disabled={refreshing}
            aria-busy={refreshing}
            class="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.97] shadow-2xs transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:opacity-75 disabled:cursor-wait shrink-0 {justRefreshed
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-sky-200/90 bg-sky-50/80 text-[#0D4A8C] hover:bg-sky-100/90 hover:border-sky-300 hover:-translate-y-0.5'}"
          >
            {#if justRefreshed && !refreshing}
              <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Real Time</span>
            {:else}
              <RefreshCw
                aria-hidden="true"
                class="w-4 h-4 text-[#0D4A8C] shrink-0 transition-transform duration-300 {refreshing
                  ? 'animate-spin motion-reduce:animate-none'
                  : ''}"
              />
              <span>{refreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
            {/if}
          </button>

          <button
            type="button"
            onclick={handleOpenWalkIn}
            class="min-h-[42px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer"
          >
            <UserPlus class="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Antrean Walk-In</span>
          </button>
        </div>
      </div>

      {#if apiError}
        <div
          role="alert"
          class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-center gap-2.5"
        >
          <AlertCircle class="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
          <span>{apiError}</span>
        </div>
      {/if}

      {#if sedangDipanggil}
        <div
          class="banner-enter bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white rounded-2xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div class="flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div
              class="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0"
            >
              <Volume2 class="w-5 h-5 sm:w-6 sm:h-6 text-sky-200 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <p class="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                Sedang Dipanggil Menuju Poliklinik
              </p>
              <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 mt-0.5">
                <span class="font-mono text-xl sm:text-2xl font-extrabold">{sedangDipanggil.no_antrean}</span>
                <span class="text-sm sm:text-base font-bold truncate">— {sedangDipanggil.nama_lengkap}</span>
                <span class="text-xs px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 font-semibold">
                  {sedangDipanggil.poli_tujuan}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={updatingId === sedangDipanggil.id_pendaftaran}
            onclick={() => handleUbahStatus(sedangDipanggil, 'Diperiksa')}
            class="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white text-[#0D4A8C] hover:bg-sky-50 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-xs font-bold shadow-2xs shrink-0 transition-all duration-200 disabled:opacity-60"
          >
            <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Konfirmasi Masuk Ruang Poli</span>
          </button>
        </div>
      {/if}

      <!-- Filter Poliklinik dengan Ikon & Warna Berbeda -->
      <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        {#each filterTabs as tab (tab.nama)}
          {@const Icon = tab.icon}
          {@const isActive = filterPoli === tab.nama}
          {@const count = queueSummary.counts[tab.nama] ?? 0}
          <button
            type="button"
            aria-pressed={isActive}
            onclick={() => handleSelectFilterPoli(tab.nama)}
            class="min-h-[40px] inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {isActive
              ? tab.activeClass
              : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'}"
          >
            <Icon
              aria-hidden="true"
              class="w-3.5 h-3.5 shrink-0 transition-colors duration-200 {isActive ? 'text-white' : tab.idleIconClass}"
            />
            <span class="truncate">{tab.nama}</span>
            <span
              class="px-1.5 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 transition-colors duration-200 {isActive
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-600'}"
            >
              {count}
            </span>
          </button>
        {/each}
      </div>

      <div
        class="bg-white border border-slate-200/90 rounded-2xl shadow-card overflow-hidden transition-shadow duration-200 {tablePulse
          ? 'ring-2 ring-emerald-300/70'
          : ''}"
      >
        {#if !isDesktop}
          <!-- TAMPILAN KARTU MOBILE (< md) -->
          <div class="divide-y divide-slate-200/80">
            {#if loading && safeList.length === 0}
              {#each [1, 2, 3] as n (n)}
                <div class="p-4 space-y-3 animate-pulse motion-reduce:animate-none">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2">
                      <div class="h-6 w-16 bg-slate-200 rounded-lg"></div>
                      <div class="h-6 w-24 bg-slate-100 rounded-lg"></div>
                    </div>
                    <div class="h-6 w-20 bg-slate-200 rounded-full"></div>
                  </div>
                  <div class="h-16 bg-slate-100 rounded-xl"></div>
                  <div class="h-9 bg-slate-100 rounded-xl"></div>
                </div>
              {/each}
            {:else if visibleList.length === 0}
              <div class="p-5">
                <EmptyState
                  title="Belum ada antrean"
                  desc="Antrean untuk kategori poliklinik ini belum ada. Pasien yang mendaftar atau antrean walk-in akan muncul di sini."
                />
              </div>
            {:else}
              {#each visibleList as row (row.id_pendaftaran)}
                {@const poliTheme = getPoliTheme(row.poli_tujuan) || poliWalkInOptions[0]}
                {@const PoliIcon = poliTheme.icon}
                {@const isRowUpdating = updatingId === row.id_pendaftaran}
                <div class="p-4 space-y-3 hover:bg-sky-50/35 transition-colors">
                  <!-- Baris 1: Nomor Antrean, Poliklinik & Status -->
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        class="px-2.5 py-1 rounded-lg border font-mono font-bold text-xs shrink-0 {poliTheme.ticketClass}"
                      >
                        {row.no_antrean}
                      </span>
                      <span
                        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold {poliTheme.pillClass}"
                      >
                        <PoliIcon class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{row.poli_tujuan}</span>
                      </span>
                    </div>
                    <div class="shrink-0">
                      <StatusBadge status={row.status_antrean} />
                    </div>
                  </div>

                  <!-- Baris 2: Identitas Pasien & Keluhan Awal -->
                  <div class="rounded-xl bg-slate-50/90 border border-slate-200/80 p-3 space-y-2">
                    <div>
                      <p class="font-semibold text-sm text-ink leading-snug break-words">
                        {row.nama_lengkap || '—'}
                      </p>
                      <p class="text-[11px] text-muted font-mono mt-0.5">
                        NIK: {row.nik || '—'}
                      </p>
                    </div>

                    <div class="pt-2 border-t border-slate-200/70 text-xs">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-muted block">
                        Keluhan Awal
                      </span>
                      <p class="text-slate-700 mt-0.5 break-words leading-relaxed">
                        {row.keluhan_awal || '—'}
                      </p>
                    </div>
                  </div>

                  <!-- Baris 3: Tindakan Loket -->
                  {#if ['Menunggu', 'Dipanggil'].includes(row.status_antrean)}
                    <div class="grid grid-cols-[1fr_1fr_auto] gap-2">
                      <button
                        type="button"
                        disabled={isRowUpdating}
                        onclick={() => handleUbahStatus(row, 'Dipanggil')}
                        aria-label="{row.status_antrean === 'Dipanggil' ? 'Panggil ulang' : 'Panggil'} {row.no_antrean} atas nama {row.nama_lengkap}"
                        class="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-50 text-[#0D4A8C] border border-sky-200/90 hover:bg-[#0277BD] hover:text-white hover:border-[#0277BD] active:scale-[0.97] text-xs font-semibold transition-colors disabled:opacity-50"
                      >
                        <Volume2 class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{row.status_antrean === 'Dipanggil' ? 'Ulangi' : 'Panggil'}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRowUpdating}
                        onclick={() => handleUbahStatus(row, 'Diperiksa')}
                        aria-label="Konfirmasi {row.no_antrean} masuk ruang poli"
                        class="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C] active:scale-[0.97] text-white text-xs font-semibold shadow-2xs transition-all disabled:opacity-50"
                      >
                        <LogIn class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Masuk Poli</span>
                      </button>

                      <button
                        type="button"
                        disabled={isRowUpdating}
                        onclick={() => handleUbahStatus(row, 'Batal')}
                        title="Batalkan antrean"
                        aria-label="Batalkan antrean {row.no_antrean} atas nama {row.nama_lengkap}"
                        class="w-9.5 min-h-[38px] rounded-xl border border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 active:scale-[0.97] inline-flex items-center justify-center transition-colors disabled:opacity-50"
                      >
                        <XCircle class="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  {:else if row.status_antrean === 'Diperiksa'}
                    <div class="flex items-center justify-end text-xs font-medium text-indigo-600 pt-0.5">
                      <span>Sedang diperiksa di ruang poli</span>
                    </div>
                  {:else if row.status_antrean === 'Selesai'}
                    <div
                      class="flex items-center justify-end gap-1 text-xs font-semibold text-emerald-600 pt-0.5"
                    >
                      <CheckCircle2 class="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Tuntas</span>
                    </div>
                  {:else}
                    <div class="flex items-center justify-end text-xs font-medium text-slate-400 pt-0.5">
                      <span>Dibatalkan</span>
                    </div>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        {:else}
          <!-- TAMPILAN TABEL DESKTOP / TABLET (md ke atas) -->
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead
                class="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-muted border-b border-slate-200"
              >
                <tr>
                  <th class="px-4 py-3.5">No. Antrean</th>
                  <th class="px-4 py-3.5">Identitas Pasien</th>
                  <th class="px-4 py-3.5">Poli Tujuan</th>
                  <th class="px-4 py-3.5">Keluhan Awal</th>
                  <th class="px-4 py-3.5">Status</th>
                  <th class="px-4 py-3.5 text-right">Tindakan Loket</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/80">
                {#if loading && safeList.length === 0}
                  {#each [1, 2, 3] as n (n)}
                    <tr class="animate-pulse motion-reduce:animate-none">
                      <td class="px-4 py-4"><div class="h-6 w-16 bg-slate-200 rounded-lg"></div></td>
                      <td class="px-4 py-4 space-y-1.5">
                        <div class="h-4 w-36 bg-slate-200 rounded"></div>
                        <div class="h-3 w-28 bg-slate-100 rounded"></div>
                      </td>
                      <td class="px-4 py-4"><div class="h-6 w-24 bg-slate-100 rounded-md"></div></td>
                      <td class="px-4 py-4"><div class="h-4 w-44 bg-slate-100 rounded"></div></td>
                      <td class="px-4 py-4"><div class="h-6 w-20 bg-slate-200 rounded-full"></div></td>
                      <td class="px-4 py-4"><div class="h-8 w-28 bg-slate-100 rounded-full ml-auto"></div></td>
                    </tr>
                  {/each}
                {:else if visibleList.length === 0}
                  <tr>
                    <td colspan="6" class="px-4 py-8">
                      <EmptyState
                        title="Belum ada antrean"
                        desc="Antrean untuk kategori poliklinik ini belum ada. Pasien yang mendaftar atau antrean walk-in akan muncul di sini."
                      />
                    </td>
                  </tr>
                {:else}
                  {#each visibleList as row (row.id_pendaftaran)}
                    {@const poliTheme = getPoliTheme(row.poli_tujuan) || poliWalkInOptions[0]}
                    {@const PoliIcon = poliTheme.icon}
                    {@const isRowUpdating = updatingId === row.id_pendaftaran}
                    <tr class="hover:bg-sky-50/35 transition-colors duration-150">
                      <td class="px-4 py-3.5">
                        <span
                          class="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200/90 font-mono font-bold text-xs text-[#0D4A8C]"
                        >
                          {row.no_antrean}
                        </span>
                      </td>
                      <td class="px-4 py-3.5">
                        <p class="font-semibold text-ink">{row.nama_lengkap}</p>
                        <p class="text-xs text-muted font-mono">NIK: {row.nik}</p>
                      </td>
                      <td class="px-4 py-3.5">
                        <span
                          class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100/90 text-slate-700"
                        >
                          <PoliIcon class="w-3.5 h-3.5 {poliIconColor(row.poli_tujuan)}" aria-hidden="true" />
                          <span>{row.poli_tujuan}</span>
                        </span>
                      </td>
                      <td class="px-4 py-3.5 text-slate-700 max-w-xs">{row.keluhan_awal}</td>
                      <td class="px-4 py-3.5">
                        <StatusBadge status={row.status_antrean} />
                      </td>
                      <td class="px-4 py-3.5 text-right">
                        <div class="inline-flex flex-wrap items-center justify-end gap-2">
                          {#if ['Menunggu', 'Dipanggil'].includes(row.status_antrean)}
                            <button
                              type="button"
                              disabled={isRowUpdating}
                              onclick={() => handleUbahStatus(row, 'Dipanggil')}
                              aria-label="{row.status_antrean === 'Dipanggil' ? 'Panggil ulang' : 'Panggil'} {row.no_antrean} atas nama {row.nama_lengkap}"
                              class="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-sky-50 text-[#0D4A8C] border border-sky-200/90 hover:bg-[#0277BD] hover:text-white hover:border-[#0277BD] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] text-xs font-semibold shadow-2xs transition-all duration-150 disabled:opacity-50"
                            >
                              <Volume2 class="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{row.status_antrean === 'Dipanggil' ? 'Panggil Ulang' : 'Panggil'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isRowUpdating}
                              onclick={() => handleUbahStatus(row, 'Diperiksa')}
                              aria-label="Konfirmasi {row.no_antrean} masuk ruang poli"
                              class="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] text-white text-xs font-semibold shadow-xs transition-all duration-150 disabled:opacity-50"
                            >
                              <LogIn class="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Masuk Poli</span>
                            </button>

                            <button
                              type="button"
                              disabled={isRowUpdating}
                              onclick={() => handleUbahStatus(row, 'Batal')}
                              title="Batalkan antrean"
                              aria-label="Batalkan antrean {row.no_antrean} atas nama {row.nama_lengkap}"
                              class="w-9 h-9 rounded-full border border-rose-200 bg-rose-50/80 text-rose-600 hover:bg-rose-600 hover:text-white hover:border-rose-600 active:scale-[0.97] inline-flex items-center justify-center transition-all duration-150 disabled:opacity-50"
                            >
                              <XCircle class="w-4 h-4" aria-hidden="true" />
                            </button>
                          {:else if row.status_antrean === 'Diperiksa'}
                            <span class="text-xs font-medium text-indigo-600">Di Ruang Poli</span>
                          {:else if row.status_antrean === 'Selesai'}
                            <span class="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                              <CheckCircle2 class="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Tuntas</span>
                            </span>
                          {:else}
                            <span class="text-xs font-medium text-slate-400">Dibatalkan</span>
                          {/if}
                        </div>
                      </td>
                    </tr>
                  {/each}
                {/if}
              </tbody>
            </table>
          </div>
        {/if}

        {#if filteredList.length > 0}
          <div
            class="px-4 sm:px-5 py-3 bg-sky-50/60 border-t border-sky-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600"
          >
            <span>
              Menampilkan <strong class="font-mono text-[#072448]">{visibleList.length}</strong> dari
              <strong class="font-mono text-[#072448]">{filteredList.length}</strong> antrean
            </span>

            {#if hasMore}
              <button
                type="button"
                onclick={() => {
                  visibleLimit += PAGE_STEP;
                }}
                class="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200 bg-white hover:bg-sky-50 font-semibold text-[#0D4A8C] transition-colors"
              >
                <span>Muat Lebih Banyak ({filteredList.length - visibleList.length} lagi)</span>
                <ChevronDown class="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            {/if}
          </div>
        {/if}
      </div>
    </main>
  </div>

  <!-- Modal Tambah Antrean Walk-In — Dipasang via Portal & Mengunci Scroll Halaman -->
  {#if showWalkInModal}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      use:portal
      onclick={(e) => {
        if (e.target === e.currentTarget) handleCloseWalkIn();
      }}
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overscroll-none transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {modalVisible
        ? 'bg-slate-900/50 opacity-100'
        : 'bg-slate-900/0 opacity-0'}"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="walkin-modal-title"
        class="bg-white border border-slate-200/95 rounded-t-3xl sm:rounded-3xl max-w-2xl w-full max-h-[92dvh] sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {modalVisible
          ? 'opacity-100 scale-100 translate-y-0'
          : 'opacity-0 sm:scale-95 translate-y-6 sm:translate-y-4'}"
      >
        <!-- Header Modal Tema Azure -->
        <div
          class="shrink-0 px-5 py-4 sm:px-6 bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white flex items-start justify-between gap-3.5"
        >
          <div class="flex items-start gap-3 sm:gap-3.5 min-w-0">
            <div
              class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/15 border border-white/25 text-white shadow-xs flex items-center justify-center shrink-0"
            >
              <UserPlus class="w-5 h-5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <span class="text-[11px] font-bold uppercase tracking-wider text-sky-200 block">
                Loket Pendaftaran Langsung
              </span>
              <h2
                id="walkin-modal-title"
                class="font-heading font-bold text-base sm:text-xl text-white leading-tight mt-0.5"
              >
                Terbitkan Antrean Walk-In
              </h2>
              <p class="text-xs text-sky-100/90 mt-0.5">
                Pilih pasien terdaftar, tentukan poliklinik, lalu catat keluhan awal
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={savingWalkIn}
            onclick={handleCloseWalkIn}
            aria-label="Tutup modal"
            class="p-2 rounded-xl border border-white/15 bg-white/10 text-sky-100 hover:text-white hover:bg-white/20 active:scale-95 transition-all duration-150 shrink-0 disabled:opacity-50"
          >
            <X class="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onsubmit={handleDaftarWalkIn} novalidate class="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div bind:this={modalScrollEl} class="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto overscroll-contain">
            <!-- Langkah 1: Pencarian & Pemilihan Pasien Interaktif -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <label for="walkin-cari" class="block text-xs font-bold uppercase tracking-wider text-ink">
                  1. Cari & Pilih Pasien Terdaftar <span class="text-rose-600">*</span>
                </label>
                <span class="text-[11px] font-mono text-muted">
                  {loadingPasien ? 'Mencari...' : `${pasienOptions.length} pasien`}
                </span>
              </div>

              <div class="relative">
                <Search class="w-4 h-4 text-[#0D4A8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  id="walkin-cari"
                  bind:this={searchInputEl}
                  type="text"
                  autocomplete="off"
                  disabled={savingWalkIn}
                  value={searchPasienQuery}
                  oninput={(e) => handleSearchPasienModal(e.target.value)}
                  placeholder="Ketik nama lengkap atau 16 digit NIK pasien..."
                  class="w-full min-h-[44px] pl-10 pr-9 py-2.5 rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200 disabled:opacity-70"
                />
                {#if searchPasienQuery}
                  <button
                    type="button"
                    onclick={() => handleSearchPasienModal('')}
                    title="Hapus pencarian"
                    aria-label="Hapus pencarian"
                    class="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <X class="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                {:else if loadingPasien}
                  <Loader2 class="w-4 h-4 text-[#0D4A8C] animate-spin motion-reduce:animate-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                {/if}
              </div>

              <div
                class="rounded-2xl border p-1.5 max-h-40 overflow-y-auto overscroll-contain space-y-1 transition-colors {walkInErrors.pasien
                  ? 'border-rose-400 bg-rose-50/35'
                  : 'border-slate-200/90 bg-slate-50/60'}"
              >
                {#if pasienOptions.length === 0}
                  <div class="py-5 px-4 text-center text-xs text-muted">
                    {loadingPasien
                      ? 'Memuat daftar pasien terdaftar...'
                      : 'Pasien tidak ditemukan. Pastikan pasien sudah memiliki akun terdaftar.'}
                  </div>
                {:else}
                  {#each pasienOptions as p (p.id_pasien)}
                    {@const isSelected = String(p.id_pasien) === String(walkInForm.id_pasien_target)}
                    {@const isUnverified = p.is_verified !== undefined && Number(p.is_verified) === 0}
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      disabled={savingWalkIn}
                      onclick={() => handleSelectPasienWalkIn(p)}
                      class="w-full text-left px-3 py-2.5 rounded-xl border transition-all duration-150 flex items-center justify-between gap-3 disabled:opacity-70 {isSelected
                        ? 'bg-white border-[#0D4A8C] ring-2 ring-[#0D4A8C]/15 shadow-2xs'
                        : 'bg-transparent border-transparent hover:bg-white/95 hover:border-slate-200'}"
                    >
                      <div class="flex items-center gap-3 min-w-0">
                        <div
                          class="w-8 h-8 rounded-xl font-heading font-bold text-xs flex items-center justify-center shrink-0 transition-colors duration-150 {isSelected
                            ? 'bg-[#0D4A8C] text-white'
                            : 'bg-slate-200/80 text-slate-700'}"
                        >
                          {initialsOf(p.nama_lengkap)}
                        </div>
                        <div class="min-w-0">
                          <div class="flex flex-wrap items-center gap-1.5">
                            <p class="font-semibold text-sm text-ink truncate">{p.nama_lengkap}</p>
                            {#if isUnverified}
                              <span
                                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold shrink-0"
                              >
                                <ShieldAlert class="w-3 h-3" aria-hidden="true" />
                                <span>Belum Verifikasi</span>
                              </span>
                            {/if}
                          </div>
                          <p class="text-[11px] font-mono text-muted truncate">
                            NIK: {p.nik || '—'}{p.no_hp ? ` • ${p.no_hp}` : ''}
                          </p>
                        </div>
                      </div>

                      {#if isSelected}
                        <CheckCircle2 class="w-4 h-4 text-[#0D4A8C] shrink-0" aria-hidden="true" />
                      {/if}
                    </button>
                  {/each}
                {/if}
              </div>

              {#if walkInErrors.pasien}
                <p class="text-xs font-medium text-rose-600">{walkInErrors.pasien}</p>
              {/if}
            </div>

            <!-- Langkah 2: Pilih Poliklinik Tujuan -->
            <div class="space-y-2">
              <span class="block text-xs font-bold uppercase tracking-wider text-ink">
                2. Pilih Poliklinik Tujuan <span class="text-rose-600">*</span>
              </span>

              <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
                {#each poliWalkInOptions as opt (opt.nama)}
                  {@const Icon = opt.icon}
                  {@const isSelected = walkInForm.poli_tujuan === opt.nama}
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    disabled={savingWalkIn}
                    onclick={() => handleSelectPoliWalkIn(opt.nama)}
                    class="text-left p-3 sm:p-3.5 rounded-2xl border transition-all duration-150 flex items-center sm:block justify-between gap-3 disabled:opacity-70 {isSelected
                      ? opt.activeCard
                      : walkInErrors.poli
                        ? 'border-rose-300 bg-rose-50/25 hover:border-slate-300'
                        : 'border-slate-200/90 bg-white hover:border-sky-300 hover:bg-sky-50/35'}"
                  >
                    <div class="flex items-center sm:justify-between gap-2.5 sm:mb-2 min-w-0">
                      <span
                        class="w-9 h-9 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors {isSelected
                          ? opt.activeIcon
                          : opt.idleIcon}"
                      >
                        <Icon class="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div class="sm:hidden min-w-0">
                        <p class="text-xs font-bold text-ink truncate">{opt.nama}</p>
                        <p class="text-[11px] text-muted truncate">{opt.sub}</p>
                      </div>
                      <span
                        class="hidden sm:inline-block px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold {isSelected
                          ? opt.activeBadge
                          : 'bg-slate-50 text-slate-600 border-slate-200'}"
                      >
                        {opt.kode}
                      </span>
                    </div>

                    <span
                      class="sm:hidden px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold shrink-0 {isSelected
                        ? opt.activeBadge
                        : 'bg-slate-50 text-slate-600 border-slate-200'}"
                    >
                      {opt.kode}
                    </span>

                    <p class="hidden sm:block text-xs font-bold text-ink">{opt.nama}</p>
                    <p class="hidden sm:block text-[11px] text-muted mt-0.5 leading-tight">{opt.sub}</p>
                  </button>
                {/each}
              </div>

              {#if walkInErrors.poli}
                <p class="text-xs font-medium text-rose-600">{walkInErrors.poli}</p>
              {/if}
            </div>

            <!-- Langkah 3: Keluhan Awal Pasien -->
            <div class="space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <label for="walkin-keluhan" class="block text-xs font-bold uppercase tracking-wider text-ink">
                  3. Keluhan Awal Pasien <span class="text-rose-600">*</span>
                </label>
                <span class="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                  <Sparkles class="w-3 h-3 text-[#0D4A8C]" aria-hidden="true" />
                  <span>Klik cepat template keluhan</span>
                </span>
              </div>

              <div class="flex flex-wrap gap-1.5">
                {#each quickKeluhanChips as chip (chip)}
                  <button
                    type="button"
                    disabled={savingWalkIn}
                    onclick={() => handleSelectKeluhanChip(chip)}
                    class="min-h-[32px] px-2.5 py-1 rounded-full border border-sky-200/90 bg-sky-50/70 hover:bg-sky-100/90 active:scale-95 text-[11px] font-medium text-[#0D4A8C] transition-all disabled:opacity-60"
                  >
                    + {chip}
                  </button>
                {/each}
              </div>

              <textarea
                id="walkin-keluhan"
                rows="3"
                disabled={savingWalkIn}
                bind:value={walkInForm.keluhan_awal}
                oninput={() => {
                  if (walkInForm.keluhan_awal.trim()) walkInErrors.keluhan = '';
                }}
                placeholder="Catat keluhan utama pasien yang disampaikan di loket..."
                class="w-full rounded-xl border px-3.5 py-2.5 text-base sm:text-sm bg-slate-50/60 focus:bg-white focus:outline-none focus:ring-2 transition-all duration-200 disabled:opacity-70 {walkInErrors.keluhan
                  ? 'border-rose-400 focus:ring-rose-500/20 focus:border-rose-500'
                  : 'border-slate-300 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C]'}"
              ></textarea>

              {#if walkInErrors.keluhan}
                <p class="text-xs font-medium text-rose-600">{walkInErrors.keluhan}</p>
              {/if}
            </div>

            <!-- Ringkasan Pilihan Walk-In -->
            {#if selectedWalkInPasien || activePoliTheme}
              <div
                class="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs {activePoliTheme
                  ? activePoliTheme.previewBox
                  : 'bg-sky-50/75 border-sky-200 text-[#0D4A8C]'}"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <ActivePoliIcon class="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span class="font-semibold truncate">
                    {selectedWalkInPasien ? selectedWalkInPasien.nama_lengkap : 'Pasien belum dipilih'}
                  </span>
                  <ArrowRight class="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  <span class="font-bold">
                    {walkInForm.poli_tujuan || 'Poliklinik belum dipilih'}
                  </span>
                </div>
                {#if activePoliTheme}
                  <span class="font-mono text-[11px] font-bold uppercase">
                    {activePoliTheme.kode}
                  </span>
                {/if}
              </div>
            {/if}
          </div>

          <!-- Footer Modal -->
          <div
            class="shrink-0 px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-50/90 border-t border-slate-200/80 grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2.5"
          >
            <button
              type="button"
              onclick={handleCloseWalkIn}
              disabled={savingWalkIn}
              class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100/80 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-60"
            >
              Batal
            </button>

            <button
              type="submit"
              disabled={savingWalkIn}
              aria-busy={savingWalkIn}
              class="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:opacity-60 {activePoliTheme
                ? activePoliTheme.submitBtn
                : 'bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C]'}"
            >
              {#if savingWalkIn}
                <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>Menerbitkan...</span>
              {:else}
                <Ticket class="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Terbitkan Nomor Antrean</span>
              {/if}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}
</div>

<style>
  @keyframes bannerSlideIn {
    from {
      opacity: 1;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .banner-enter {
    animation: bannerSlideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
</style>