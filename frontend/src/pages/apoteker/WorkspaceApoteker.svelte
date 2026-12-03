<!-- frontend/src/pages/apoteker/WorkspaceApoteker.svelte -->
<script>
  import StatCard from '../../components/StatCard.svelte';
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import { kunciGulir } from '../../lib/modal.js';
  import { mulaiPolling } from '../../lib/polling.js';
  import {
    Pill,
    Package,
    RefreshCw,
    CheckCircle2,
    AlertTriangle,
    Plus,
    PlusCircle,
    Clock,
    ClipboardCheck,
    SlidersHorizontal,
    X,
    Search,
    PackageCheck,
    FileCheck2,
    Layers,
    Save,
    RotateCcw,
    Stethoscope,
    Loader2,
    Sparkles,
    ShieldAlert,
    ChevronDown,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { portal } from '../../lib/portal.js';
  import { scrollToEl } from '../../lib/scroll.js';
  import StatusBadge from '../../components/StatusBadge.svelte';
  import { toast, confirm } from '../../lib/toast.svelte.js';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const RESEP_STEP = 10;
  const OBAT_STEP = 15;

  const RESEP_STEPS = ['1. Disiapkan', '2. Siap Diambil', '3. Diserahkan'];

  const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

  function isLowStok(obat) {
    return Number(obat?.stok_tersedia) <= Number(obat?.stok_minimum || 10);
  }

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function hasSameResepPayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_resep !== b.id_resep ||
        a.status_penyiapan !== b.status_penyiapan ||
        a.no_antrean !== b.no_antrean ||
        (a.catatan_resep_luar || '') !== (b.catatan_resep_luar || '')
      ) {
        return false;
      }
      const itemsA = Array.isArray(a.items) ? a.items : [];
      const itemsB = Array.isArray(b.items) ? b.items : [];
      if (itemsA.length !== itemsB.length) return false;
      for (let j = 0; j < itemsA.length; j++) {
        const ia = itemsA[j];
        const ib = itemsB[j];
        if (
          ia.id_detail !== ib.id_detail ||
          Number(ia.jumlah) !== Number(ib.jumlah) ||
          Number(ia.stok_tersedia) !== Number(ib.stok_tersedia) ||
          toBool(ia.is_resep_luar) !== toBool(ib.is_resep_luar)
        ) {
          return false;
        }
      }
    }
    return true;
  }

  function hasSameObatPayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_obat !== b.id_obat ||
        a.nama_obat !== b.nama_obat ||
        a.jenis_obat !== b.jenis_obat ||
        Number(a.stok_tersedia) !== Number(b.stok_tersedia) ||
        Number(a.stok_minimum) !== Number(b.stok_minimum) ||
        a.satuan !== b.satuan ||
        (a.poli || '') !== (b.poli || '')
      ) {
        return false;
      }
    }
    return true;
  }

  function getResepStepIndex(status) {
    if (status === 'Diserahkan') return 2;
    if (status === 'Siap Diambil') return 1;
    return 0;
  }

  function getPoliBadgeStyle(poli) {
    if (poli === 'Poli Gigi') return 'bg-indigo-50 border-indigo-200 text-indigo-700';
    if (poli === 'Poli KIA') return 'bg-rose-50 border-rose-200 text-rose-700';
    return 'bg-sky-50 border-sky-200 text-[#0D4A8C]';
  }

  const EMPTY_OBAT = {
    nama_obat: '',
    jenis_obat: 'Tablet',
    stok_tersedia: 50,
    stok_minimum: 10,
    satuan: 'Tablet',
    poli: 'Poli Umum',
  };

  let activeTab = $state('resep');
  let tabSwitching = $state(false);
  let resepFilter = $state('aktif');
  let resepSearch = $state('');
  let obatSearch = $state('');
  let obatStockFilter = $state('semua');

  let visibleResepLimit = $state(RESEP_STEP);
  let visibleObatLimit = $state(OBAT_STEP);
  let isDesktop = $state(
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : false
  );

  let resepList = $state([]);
  let obatList = $state([]);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);
  let processingId = $state(null);
  let restockingId = $state(null);

  let actionLock = false;
  let restockLock = false;
  let saveObatLock = false;
  let editObatLock = false;

  // Input jumlah tambah stok bebas per id_obat
  let customStokMap = $state({});

  // Modal Tambah Obat Baru
  let showAddObat = $state(false);
  let addModalVisible = $state(false);
  let newObat = $state({ ...EMPTY_OBAT });
  let savingObat = $state(false);

  // Modal Atur Stok & Batas Minimum Obat
  let editingObat = $state(null);
  let editModalVisible = $state(false);
  let updatingObat = $state(false);

  let workspaceContentEl = $state(null);

  let activeController = null;
  let activeIsSilent = false;
  let hasInitialFetch = false;
  let isDestroyed = false;
  let addModalTimer = null;
  let editModalTimer = null;
  let tabSwitchTimer = null;
  let syncedBadgeTimer = null;

  function clearAddTimers() {
    if (addModalTimer) {
      clearTimeout(addModalTimer);
      addModalTimer = null;
    }
  }

  function clearEditTimers() {
    if (editModalTimer) {
      clearTimeout(editModalTimer);
      editModalTimer = null;
    }
  }

  function unlockAutofillGuard(e) {
    if (e.currentTarget?.hasAttribute('readonly')) {
      e.currentTarget.removeAttribute('readonly');
    }
  }

  async function loadFarmasiData(silent = false, isManualRefresh = false, externalSignal = null) {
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
    }

    try {
      const [resepRes, obatRes] = await Promise.all([
        api.get('/farmasi/resep-masuk', { signal: controller.signal }),
        api.get('/farmasi/obat', { signal: controller.signal }),
      ]);

      if (isDestroyed || controller.signal.aborted) return;

      if (isManualRefresh) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 340) {
          await new Promise((resolve) => setTimeout(resolve, 340 - elapsed));
        }
        if (isDestroyed || controller.signal.aborted) return;
      }

      const nextResep = Array.isArray(resepRes.data) ? resepRes.data : [];
      const nextObat = Array.isArray(obatRes.data?.obatList) ? obatRes.data.obatList : [];

      if (!hasInitialFetch || !hasSameResepPayload(resepList, nextResep)) {
        resepList = nextResep;
      }

      if (!hasInitialFetch || !hasSameObatPayload(obatList, nextObat)) {
        obatList = nextObat;
      }

      hasInitialFetch = true;

      if (isManualRefresh) {
        justRefreshed = true;
        toast.success('Data resep masuk & inventaris apotek berhasil diperbarui.');
        syncedBadgeTimer = setTimeout(() => {
          justRefreshed = false;
          syncedBadgeTimer = null;
        }, 1400);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;
      if (!silent) {
        toast.error(err.response?.data?.message || 'Gagal memuat data resep dan inventaris apotek.');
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
    untrack(() => loadFarmasiData(false, false));

    const mq = window.matchMedia('(min-width: 768px)');
    isDesktop = mq.matches;
    const onMqChange = (e) => {
      isDesktop = e.matches;
    };
    mq.addEventListener('change', onMqChange);

    let stopPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        stopPolling = mulaiPolling(async (signal) => {
          if (
            showAddObat ||
            editingObat ||
            actionLock ||
            restockLock ||
            processingId !== null ||
            restockingId !== null
          ) {
            return;
          }
          await loadFarmasiData(true, false, signal);
        }, POLL_INTERVAL_MS);
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (stopPolling) stopPolling();
      mq.removeEventListener('change', onMqChange);
      clearAddTimers();
      clearEditTimers();
      if (tabSwitchTimer) clearTimeout(tabSwitchTimer);
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (activeController) activeController.abort();
    };
  });

  function switchMainTab(nextTab, scrollToContent = false) {
    if (nextTab !== activeTab) {
      if (tabSwitchTimer) clearTimeout(tabSwitchTimer);
      tabSwitching = true;
      activeTab = nextTab;
      tabSwitchTimer = setTimeout(() => {
        tabSwitching = false;
        tabSwitchTimer = null;
      }, 160);
    }
    if (scrollToContent) {
      scrollToEl(workspaceContentEl, { offset: -88 });
    }
  }

  function openAddObatModal() {
    clearAddTimers();
    newObat = { ...EMPTY_OBAT };
    addModalVisible = false;
    showAddObat = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        addModalVisible = true;
      });
    });
  }

  function closeAddObatModal(force = false) {
    if (!force && savingObat) return;
    clearAddTimers();
    addModalVisible = false;
    addModalTimer = setTimeout(() => {
      addModalTimer = null;
      showAddObat = false;
    }, 240);
  }

  function openEditObatModal(obat) {
    clearEditTimers();
    editModalVisible = false;
    editingObat = { ...obat };
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        editModalVisible = true;
      });
    });
  }

  function closeEditObatModal(force = false) {
    if (!force && updatingObat) return;
    clearEditTimers();
    editModalVisible = false;
    editModalTimer = setTimeout(() => {
      editModalTimer = null;
      editingObat = null;
    }, 240);
  }

  // Kunci penuh scroll halaman belakang saat salah satu modal terbuka
  $effect(() => {
    const isAnyModalOpen = Boolean(showAddObat || editingObat);
    if (!isAnyModalOpen) return;

    const bukaKunci = kunciGulir();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showAddObat && !savingObat) closeAddObatModal();
        if (editingObat && !updatingObat) closeEditObatModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      bukaKunci();
    };
  });

  async function handleUpdateStatusResep(resep, statusBaru) {
    if (actionLock || processingId !== null) return;
    actionLock = true;
    processingId = resep.id_resep;
    try {
      const res = await api.patch(`/farmasi/resep/${resep.id_resep}/status`, {
        status_penyiapan: statusBaru,
      });
      toast.success(
        res.data?.message ||
          `Resep ${resep.no_antrean} (${resep.nama_pasien}) diperbarui menjadi "${statusBaru}".`,
        'Status Resep Diperbarui'
      );
      await loadFarmasiData(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui status penyiapan resep.');
    } finally {
      actionLock = false;
      processingId = null;
    }
  }

  async function handleSerahkanObat(resep) {
    if (actionLock || processingId !== null) return;
    actionLock = true;

    const items = Array.isArray(resep.items) ? resep.items : [];
    const isSemuaResepLuar = items.length > 0 && items.every((it) => toBool(it.is_resep_luar));

    try {
      const agreed = await confirm({
        title: isSemuaResepLuar ? 'Konfirmasi Salinan Resep Luar' : 'Konfirmasi Penyerahan Obat',
        message: isSemuaResepLuar
          ? `Konfirmasi penyerahan salinan resep luar untuk pasien ${resep.nama_pasien} (${resep.no_antrean})? Tidak ada pengurangan stok obat puskesmas.`
          : `Konfirmasi penyerahan obat untuk pasien ${resep.nama_pasien} (${resep.no_antrean})? Stok obat pada inventaris farmasi akan otomatis berkurang sesuai resep internal.`,
        confirmText: isSemuaResepLuar ? 'Ya, Selesaikan Resep Luar' : 'Ya, Serahkan Obat',
        cancelText: 'Batal',
      });

      if (!agreed) return;

      processingId = resep.id_resep;
      const res = await api.post(`/farmasi/resep/${resep.id_resep}/serahkan`);
      toast.success(
        res.data?.message ||
          (isSemuaResepLuar
            ? `Salinan resep luar untuk ${resep.nama_pasien} telah diserahkan.`
            : `Obat untuk ${resep.nama_pasien} telah diserahkan dan stok inventaris diperbarui.`),
        isSemuaResepLuar ? 'Salinan Resep Selesai' : 'Penyerahan Obat Selesai'
      );
      await loadFarmasiData(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengonfirmasi penyerahan obat.');
    } finally {
      actionLock = false;
      processingId = null;
    }
  }

  async function handleTambahStok(obat, jumlahInput) {
    if (restockLock || restockingId !== null) return;
    const tambahan = Math.floor(Number(jumlahInput));
    if (!Number.isFinite(tambahan) || tambahan <= 0) {
      toast.warning('Masukkan jumlah penambahan stok minimal 1 unit.', 'Jumlah Tidak Valid');
      return;
    }

    restockLock = true;
    restockingId = obat.id_obat;
    const stokBaru = Number(obat.stok_tersedia) + tambahan;
    try {
      await api.patch(`/farmasi/obat/${obat.id_obat}`, {
        stok_tersedia: stokBaru,
        stok_minimum: Number(obat.stok_minimum || 10),
      });
      const { [obat.id_obat]: _cleared, ...restMap } = customStokMap;
      customStokMap = restMap;
      toast.success(
        `Stok ${obat.nama_obat} bertambah +${tambahan} ${obat.satuan} (Total kini: ${stokBaru} ${obat.satuan}).`,
        'Stok Obat Ditambahkan'
      );
      await loadFarmasiData(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui stok obat.');
    } finally {
      restockLock = false;
      restockingId = null;
    }
  }

  async function handleSaveEditObat(e) {
    e.preventDefault();
    if (!editingObat || updatingObat || editObatLock) return;

    const stokTersedia = Number(editingObat.stok_tersedia);
    const stokMinimum = Number(editingObat.stok_minimum);
    if (!Number.isFinite(stokTersedia) || stokTersedia < 0 || !Number.isFinite(stokMinimum) || stokMinimum < 1) {
      toast.warning('Stok tersedia minimal 0 dan batas minimum minimal 1 unit.', 'Nilai Stok Tidak Valid');
      return;
    }

    editObatLock = true;
    updatingObat = true;
    try {
      const res = await api.patch(`/farmasi/obat/${editingObat.id_obat}`, {
        stok_tersedia: stokTersedia,
        stok_minimum: stokMinimum,
      });
      const namaObat = editingObat.nama_obat;
      closeEditObatModal(true);
      toast.success(
        res.data?.message || `Stok dan batas minimum "${namaObat}" berhasil diperbarui.`,
        'Inventaris Diperbarui'
      );
      await loadFarmasiData(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan perubahan stok obat.');
    } finally {
      editObatLock = false;
      updatingObat = false;
    }
  }

  async function handleCreateObat(e) {
    e.preventDefault();
    if (!newObat.nama_obat.trim() || savingObat || saveObatLock) return;

    const stokTersedia = Number(newObat.stok_tersedia);
    const stokMinimum = Number(newObat.stok_minimum);
    if (!Number.isFinite(stokTersedia) || stokTersedia < 0 || !Number.isFinite(stokMinimum) || stokMinimum < 1) {
      toast.warning('Stok awal minimal 0 dan batas minimum minimal 1 unit.', 'Nilai Stok Tidak Valid');
      return;
    }

    saveObatLock = true;
    savingObat = true;
    try {
      const res = await api.post('/farmasi/obat', {
        ...newObat,
        nama_obat: newObat.nama_obat.trim(),
        poli: newObat.poli || 'Poli Umum',
        stok_tersedia: stokTersedia,
        stok_minimum: stokMinimum,
      });
      const namaBaru = newObat.nama_obat.trim();
      closeAddObatModal(true);
      newObat = { ...EMPTY_OBAT };
      toast.success(
        res.data?.message || `Item obat "${namaBaru}" berhasil ditambahkan ke inventaris.`,
        'Obat Baru Tersimpan'
      );
      await loadFarmasiData(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menambahkan item obat baru.');
    } finally {
      saveObatLock = false;
      savingObat = false;
    }
  }

  const safeResepList = $derived(Array.isArray(resepList) ? resepList : []);
  const safeObatList = $derived(Array.isArray(obatList) ? obatList : []);

  const stats = $derived.by(() => {
    let perluDisiapkan = 0;
    let siapDiambil = 0;
    let selesai = 0;

    for (let i = 0; i < safeResepList.length; i++) {
      const st = safeResepList[i].status_penyiapan;
      if (st === 'Diterima' || st === 'Sedang Disiapkan') {
        perluDisiapkan++;
      } else if (st === 'Siap Diambil') {
        siapDiambil++;
      } else if (st === 'Diserahkan') {
        selesai++;
      }
    }

    const menipis = [];
    const menipisParts = [];
    for (let i = 0; i < safeObatList.length; i++) {
      const o = safeObatList[i];
      if (isLowStok(o)) {
        menipis.push(o);
        menipisParts.push(`${o.nama_obat} (sisa ${o.stok_tersedia} ${o.satuan})`);
      }
    }

    return {
      perluDisiapkan,
      siapDiambil,
      selesai,
      menipis,
      menipisSummary: menipisParts.join(', '),
    };
  });

  const pctResep = (n) => (safeResepList.length > 0 ? Math.round((n / safeResepList.length) * 100) : 0);

  // Pencarian resep cerdas: saat kata kunci diketik, otomatis mencari di semua status resep
  const hasResepSearch = $derived(resepSearch.trim().length > 0);

  const filteredResepList = $derived.by(() => {
    const q = resepSearch.trim().toLowerCase();

    return safeResepList.filter((r) => {
      if (!q) {
        if (resepFilter === 'aktif' && r.status_penyiapan === 'Diserahkan') return false;
        if (resepFilter === 'siap' && r.status_penyiapan !== 'Siap Diambil') return false;
        if (resepFilter === 'selesai' && r.status_penyiapan !== 'Diserahkan') return false;
        return true;
      }

      const items = Array.isArray(r.items) ? r.items : [];
      const matchItemObat = items.some((it) => String(it.nama_obat || '').toLowerCase().includes(q));

      return (
        String(r.nama_pasien || '').toLowerCase().includes(q) ||
        String(r.no_antrean || '').toLowerCase().includes(q) ||
        String(r.nama_dokter || '').toLowerCase().includes(q) ||
        String(r.poli_tujuan || '').toLowerCase().includes(q) ||
        String(r.diagnosis || '').toLowerCase().includes(q) ||
        matchItemObat
      );
    });
  });

  const visibleResepList = $derived(filteredResepList.slice(0, visibleResepLimit));
  const hasMoreResep = $derived(filteredResepList.length > visibleResepLimit);

  const filteredObatList = $derived.by(() => {
    const q = obatSearch.trim().toLowerCase();
    return safeObatList.filter((o) => {
      if (obatStockFilter === 'menipis' && !isLowStok(o)) return false;

      if (!q) return true;
      return (
        String(o.nama_obat || '').toLowerCase().includes(q) ||
        String(o.jenis_obat || '').toLowerCase().includes(q) ||
        String(o.satuan || '').toLowerCase().includes(q) ||
        String(o.poli || 'poli umum').toLowerCase().includes(q)
      );
    });
  });

  const visibleObatList = $derived(filteredObatList.slice(0, visibleObatLimit));
  const hasMoreObat = $derived(filteredObatList.length > visibleObatLimit);

  const resepFilterTabs = $derived([
    {
      id: 'aktif',
      label: 'Antrean Aktif',
      count: stats.perluDisiapkan + stats.siapDiambil,
      icon: Clock,
      activeClass: 'bg-amber-600 text-white border-amber-600 shadow-xs',
      idleIcon: 'text-amber-600',
    },
    {
      id: 'siap',
      label: 'Siap Diambil',
      count: stats.siapDiambil,
      icon: PackageCheck,
      activeClass: 'bg-[#0284C7] text-white border-[#0284C7] shadow-xs',
      idleIcon: 'text-[#0284C7]',
    },
    {
      id: 'selesai',
      label: 'Sudah Diserahkan',
      count: stats.selesai,
      icon: CheckCircle2,
      activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
      idleIcon: 'text-emerald-600',
    },
    {
      id: 'semua',
      label: 'Semua Resep',
      count: safeResepList.length,
      icon: Layers,
      activeClass: 'bg-[#072448] text-white border-[#072448] shadow-xs',
      idleIcon: 'text-slate-500',
    },
  ]);

  function resepItemsOf(resep) {
    return Array.isArray(resep.items) ? resep.items : [];
  }

  function isSemuaLuar(resep) {
    const items = resepItemsOf(resep);
    return items.length > 0 && items.every((item) => toBool(item.is_resep_luar));
  }

  function stepBarColor(idx) {
    return idx === 2 ? 'bg-emerald-600' : idx === 1 ? 'bg-[#0284C7]' : 'bg-amber-500';
  }
</script>

<div class="bg-clinical-grid flex flex-col">
  <main
    id="konten-utama"
    tabindex="-1"
    class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4 lg:pb-8 space-y-5 sm:space-y-6"
  >
    <!-- Header Workspace Apoteker (Deep Azure Medical) -->
    <div class="page-head flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
      <div class="space-y-1 min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0D4A8C]">
            Unit Farmasi & Apotek • Puskesmas Jatirangga
          </span>
          <span
            class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200/80 text-[11px] font-semibold text-[#0D4A8C]"
          >
            <span class="live-dot shrink-0"></span>
            <span>Real Time</span>
          </span>
        </div>
        <h1 class="font-heading text-xl sm:text-2xl font-bold text-[#072448]">
          Pelayanan Resep Digital & Inventaris Obat
        </h1>
        <p class="text-xs sm:text-sm text-muted">
          Kelola penyiapan resep masuk poliklinik dan pantau ketersediaan stok obat farmasi
        </p>
      </div>

      <button
        type="button"
        onclick={() => loadFarmasiData(false, true)}
        disabled={refreshing || loading}
        aria-busy={refreshing || loading}
        class="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.98] disabled:opacity-70 shadow-2xs shrink-0 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] {justRefreshed && !refreshing
          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
          : 'border-sky-200/90 bg-sky-50/80 text-[#0D4A8C] hover:bg-sky-100/90 hover:border-sky-300'}"
      >
        {#if justRefreshed && !refreshing}
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>Real Time</span>
        {:else}
          <RefreshCw
            aria-hidden="true"
            class="w-4 h-4 text-[#0D4A8C] shrink-0 {refreshing || loading
              ? 'animate-spin motion-reduce:animate-none'
              : ''}"
          />
          <span>{refreshing ? 'Menyegarkan...' : 'Segarkan Data'}</span>
        {/if}
      </button>
    </div>

    <!-- 4 Kartu KPI Farmasi -->
    <div class="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
      <StatCard
        label="Sedang Disiapkan"
        value={stats.perluDisiapkan}
        unit="resep"
        sub="Antrean racik & kemas"
        badge={stats.perluDisiapkan > 0 ? 'Perlu diproses' : 'Kosong'}
        icon={Clock}
        tone="amber"
        ratio={pctResep(stats.perluDisiapkan)}
        loading={loading && safeResepList.length === 0}
      />
      <StatCard
        label="Siap Diambil Pasien"
        value={stats.siapDiambil}
        unit="resep"
        sub="Menunggu penyerahan loket"
        badge={stats.siapDiambil > 0 ? 'Siap' : 'Kosong'}
        icon={PackageCheck}
        tone="aqua"
        ratio={pctResep(stats.siapDiambil)}
        loading={loading && safeResepList.length === 0}
      />
      <StatCard
        label="Telah Diserahkan"
        value={stats.selesai}
        unit="resep"
        sub="Resep tuntas hari ini"
        badge={stats.selesai > 0 ? 'Tuntas' : 'Belum ada'}
        icon={ClipboardCheck}
        tone="emerald"
        ratio={pctResep(stats.selesai)}
        loading={loading && safeResepList.length === 0}
      />
      <StatCard
        label="Stok Obat Menipis"
        value={stats.menipis.length}
        unit="obat"
        sub={stats.menipis.length > 0 ? 'Di bawah batas minimum' : 'Semua stok aman'}
        badge={stats.menipis.length > 0 ? 'Perhatian' : 'Aman'}
        icon={AlertTriangle}
        tone="rose"
        ratio={safeObatList.length > 0 ? Math.round((stats.menipis.length / safeObatList.length) * 100) : 0}
        loading={loading && safeObatList.length === 0}
      />
    </div>

    <!-- Banner Peringatan Stok Minimum -->
    {#if stats.menipis.length > 0}
      <div
        role="status"
        class="p-4 sm:px-5 rounded-2xl bg-rose-50/95 border border-rose-200/90 text-rose-950 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs"
      >
        <div class="flex items-start sm:items-center gap-3 min-w-0">
          <div
            class="w-9 h-9 rounded-xl bg-rose-100 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0"
          >
            <AlertTriangle class="w-4 h-4" aria-hidden="true" />
          </div>
          <div class="min-w-0">
            <p class="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              Peringatan Stok Minimum ({stats.menipis.length} Item)
            </p>
            <p class="leading-relaxed mt-0.5 text-rose-900">
              {stats.menipisSummary}
            </p>
          </div>
        </div>
        <button
          type="button"
          onclick={() => {
            obatStockFilter = 'menipis';
            visibleObatLimit = OBAT_STEP;
            switchMainTab('stok', true);
          }}
          class="min-h-[38px] w-full sm:w-auto inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white font-bold whitespace-nowrap shrink-0 shadow-2xs transition-all"
        >
          Kelola Stok Obat →
        </button>
      </div>
    {/if}

    <!-- Tab Utama Apoteker -->
    <div
      bind:this={workspaceContentEl}
      class="scroll-mt-20 sticky top-[calc(var(--topbar-h)+0.5rem)] z-20 bg-white/95 border border-slate-200/95 rounded-2xl p-2 shadow-sm"
    >
      <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <button
          type="button"
          onclick={() => switchMainTab('resep')}
          class="min-h-[42px] inline-flex items-center justify-center sm:justify-start gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeTab ===
          'resep'
            ? 'bg-[#072448] text-white border-[#072448] shadow-xs'
            : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:bg-sky-50/60 hover:border-sky-300 hover:text-[#0D4A8C]'}"
        >
          <Pill class="w-4 h-4 shrink-0 {activeTab === 'resep' ? 'text-sky-300' : 'text-[#0D4A8C]'}" aria-hidden="true" />
          <span class="truncate">Resep Masuk</span>
          <span
            class="px-1.5 sm:px-2 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 {activeTab ===
            'resep'
              ? 'bg-white/20 text-white'
              : 'bg-slate-200/80 text-slate-700'}"
          >
            {safeResepList.length}
          </span>
        </button>

        <button
          type="button"
          onclick={() => switchMainTab('stok')}
          class="min-h-[42px] inline-flex items-center justify-center sm:justify-start gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {activeTab ===
          'stok'
            ? 'bg-[#0D4A8C] text-white border-[#0D4A8C] shadow-xs'
            : 'bg-slate-50/80 border-slate-200 text-slate-700 hover:bg-sky-50/60 hover:border-sky-300 hover:text-[#0D4A8C]'}"
        >
          <Package class="w-4 h-4 shrink-0 {activeTab === 'stok' ? 'text-sky-200' : 'text-[#0284C7]'}" aria-hidden="true" />
          <span class="truncate">Stok Obat</span>
          <span
            class="px-1.5 sm:px-2 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 {activeTab ===
            'stok'
              ? 'bg-white/20 text-white'
              : 'bg-slate-200/80 text-slate-700'}"
          >
            {safeObatList.length}
          </span>
        </button>
      </div>
    </div>

    <!-- Konten Utama -->
    <div
      class="transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] {tabSwitching
        ? 'opacity-75 translate-y-0.5'
        : 'opacity-100 translate-y-0'}"
    >
      {#if activeTab === 'resep'}
        <!-- KONTEN TAB 1: RESEP DIGITAL MASUK -->
        <div class="space-y-4">
          <!-- Bar Filter Status & Pencarian Resep -->
          <div class="bg-white border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 shadow-card space-y-3">
            <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
              <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                {#each resepFilterTabs as tab (tab.id)}
                  {@const Icon = tab.icon}
                  {@const active = !hasResepSearch && resepFilter === tab.id}
                  <button
                    type="button"
                    onclick={() => {
                      resepSearch = '';
                      resepFilter = tab.id;
                      visibleResepLimit = RESEP_STEP;
                    }}
                    class="min-h-[40px] inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {active
                      ? tab.activeClass
                      : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'}"
                  >
                    <Icon class="w-3.5 h-3.5 shrink-0 {active ? 'text-white' : tab.idleIcon}" aria-hidden="true" />
                    <span class="truncate">{tab.label}</span>
                    <span
                      class="px-1.5 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 {active
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600'}"
                    >
                      {tab.count}
                    </span>
                  </button>
                {/each}
              </div>

              <div class="relative w-full xl:w-80">
                <Search
                  aria-hidden="true"
                  class="w-4 h-4 text-[#0D4A8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  name="search_resep_farmasi"
                  autocomplete="off"
                  aria-label="Cari resep"
                  bind:value={resepSearch}
                  oninput={() => {
                    visibleResepLimit = RESEP_STEP;
                  }}
                  placeholder="Cari pasien, no. antrean, dokter, obat..."
                  class="w-full min-h-[42px] pl-10 pr-8 py-2 rounded-xl border border-slate-200/95 bg-white text-base sm:text-sm text-[#072448] placeholder:text-slate-400 shadow-2xs transition-all duration-150 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
                />
                {#if hasResepSearch}
                  <button
                    type="button"
                    onclick={() => {
                      resepSearch = '';
                      visibleResepLimit = RESEP_STEP;
                    }}
                    aria-label="Hapus pencarian resep"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <X class="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                {/if}
              </div>
            </div>

            {#if hasResepSearch}
              <div
                class="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-sky-50/90 border border-sky-200/80 text-xs text-[#072448]"
              >
                <span>
                  Menampilkan
                  <strong class="font-mono">{filteredResepList.length}</strong>
                  hasil pencarian untuk
                  <strong>&ldquo;{resepSearch.trim()}&rdquo;</strong> di seluruh status resep.
                </span>
                <button
                  type="button"
                  onclick={() => {
                    resepSearch = '';
                    visibleResepLimit = RESEP_STEP;
                  }}
                  class="inline-flex items-center gap-1 font-bold text-[#0D4A8C] hover:underline"
                >
                  <RotateCcw class="w-3 h-3" aria-hidden="true" />
                  <span>Reset Pencarian</span>
                </button>
              </div>
            {/if}
          </div>

          {#if loading && safeResepList.length === 0}
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
              {#each [1, 2] as n (n)}
                <div
                  class="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-card space-y-4 animate-pulse motion-reduce:animate-none"
                >
                  <div class="h-14 bg-slate-200 rounded-2xl"></div>
                  <div class="h-24 bg-slate-100 rounded-2xl"></div>
                  <div class="h-11 bg-slate-200 rounded-xl"></div>
                </div>
              {/each}
            </div>
          {:else if visibleResepList.length === 0}
            <div class="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-card text-center space-y-3">
              <EmptyState
                title={hasResepSearch ? 'Resep tidak ditemukan' : 'Belum ada resep'}
                desc={hasResepSearch
                  ? `Tidak ditemukan resep digital dengan kata kunci "${resepSearch.trim()}".`
                  : 'Tidak ada resep digital pada kategori filter ini. Resep dari dokter akan masuk otomatis.'}
              />
              {#if hasResepSearch}
                <button
                  type="button"
                  onclick={() => {
                    resepSearch = '';
                    visibleResepLimit = RESEP_STEP;
                  }}
                  class="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                >
                  <RotateCcw class="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Tampilkan Semua Resep</span>
                </button>
              {/if}
            </div>
          {:else}
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 items-stretch">
              {#each visibleResepList as resep (resep.id_resep)}
                {@const displayStatus =
                  resep.status_penyiapan === 'Diterima' ? 'Sedang Disiapkan' : resep.status_penyiapan}
                {@const stepIdx = getResepStepIndex(displayStatus)}
                {@const isBusy = processingId === resep.id_resep}
                {@const items = resepItemsOf(resep)}
                {@const semuaLuar = isSemuaLuar(resep)}
                <article
                  class="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-6 shadow-card flex flex-col justify-between gap-4 transition-all duration-200 hover:border-sky-300 hover:shadow-md"
                >
                  <div class="space-y-4 min-w-0">
                    <!-- Header Kartu Resep -->
                    <div class="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                      <div class="min-w-0 flex-1 space-y-1.5">
                        <div class="flex flex-wrap items-center gap-2">
                          <span
                            class="px-2.5 py-0.5 rounded-lg border font-mono font-bold text-xs shrink-0 {getPoliBadgeStyle(
                              resep.poli_tujuan
                            )}"
                          >
                            {resep.no_antrean}
                          </span>
                          <span class="text-xs font-semibold text-slate-600 truncate">
                            {resep.poli_tujuan}
                          </span>
                        </div>

                        <h3
                          class="font-heading font-bold text-base sm:text-lg text-[#072448] break-words leading-snug"
                        >
                          {resep.nama_pasien}
                        </h3>

                        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted pt-0.5">
                          <span class="inline-flex items-center gap-1 min-w-0">
                            <Stethoscope class="w-3.5 h-3.5 text-[#0D4A8C] shrink-0" aria-hidden="true" />
                            <strong class="text-slate-700 font-semibold truncate">{resep.nama_dokter}</strong>
                          </span>
                          <span
                            class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-50/90 border border-sky-200/70 text-[#0D4A8C] font-semibold"
                          >
                            Diagnosis: {resep.diagnosis || '-'}
                          </span>
                        </div>
                      </div>

                      <div class="shrink-0">
                        {#if semuaLuar && resep.status_penyiapan !== 'Diserahkan'}
                          <span
                            class="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold whitespace-nowrap"
                          >
                            Salinan Resep Luar
                          </span>
                        {:else}
                          <StatusBadge status={displayStatus} />
                        {/if}
                      </div>
                    </div>

                    <!-- Stepper Progres Penyiapan Obat -->
                    {#if semuaLuar}
                      <div
                        class="p-3 rounded-xl bg-amber-50/85 border border-amber-200 text-xs text-amber-900 leading-relaxed"
                      >
                        Seluruh item pada resep ini bertanda
                        <strong>Resep Luar</strong> (tidak memerlukan penyiapan fisik obat di farmasi puskesmas).
                      </div>
                    {:else}
                      <div class="grid grid-cols-3 gap-2">
                        {#each RESEP_STEPS as label, idx (label)}
                          {@const active = idx <= stepIdx}
                          <div class="space-y-1 min-w-0">
                            <div
                              class="h-1.5 rounded-full transition-colors {active
                                ? stepBarColor(idx)
                                : 'bg-slate-200'}"
                            ></div>
                            <p
                              class="text-[11px] font-semibold truncate {idx === stepIdx
                                ? 'text-[#072448] font-bold'
                                : active
                                  ? 'text-slate-700'
                                  : 'text-muted'}"
                            >
                              {label}
                            </p>
                          </div>
                        {/each}
                      </div>
                    {/if}

                    <!-- Rincian Obat Resep -->
                    <div class="space-y-2">
                      <p class="text-[11px] font-bold uppercase tracking-wider text-muted">
                        Rincian Obat Resep ({items.length} Item)
                      </p>
                      <div
                        class="divide-y divide-slate-200/70 bg-slate-50/90 border border-slate-200/80 rounded-xl px-3.5 py-1"
                      >
                        {#each items as item (item.id_detail)}
                          {@const isLuar = toBool(item.is_resep_luar)}
                          {@const stokKurang =
                            !isLuar &&
                            resep.status_penyiapan !== 'Diserahkan' &&
                            Number(item.stok_tersedia) < Number(item.jumlah)}
                          <div class="py-2.5 flex items-start justify-between gap-3 text-xs">
                            <div class="min-w-0 flex-1">
                              <div class="flex flex-wrap items-center gap-1.5">
                                <span class="font-bold text-ink break-words">{item.nama_obat}</span>
                                {#if isLuar}
                                  <span
                                    class="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold whitespace-nowrap"
                                  >
                                    Resep Luar
                                  </span>
                                {/if}
                                {#if stokKurang}
                                  <span
                                    class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold whitespace-nowrap"
                                  >
                                    Stok Kurang
                                  </span>
                                {/if}
                              </div>
                              <p class="text-muted mt-0.5 break-words">Aturan: {item.aturan_pakai}</p>
                            </div>

                            <div class="text-right font-mono tabular-nums shrink-0 whitespace-nowrap">
                              <p class="font-bold text-[#0D4A8C]">
                                {item.jumlah} {item.satuan}
                              </p>
                              <p
                                class="text-[10px] mt-0.5 {stokKurang
                                  ? 'text-rose-600 font-bold'
                                  : 'text-muted'}"
                              >
                                {isLuar ? 'Tebus di apotek luar' : `Stok: ${item.stok_tersedia}`}
                              </p>
                            </div>
                          </div>
                        {/each}
                      </div>
                    </div>

                    {#if resep.catatan_resep_luar}
                      <p
                        class="text-xs bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 break-words"
                      >
                        <strong>Catatan Dokter:</strong>
                        {resep.catatan_resep_luar}
                      </p>
                    {/if}
                  </div>

                  <!-- Aksi Apoteker -->
                  {#if resep.status_penyiapan !== 'Diserahkan'}
                    <div class="pt-3 border-t border-slate-100">
                      {#if semuaLuar}
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-busy={isBusy}
                          onclick={() => handleSerahkanObat(resep)}
                          class="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-2xs transition-all disabled:opacity-60"
                        >
                          {#if isBusy}
                            <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                            <span>Memproses...</span>
                          {:else}
                            <FileCheck2 class="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Serahkan Salinan Resep & Selesaikan</span>
                          {/if}
                        </button>
                      {:else if ['Diterima', 'Sedang Disiapkan'].includes(resep.status_penyiapan)}
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-busy={isBusy}
                          onclick={() => handleUpdateStatusResep(resep, 'Siap Diambil')}
                          class="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0D4A8C] hover:bg-[#072448] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-2xs transition-all disabled:opacity-60"
                        >
                          {#if isBusy}
                            <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                            <span>Memperbarui Status...</span>
                          {:else}
                            <PackageCheck class="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Tandai Siap Diambil</span>
                          {/if}
                        </button>
                      {:else}
                        <button
                          type="button"
                          disabled={isBusy}
                          aria-busy={isBusy}
                          onclick={() => handleSerahkanObat(resep)}
                          class="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs sm:text-sm font-bold shadow-sm transition-all disabled:opacity-60"
                        >
                          {#if isBusy}
                            <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" aria-hidden="true" />
                            <span>Memproses Penyerahan...</span>
                          {:else}
                            <CheckCircle2 class="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Serahkan Obat ke Pasien</span>
                          {/if}
                        </button>
                      {/if}
                    </div>
                  {:else}
                    <div
                      class="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs font-bold text-emerald-700"
                    >
                      <CheckCircle2 class="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {semuaLuar
                          ? 'Salinan resep luar telah diserahkan ke pasien (tanpa potong stok puskesmas)'
                          : 'Obat sudah diserahkan ke pasien & stok terpotong otomatis'}
                      </span>
                    </div>
                  {/if}
                </article>
              {/each}
            </div>

            <!-- Bilah Footer Daftar Resep -->
            <div
              class="bg-white border border-slate-200/90 rounded-2xl px-4 sm:px-5 py-3 text-xs text-muted flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <span>
                Menampilkan
                <strong class="text-ink font-semibold">{visibleResepList.length}</strong>
                dari
                <strong class="text-ink font-semibold">{filteredResepList.length}</strong>
                resep digital
              </span>

              {#if hasMoreResep}
                <button
                  type="button"
                  onclick={() => {
                    visibleResepLimit += RESEP_STEP;
                  }}
                  class="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200 bg-white hover:bg-sky-50 font-semibold text-[#0D4A8C] transition-colors"
                >
                  <span>Muat Lebih Banyak ({filteredResepList.length - visibleResepList.length} lagi)</span>
                  <ChevronDown class="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {:else}
        <!-- KONTEN TAB 2: KELOLA STOK OBAT -->
        <div class="bg-white border border-slate-200/90 rounded-2xl shadow-card overflow-hidden">
          <div
            class="px-4 sm:px-6 py-4 border-b border-slate-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
          >
            <div>
              <h2 class="font-heading font-bold text-base text-[#072448]">
                Inventaris Stok Obat Apotek
              </h2>
              <p class="text-xs text-muted">
                Tambah stok cepat per item atau sesuaikan batas stok minimum apotek
              </p>
            </div>

            <div class="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
              <div
                class="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80"
              >
                <button
                  type="button"
                  onclick={() => {
                    obatStockFilter = 'semua';
                    visibleObatLimit = OBAT_STEP;
                  }}
                  class="min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all {obatStockFilter ===
                  'semua'
                    ? 'bg-white text-[#072448] shadow-2xs'
                    : 'text-slate-600 hover:text-ink'}"
                >
                  Semua ({safeObatList.length})
                </button>
                <button
                  type="button"
                  onclick={() => {
                    obatStockFilter = 'menipis';
                    visibleObatLimit = OBAT_STEP;
                  }}
                  class="min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-all {obatStockFilter ===
                  'menipis'
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-rose-700 hover:bg-rose-50'}"
                >
                  Menipis ({stats.menipis.length})
                </button>
              </div>

              <div class="relative w-full sm:w-64">
                <Search
                  aria-hidden="true"
                  class="w-4 h-4 text-[#0D4A8C] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  name="search_obat_farmasi"
                  autocomplete="off"
                  aria-label="Cari obat"
                  bind:value={obatSearch}
                  oninput={() => {
                    visibleObatLimit = OBAT_STEP;
                  }}
                  placeholder="Cari nama, jenis, poli, satuan..."
                  class="w-full min-h-[42px] pl-9 pr-8 py-2 rounded-xl border border-slate-200/95 bg-white text-base sm:text-sm text-[#072448] placeholder:text-slate-400 shadow-2xs transition-all duration-150 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
                />
                {#if obatSearch.trim().length > 0}
                  <button
                    type="button"
                    onclick={() => {
                      obatSearch = '';
                      visibleObatLimit = OBAT_STEP;
                    }}
                    aria-label="Hapus pencarian obat"
                    class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                  >
                    <X class="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                {/if}
              </div>

              <button
                type="button"
                onclick={openAddObatModal}
                class="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                <PlusCircle class="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tambah Obat Baru</span>
              </button>
            </div>
          </div>

          {#if !isDesktop}
            <!-- TAMPILAN KARTU MOBILE (< md) -->
            <div class="divide-y divide-slate-200/80">
              {#if loading && safeObatList.length === 0}
                {#each [1, 2, 3] as n (n)}
                  <div class="p-4 space-y-3 animate-pulse motion-reduce:animate-none">
                    <div class="flex items-center justify-between gap-2">
                      <div class="h-4 w-40 bg-slate-200 rounded"></div>
                      <div class="h-6 w-20 bg-slate-100 rounded-lg"></div>
                    </div>
                    <div class="h-10 bg-slate-100 rounded-xl"></div>
                    <div class="h-9 bg-slate-100 rounded-xl"></div>
                  </div>
                {/each}
              {:else if visibleObatList.length === 0}
                <div class="p-5">
                  <EmptyState
                    title="Obat tidak ditemukan"
                    desc="Tidak ada data obat yang sesuai pencarian. Periksa ejaan atau tambahkan obat baru ke inventaris."
                  />
                </div>
              {:else}
                {#each visibleObatList as obat (obat.id_obat)}
                  {@const isLow = isLowStok(obat)}
                  {@const customVal = customStokMap[obat.id_obat] ?? ''}
                  {@const isRestocking = restockingId === obat.id_obat}
                  {@const poliLabel = obat.poli || 'Poli Umum'}
                  <div class="p-4 space-y-3 hover:bg-sky-50/35 transition-colors">
                    <!-- Baris 1: Nama Obat & Alokasi Poli -->
                    <div class="flex items-start justify-between gap-2.5">
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5">
                          <p class="font-heading font-bold text-sm text-[#072448] leading-snug break-words">
                            {obat.nama_obat}
                          </p>
                          {#if isLow}
                            <span
                              class="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                              title="Stok menipis di bawah batas minimum"
                            ></span>
                          {/if}
                        </div>
                        <p class="text-xs text-muted mt-0.5">{obat.jenis_obat}</p>
                      </div>

                      <span
                        class="px-2 py-0.5 rounded-lg border text-[11px] font-semibold shrink-0 {getPoliBadgeStyle(
                          poliLabel
                        )}"
                      >
                        {poliLabel}
                      </span>
                    </div>

                    <!-- Baris 2: Stok Tersedia, Batas Min. & Tombol Atur Manual -->
                    <div
                      class="rounded-xl bg-slate-50/90 border border-slate-200/80 p-3 flex items-center justify-between gap-2"
                    >
                      <div class="space-y-1">
                        <span
                          class="inline-block px-2.5 py-0.5 rounded-lg font-mono tabular-nums font-bold text-xs {isLow
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}"
                        >
                          Stok: {obat.stok_tersedia} {obat.satuan}
                        </span>
                        <p class="text-[11px] font-mono tabular-nums text-muted">
                          Batas Min: {obat.stok_minimum} {obat.satuan}
                        </p>
                      </div>

                      <button
                        type="button"
                        onclick={() => openEditObatModal(obat)}
                        class="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-200 bg-amber-50/90 hover:bg-amber-600 hover:border-amber-600 hover:text-white text-xs font-semibold text-amber-800 whitespace-nowrap active:scale-95 transition-all shrink-0"
                      >
                        <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Atur Stok</span>
                      </button>
                    </div>

                    <!-- Baris 3: Tambah Stok Cepat -->
                    <div class="flex flex-wrap items-center gap-1.5">
                      <input
                        type="number"
                        inputmode="numeric"
                        min="1"
                        aria-label="Jumlah tambah stok {obat.nama_obat}"
                        value={customVal}
                        disabled={isRestocking}
                        oninput={(e) =>
                          (customStokMap = { ...customStokMap, [obat.id_obat]: e.target.value })}
                        onkeydown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleTambahStok(obat, customVal);
                          }
                        }}
                        placeholder="Jml..."
                        class="flex-1 min-w-[74px] min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-300 font-mono tabular-nums text-base sm:text-xs text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all"
                      />
                      <button
                        type="button"
                        disabled={isRestocking}
                        aria-busy={isRestocking}
                        onclick={() => handleTambahStok(obat, customVal)}
                        class="min-h-[38px] inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-xl bg-[#0D4A8C] hover:bg-[#072448] text-white text-xs font-semibold whitespace-nowrap active:scale-95 transition-all disabled:opacity-60"
                      >
                        <Plus class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Tambah</span>
                      </button>
                      {#each [10, 50] as qty (qty)}
                        <button
                          type="button"
                          disabled={isRestocking}
                          aria-busy={isRestocking}
                          onclick={() => handleTambahStok(obat, qty)}
                          class="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-sky-200/90 bg-sky-50/80 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white text-xs font-mono tabular-nums font-bold text-[#0D4A8C] active:scale-95 transition-all disabled:opacity-60"
                        >
                          +{qty}
                        </button>
                      {/each}
                    </div>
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
                    <th class="px-5 py-3.5">Nama Obat</th>
                    <th class="px-4 py-3.5">Jenis / Sediaan</th>
                    <th class="px-4 py-3.5">Untuk Poli</th>
                    <th class="px-4 py-3.5">Stok Tersedia</th>
                    <th class="px-4 py-3.5">Batas Min.</th>
                    <th class="px-4 py-3.5">Tambah Stok</th>
                    <th class="px-5 py-3.5 text-right">Atur Manual</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-200/80">
                  {#if loading && safeObatList.length === 0}
                    {#each [1, 2, 3, 4] as n (n)}
                      <tr class="animate-pulse motion-reduce:animate-none">
                        <td class="px-5 py-4"><div class="h-4 w-40 bg-slate-200 rounded"></div></td>
                        <td class="px-4 py-4"><div class="h-4 w-20 bg-slate-100 rounded"></div></td>
                        <td class="px-4 py-4"><div class="h-6 w-24 bg-slate-100 rounded-lg"></div></td>
                        <td class="px-4 py-4"><div class="h-6 w-24 bg-slate-200 rounded-lg"></div></td>
                        <td class="px-4 py-4"><div class="h-4 w-16 bg-slate-100 rounded"></div></td>
                        <td class="px-4 py-4"><div class="h-8 w-44 bg-slate-100 rounded-lg"></div></td>
                        <td class="px-5 py-4">
                          <div class="h-8 w-24 bg-slate-100 rounded-lg ml-auto"></div>
                        </td>
                      </tr>
                    {/each}
                  {:else if visibleObatList.length === 0}
                    <tr>
                      <td colspan="7" class="px-5 py-8">
                        <EmptyState
                          title="Obat tidak ditemukan"
                          desc="Tidak ada data obat yang sesuai pencarian. Periksa ejaan atau tambahkan obat baru ke inventaris."
                        />
                      </td>
                    </tr>
                  {:else}
                    {#each visibleObatList as obat (obat.id_obat)}
                      {@const isLow = isLowStok(obat)}
                      {@const customVal = customStokMap[obat.id_obat] ?? ''}
                      {@const isRestocking = restockingId === obat.id_obat}
                      {@const poliLabel = obat.poli || 'Poli Umum'}
                      <tr class="hover:bg-sky-50/35 transition-colors duration-150">
                        <td class="px-5 py-3.5 font-semibold text-ink">
                          <div class="flex items-center gap-2">
                            <span>{obat.nama_obat}</span>
                            {#if isLow}
                              <span
                                class="w-2 h-2 rounded-full bg-rose-500 shrink-0"
                                title="Stok menipis di bawah batas minimum"
                              ></span>
                            {/if}
                          </div>
                        </td>
                        <td class="px-4 py-3.5 text-slate-600 whitespace-nowrap">{obat.jenis_obat}</td>
                        <td class="px-4 py-3.5 whitespace-nowrap">
                          <span
                            class="px-2.5 py-1 rounded-lg border text-xs font-semibold {getPoliBadgeStyle(
                              poliLabel
                            )}"
                          >
                            {poliLabel}
                          </span>
                        </td>
                        <td class="px-4 py-3.5 whitespace-nowrap">
                          <span
                            class="px-2.5 py-1 rounded-lg font-mono tabular-nums font-bold text-xs {isLow
                              ? 'bg-rose-50 text-rose-700 border border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'}"
                          >
                            {obat.stok_tersedia}
                            {obat.satuan}
                          </span>
                        </td>
                        <td class="px-4 py-3.5 font-mono tabular-nums text-xs text-muted whitespace-nowrap">
                          {obat.stok_minimum}
                          {obat.satuan}
                        </td>
                        <td class="px-4 py-3.5 whitespace-nowrap">
                          <div class="inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              inputmode="numeric"
                              min="1"
                              aria-label="Jumlah tambah stok {obat.nama_obat}"
                              value={customVal}
                              disabled={isRestocking}
                              oninput={(e) =>
                                (customStokMap = { ...customStokMap, [obat.id_obat]: e.target.value })}
                              onkeydown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleTambahStok(obat, customVal);
                                }
                              }}
                              placeholder="Jml..."
                              class="w-20 min-h-[34px] px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono tabular-nums text-xs text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all"
                            />
                            <button
                              type="button"
                              disabled={isRestocking}
                              aria-busy={isRestocking}
                              onclick={() => handleTambahStok(obat, customVal)}
                              class="min-h-[34px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0D4A8C] hover:bg-[#072448] text-white text-xs font-semibold whitespace-nowrap active:scale-95 transition-all disabled:opacity-60"
                            >
                              <Plus class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Tambah</span>
                            </button>
                            <span class="text-slate-300 mx-0.5">|</span>
                            {#each [10, 50] as qty (qty)}
                              <button
                                type="button"
                                disabled={isRestocking}
                                aria-busy={isRestocking}
                                onclick={() => handleTambahStok(obat, qty)}
                                class="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-sky-200/90 bg-sky-50/80 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white text-[11px] font-mono tabular-nums font-bold text-[#0D4A8C] active:scale-95 transition-all disabled:opacity-60"
                              >
                                +{qty}
                              </button>
                            {/each}
                          </div>
                        </td>
                        <td class="px-5 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onclick={() => openEditObatModal(obat)}
                            class="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50/80 hover:bg-amber-600 hover:border-amber-600 hover:text-white text-xs font-semibold text-amber-800 whitespace-nowrap active:scale-95 transition-all"
                          >
                            <SlidersHorizontal class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>Atur Stok</span>
                          </button>
                        </td>
                      </tr>
                    {/each}
                  {/if}
                </tbody>
              </table>
            </div>
          {/if}

          <!-- Footer Tabel Inventaris -->
          {#if filteredObatList.length > 0}
            <div
              class="px-4 sm:px-6 py-3 bg-slate-50/85 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted"
            >
              <span>
                Menampilkan
                <strong class="text-ink font-semibold">{visibleObatList.length}</strong>
                dari
                <strong class="text-ink font-semibold">{filteredObatList.length}</strong>
                item obat terdaftar
              </span>

              {#if hasMoreObat}
                <button
                  type="button"
                  onclick={() => {
                    visibleObatLimit += OBAT_STEP;
                  }}
                  class="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200 bg-white hover:bg-sky-50 font-semibold text-[#0D4A8C] transition-colors"
                >
                  <span>Muat Lebih Banyak ({filteredObatList.length - visibleObatList.length} lagi)</span>
                  <ChevronDown class="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              {/if}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </main>

  <!-- MODAL: Tambah Item Obat Baru (Deep Azure Medical + Portal + Scroll Lock + Anti-Autofill) -->
  {#if showAddObat}
    {@const addStokAman = Number(newObat.stok_tersedia) > Number(newObat.stok_minimum)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      use:portal
      onclick={(e) => {
        if (e.target === e.currentTarget) closeAddObatModal();
      }}
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overscroll-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] {addModalVisible
        ? 'bg-slate-900/50 opacity-100'
        : 'bg-slate-900/0 opacity-0 pointer-events-none'}"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-tambah-obat-title"
        class="bg-white border border-slate-200/95 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] {addModalVisible
          ? 'opacity-100 scale-100 translate-y-0'
          : 'opacity-0 sm:scale-95 translate-y-6 sm:translate-y-4'}"
      >
        <div
          class="shrink-0 px-5 py-4 sm:px-6 bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white flex items-start justify-between gap-3.5"
        >
          <div class="flex items-start gap-3 sm:gap-3.5 min-w-0">
            <div
              class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/15 border border-white/25 text-white shadow-xs flex items-center justify-center shrink-0"
            >
              <PlusCircle class="w-5 h-5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <span class="text-[11px] font-bold uppercase tracking-wider text-sky-200 block">
                Inventaris Farmasi Puskesmas
              </span>
              <h2
                id="modal-tambah-obat-title"
                class="font-heading font-bold text-base sm:text-lg text-white leading-tight mt-0.5"
              >
                Tambah Item Obat Baru
              </h2>
              <p class="text-xs text-sky-100/90 mt-0.5">
                Obat baru langsung tersedia untuk peresepan dokter poliklinik tujuan
              </p>
            </div>
          </div>

          <button
            type="button"
            onclick={() => closeAddObatModal()}
            aria-label="Tutup dialog"
            class="p-2 rounded-xl border border-white/15 bg-white/10 text-sky-100 hover:text-white hover:bg-white/20 active:scale-95 transition-all duration-150 shrink-0"
          >
            <X class="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form
          id="form-add-obat"
          onsubmit={handleCreateObat}
          autocomplete="off"
          class="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div class="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
            <div class="space-y-1.5">
              <label for="obat-nama" class="block text-xs font-bold text-[#072448]">
                Nama Obat & Dosis <span class="text-rose-600">*</span>
              </label>
              <input
                id="obat-nama"
                name="medipath_new_med_name"
                type="text"
                autocomplete="off"
                readonly
                onfocus={unlockAutofillGuard}
                onclick={unlockAutofillGuard}
                required
                disabled={savingObat}
                bind:value={newObat.nama_obat}
                placeholder="Contoh: Amoxicillin 500 mg"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              />
            </div>

            <div class="space-y-1.5">
              <label for="obat-poli" class="block text-xs font-bold text-[#072448]">
                Alokasi Poliklinik <span class="text-rose-600">*</span>
              </label>
              <select
                id="obat-poli"
                required
                disabled={savingObat}
                bind:value={newObat.poli}
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              >
                <option value="Poli Umum">Poli Umum</option>
                <option value="Poli Gigi">Poli Gigi</option>
                <option value="Poli KIA">Poli KIA</option>
              </select>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label for="obat-jenis" class="block text-xs font-bold text-[#072448]">
                  Jenis / Sediaan
                </label>
                <input
                  id="obat-jenis"
                  name="medipath_new_med_type"
                  type="text"
                  autocomplete="off"
                  readonly
                  onfocus={unlockAutofillGuard}
                  onclick={unlockAutofillGuard}
                  disabled={savingObat}
                  bind:value={newObat.jenis_obat}
                  placeholder="Tablet, Kapsul, Sirup..."
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
              <div class="space-y-1.5">
                <label for="obat-satuan" class="block text-xs font-bold text-[#072448]">
                  Satuan Hitung
                </label>
                <input
                  id="obat-satuan"
                  name="medipath_new_med_unit"
                  type="text"
                  autocomplete="off"
                  readonly
                  onfocus={unlockAutofillGuard}
                  onclick={unlockAutofillGuard}
                  disabled={savingObat}
                  bind:value={newObat.satuan}
                  placeholder="Tablet, Botol, Tube..."
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label for="obat-stok" class="block text-xs font-bold text-[#072448]">
                  Stok Awal <span class="text-rose-600">*</span>
                </label>
                <input
                  id="obat-stok"
                  type="number"
                  inputmode="numeric"
                  min="0"
                  required
                  disabled={savingObat}
                  bind:value={newObat.stok_tersedia}
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 font-mono tabular-nums text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
              <div class="space-y-1.5">
                <label for="obat-min" class="block text-xs font-bold text-[#072448]">
                  Batas Stok Minimum <span class="text-rose-600">*</span>
                </label>
                <input
                  id="obat-min"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  required
                  disabled={savingObat}
                  bind:value={newObat.stok_minimum}
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 font-mono tabular-nums text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
            </div>

            <!-- Pratinjau Status Stok Awal -->
            <div
              class="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs {addStokAman
                ? 'bg-sky-50/85 border-sky-200 text-[#0D4A8C]'
                : 'bg-rose-50/85 border-rose-200 text-rose-800'}"
            >
              <span class="font-semibold truncate">
                {newObat.nama_obat.trim() || 'Item obat baru'} ({newObat.poli || 'Poli Umum'})
              </span>
              <span class="inline-flex items-center gap-1 font-mono font-bold text-[11px] shrink-0">
                {#if addStokAman}
                  <Sparkles class="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stok Awal Aman</span>
                {:else}
                  <ShieldAlert class="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Langsung Status Menipis</span>
                {/if}
              </span>
            </div>
          </div>

          <div
            class="shrink-0 px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-50/90 border-t border-slate-200/80 grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2.5"
          >
            <button
              type="button"
              onclick={() => closeAddObatModal()}
              disabled={savingObat}
              class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100/80 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingObat}
              aria-busy={savingObat}
              class="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 disabled:opacity-60"
            >
              {#if savingObat}
                <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>Menyimpan...</span>
              {:else}
                <Save class="w-4 h-4" aria-hidden="true" />
                <span>Simpan Item Obat</span>
              {/if}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  <!-- MODAL: Atur Stok & Batas Minimum Manual (Deep Azure Medical + Portal + Scroll Lock) -->
  {#if editingObat}
    {@const editStokAman = Number(editingObat.stok_tersedia) > Number(editingObat.stok_minimum)}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      use:portal
      onclick={(e) => {
        if (e.target === e.currentTarget) closeEditObatModal();
      }}
      class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overscroll-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] {editModalVisible
        ? 'bg-slate-900/50 opacity-100'
        : 'bg-slate-900/0 opacity-0 pointer-events-none'}"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-edit-obat-title"
        class="bg-white border border-slate-200/95 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[92dvh] sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] {editModalVisible
          ? 'opacity-100 scale-100 translate-y-0'
          : 'opacity-0 sm:scale-95 translate-y-6 sm:translate-y-4'}"
      >
        <div
          class="shrink-0 px-5 py-4 sm:px-6 bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white flex items-start justify-between gap-3"
        >
          <div class="flex items-start gap-3 min-w-0">
            <div
              class="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0"
            >
              <SlidersHorizontal class="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <span class="text-[11px] font-bold uppercase tracking-wider text-sky-200 block">
                Penyesuaian Inventaris
              </span>
              <h2 id="modal-edit-obat-title" class="font-heading font-bold text-base sm:text-lg text-white">
                Atur Stok & Batas Minimum
              </h2>
              <p class="text-xs text-sky-100/90 truncate">
                {editingObat.nama_obat} ({editingObat.satuan})
              </p>
            </div>
          </div>

          <button
            type="button"
            onclick={() => closeEditObatModal()}
            aria-label="Tutup dialog"
            class="p-2 rounded-xl border border-white/15 bg-white/10 text-sky-100 hover:text-white hover:bg-white/20 transition-colors shrink-0"
          >
            <X class="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form
          id="form-edit-obat"
          onsubmit={handleSaveEditObat}
          class="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div class="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6 space-y-4">
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label for="edit-stok" class="block text-xs font-bold text-[#072448]">
                  Stok Tersedia ({editingObat.satuan})
                </label>
                <input
                  id="edit-stok"
                  type="number"
                  inputmode="numeric"
                  min="0"
                  required
                  disabled={updatingObat}
                  bind:value={editingObat.stok_tersedia}
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 font-mono tabular-nums text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
              <div class="space-y-1.5">
                <label for="edit-min" class="block text-xs font-bold text-[#072448]">
                  Batas Stok Minimum
                </label>
                <input
                  id="edit-min"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  required
                  disabled={updatingObat}
                  bind:value={editingObat.stok_minimum}
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 font-mono tabular-nums text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
            </div>

            <div
              class="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs {editStokAman
                ? 'bg-emerald-50/85 border-emerald-200 text-emerald-800'
                : 'bg-rose-50/85 border-rose-200 text-rose-800'}"
            >
              <span class="font-semibold">Status Indikator Stok:</span>
              <span class="font-mono font-bold text-[11px]">
                {editStokAman ? 'Stok Aman' : 'Peringatan Stok Menipis'}
              </span>
            </div>
          </div>

          <div
            class="shrink-0 px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-50/90 border-t border-slate-200/80 grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2.5"
          >
            <button
              type="button"
              onclick={() => closeEditObatModal()}
              disabled={updatingObat}
              class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100/80 text-xs sm:text-sm font-semibold text-slate-700 transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={updatingObat}
              aria-busy={updatingObat}
              class="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all duration-200"
            >
              {#if updatingObat}
                <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                <span>Menyimpan...</span>
              {:else}
                <Save class="w-4 h-4" aria-hidden="true" />
                <span>Simpan Perubahan</span>
              {/if}
            </button>
          </div>
        </form>
      </div>
    </div>
  {/if}
</div>