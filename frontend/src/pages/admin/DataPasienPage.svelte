<!-- frontend/src/pages/admin/DataPasienPage.svelte -->
<script>
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import {
    Search,
    Edit3,
    Check,
    CheckCircle2,
    X,
    RefreshCw,
    RotateCcw,
    AlertCircle,
    Stethoscope,
    Smile,
    Heart,
    Layers,
    Loader2,
    ChevronDown,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { mulaiPolling } from '../../lib/polling.js';
  import StatusBadge from '../../components/StatusBadge.svelte';
  import { toast } from '../../lib/toast.svelte.js';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const PAGE_STEP = 15;

  const POLI_STYLES = {
    'Poli Umum': {
      icon: Stethoscope,
      ticket: 'bg-sky-50 border-sky-200/90 text-[#0D4A8C]',
      pill: 'bg-sky-50/90 text-[#0D4A8C] border-sky-200/90',
      tabActive: 'bg-[#0D4A8C] text-white shadow-2xs',
      iconIdle: 'text-[#0D4A8C]',
    },
    'Poli Gigi': {
      icon: Smile,
      ticket: 'bg-indigo-50 border-indigo-200/90 text-indigo-700',
      pill: 'bg-indigo-50/90 text-indigo-700 border-indigo-200/90',
      tabActive: 'bg-indigo-600 text-white shadow-2xs',
      iconIdle: 'text-indigo-600',
    },
    'Poli KIA': {
      icon: Heart,
      ticket: 'bg-rose-50 border-rose-200/90 text-rose-700',
      pill: 'bg-rose-50/90 text-rose-700 border-rose-200/90',
      tabActive: 'bg-rose-600 text-white shadow-2xs',
      iconIdle: 'text-rose-600',
    },
  };

  const tanggalFormatter = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const dateLabelCache = new Map();

  function formatTanggalKunjungan(rawTanggal) {
    if (!rawTanggal) return '-';
    const key = String(rawTanggal);
    const cached = dateLabelCache.get(key);
    if (cached !== undefined) return cached;

    const dt = new Date(rawTanggal);
    const formatted = Number.isNaN(dt.getTime()) ? key : tanggalFormatter.format(dt);
    if (dateLabelCache.size > 400) dateLabelCache.clear();
    dateLabelCache.set(key, formatted);
    return formatted;
  }

  function getPoliStyle(poliNama) {
    return POLI_STYLES[poliNama] || POLI_STYLES['Poli Umum'];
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

  let kunjunganList = $state([]);
  let searchTerm = $state('');
  let poliFilter = $state('Semua');
  let visibleLimit = $state(PAGE_STEP);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);
  let tablePulse = $state(false);
  let apiError = $state('');
  let isDesktop = $state(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  let editingId = $state(null);
  let keluhanDraft = $state('');
  let savingKeluhan = $state(false);
  let saveKeluhanLock = false;

  let activeController = null;
  let activeIsSilent = false;
  let syncedBadgeTimer = null;
  let tablePulseTimer = null;
  let hasInitialFetch = false;
  let isDestroyed = false;

  async function loadDataKunjungan(silent = false, isManualRefresh = false, externalSignal = null) {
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
      const res = await api.get('/antrean/loket', { signal: controller.signal });
      if (isDestroyed || controller.signal.aborted) return;

      if (isManualRefresh) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 340) {
          await new Promise((resolve) => setTimeout(resolve, 340 - elapsed));
        }
        if (isDestroyed || controller.signal.aborted) return;
      }

      const nextData = Array.isArray(res.data) ? res.data : [];
      if (!hasInitialFetch || !hasSamePayload(kunjunganList, nextData)) {
        hasInitialFetch = true;
        kunjunganList = nextData;
      }

      if (apiError) apiError = '';

      if (isManualRefresh) {
        justRefreshed = true;
        tablePulse = true;
        toast.success('Data kunjungan & keluhan pasien berhasil diperbarui.');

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
      const msg = err.response?.data?.message || 'Gagal memuat data kunjungan pasien.';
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
    untrack(() => loadDataKunjungan(false, false));

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 768px)')
        : null;
    if (mq) isDesktop = mq.matches;
    const onMqChange = (e) => {
      isDesktop = e.matches;
    };
    mq?.addEventListener('change', onMqChange);

    let hentikanPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        hentikanPolling = mulaiPolling(async (signal) => {
          if (editingId || savingKeluhan) return;
          await loadDataKunjungan(true, false, signal);
        }, POLL_INTERVAL_MS);
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (hentikanPolling) hentikanPolling();
      mq?.removeEventListener('change', onMqChange);
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (tablePulseTimer) clearTimeout(tablePulseTimer);
      if (activeController) activeController.abort();
    };
  });

  function handleSelectPoli(key) {
    if (poliFilter === key) return;
    poliFilter = key;
    visibleLimit = PAGE_STEP;
  }

  function handleResetFilters() {
    searchTerm = '';
    poliFilter = 'Semua';
    visibleLimit = PAGE_STEP;
  }

  function handleStartEdit(row) {
    if (savingKeluhan || saveKeluhanLock) return;
    editingId = row.id_pendaftaran;
    keluhanDraft = row.keluhan_awal || '';
  }

  function handleCancelEdit() {
    if (savingKeluhan || saveKeluhanLock) return;
    editingId = null;
    keluhanDraft = '';
  }

  async function handleSaveKeluhan(idPendaftaran) {
    if (saveKeluhanLock || savingKeluhan) return;

    const trimmedKeluhan = keluhanDraft.trim();
    if (!trimmedKeluhan) {
      toast.warning('Catatan keluhan awal tidak boleh kosong.', 'Keluhan Kosong');
      return;
    }

    saveKeluhanLock = true;
    savingKeluhan = true;
    try {
      const res = await api.patch(`/antrean/${idPendaftaran}/keluhan`, {
        keluhan_awal: trimmedKeluhan,
      });

      kunjunganList = kunjunganList.map((item) =>
        item.id_pendaftaran === idPendaftaran
          ? { ...item, keluhan_awal: trimmedKeluhan }
          : item
      );
      editingId = null;
      keluhanDraft = '';

      toast.success(
        res.data?.message || 'Catatan keluhan awal pasien berhasil diperbarui.',
        'Keluhan Diperbarui'
      );
      await loadDataKunjungan(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan pembaruan keluhan awal.');
    } finally {
      saveKeluhanLock = false;
      savingKeluhan = false;
    }
  }

  const safeList = $derived(Array.isArray(kunjunganList) ? kunjunganList : []);

  const indexedData = $derived.by(() => {
    let umumCount = 0;
    let gigiCount = 0;
    let kiaCount = 0;

    const items = safeList.map((row) => {
      if (row.poli_tujuan === 'Poli Umum') umumCount++;
      else if (row.poli_tujuan === 'Poli Gigi') gigiCount++;
      else if (row.poli_tujuan === 'Poli KIA') kiaCount++;

      const searchHaystack = [
        row.nama_lengkap,
        row.nik,
        row.no_antrean,
        row.poli_tujuan,
        row.keluhan_awal,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return {
        raw: row,
        tanggalLabel: formatTanggalKunjungan(row.tanggal_kunjungan),
        searchHaystack,
      };
    });

    return {
      items,
      counts: {
        Semua: items.length,
        'Poli Umum': umumCount,
        'Poli Gigi': gigiCount,
        'Poli KIA': kiaCount,
      },
    };
  });

  const poliTabs = $derived([
    {
      key: 'Semua',
      label: 'Semua Poli',
      count: indexedData.counts.Semua,
      icon: Layers,
      activeClass: 'bg-[#072448] text-white shadow-2xs',
      idleClass: 'text-slate-500',
    },
    {
      key: 'Poli Umum',
      label: 'Poli Umum',
      count: indexedData.counts['Poli Umum'],
      icon: Stethoscope,
      activeClass: POLI_STYLES['Poli Umum'].tabActive,
      idleClass: POLI_STYLES['Poli Umum'].iconIdle,
    },
    {
      key: 'Poli Gigi',
      label: 'Poli Gigi',
      count: indexedData.counts['Poli Gigi'],
      icon: Smile,
      activeClass: POLI_STYLES['Poli Gigi'].tabActive,
      idleClass: POLI_STYLES['Poli Gigi'].iconIdle,
    },
    {
      key: 'Poli KIA',
      label: 'Poli KIA',
      count: indexedData.counts['Poli KIA'],
      icon: Heart,
      activeClass: POLI_STYLES['Poli KIA'].tabActive,
      idleClass: POLI_STYLES['Poli KIA'].iconIdle,
    },
  ]);

  const filteredList = $derived.by(() => {
    const q = searchTerm.trim().toLowerCase();
    if (poliFilter === 'Semua' && !q) {
      return indexedData.items;
    }

    const result = [];
    for (let i = 0; i < indexedData.items.length; i++) {
      const entry = indexedData.items[i];
      if (poliFilter !== 'Semua' && entry.raw.poli_tujuan !== poliFilter) continue;
      if (q && !entry.searchHaystack.includes(q)) continue;
      result.push(entry);
    }

    return result;
  });

  const visibleList = $derived(filteredList.slice(0, visibleLimit));
  const hasMore = $derived(filteredList.length > visibleLimit);

  function autofocus(node) {
    requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      const len = node.value.length;
      try {
        node.setSelectionRange(len, len);
      } catch {
        // Abaikan jika browser tidak mendukung setSelectionRange
      }
    });
  }
</script>

<div class="bg-clinical-grid flex flex-col">
  <div
    class="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4 lg:pb-8 gap-6"
  >
    <main id="konten-utama" tabindex="-1" class="flex-1 min-w-0 space-y-5 sm:space-y-6">
      <!-- Header Halaman -->
      <div class="page-head flex flex-col sm:flex-row sm:items-end justify-between gap-3.5 sm:gap-4">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0D4A8C]">
              Rekam Kunjungan Harian Loket
            </span>
            <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <span class="live-dot shrink-0"></span>
              <span>Real Time</span>
            </span>
          </div>
          <h1 class="font-heading text-xl sm:text-2xl font-bold text-[#072448]">
            Data Kunjungan & Keluhan Pasien
          </h1>
          <p class="text-xs sm:text-sm text-muted">
            Cari identitas pasien terdaftar dan perbarui catatan keluhan awal sebelum diperiksa dokter
          </p>
        </div>

        <button
          type="button"
          onclick={() => loadDataKunjungan(false, true)}
          disabled={refreshing}
          aria-busy={refreshing}
          class="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.97] shadow-2xs shrink-0 transition-[transform,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] focus-visible:ring-offset-2 {justRefreshed
            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
            : 'border-sky-200/90 bg-sky-50/75 hover:bg-sky-100/80 hover:border-sky-300 hover:-translate-y-0.5 text-[#0D4A8C]'}"
        >
          {#if justRefreshed && !refreshing}
            <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
            <span>Real Time</span>
          {:else}
            <RefreshCw
              aria-hidden="true"
              class="w-4 h-4 text-[#0D4A8C] shrink-0 {refreshing
                ? 'animate-spin motion-reduce:animate-none'
                : ''}"
            />
            <span>{refreshing ? 'Menyegarkan...' : 'Segarkan Data'}</span>
          {/if}
        </button>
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

      <!-- Bilah Filter Poliklinik & Pencarian -->
      <div
        class="bg-white border border-sky-200/80 rounded-2xl p-3.5 sm:p-4 shadow-card flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3"
      >
        <div
          role="group"
          aria-label="Filter poliklinik kunjungan"
          class="grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-sky-50/85 border border-sky-200/80 w-full lg:w-auto"
        >
          {#each poliTabs as tab (tab.key)}
            {@const Icon = tab.icon}
            {@const active = poliFilter === tab.key}
            <button
              type="button"
              aria-pressed={active}
              onclick={() => handleSelectPoli(tab.key)}
              class="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] {active
                ? tab.activeClass
                : 'text-slate-600 hover:text-[#072448]'}"
            >
              <Icon
                aria-hidden="true"
                class="w-3.5 h-3.5 shrink-0 {active ? 'text-white' : tab.idleClass}"
              />
              <span class="truncate">{tab.label}</span>
              <span
                class="font-mono text-[11px] tabular-nums shrink-0 {active ? 'text-white/85' : 'opacity-75'}"
              >
                ({tab.count})
              </span>
            </button>
          {/each}
        </div>

        <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-1 lg:max-w-md">
          <div class="relative flex-1 min-w-0">
            <Search
              aria-hidden="true"
              class="w-4 h-4 text-[#0D4A8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="text"
              aria-label="Cari data kunjungan"
              bind:value={searchTerm}
              oninput={() => {
                visibleLimit = PAGE_STEP;
              }}
              placeholder="Cari nama, NIK, no. antrean, keluhan..."
              class="w-full min-h-[42px] pl-10 pr-8 py-2 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-base sm:text-sm text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 focus:border-[#0D4A8C] transition-colors"
            />
            {#if searchTerm}
              <button
                type="button"
                onclick={() => {
                  searchTerm = '';
                  visibleLimit = PAGE_STEP;
                }}
                aria-label="Hapus pencarian"
                class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
              >
                <X class="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            {/if}
          </div>

          {#if searchTerm || poliFilter !== 'Semua'}
            <button
              type="button"
              onclick={handleResetFilters}
              class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50/85 text-xs font-semibold text-amber-800 hover:bg-amber-100 active:scale-[0.98] transition-[transform,background-color] shrink-0"
            >
              <RotateCcw class="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
              <span>Reset Filter</span>
            </button>
          {/if}
        </div>
      </div>

      <!-- Kontainer Data Kunjungan & Keluhan -->
      <div
        class="bg-white border border-sky-200/80 rounded-3xl shadow-card overflow-hidden transition-shadow duration-200 {tablePulse
          ? 'ring-2 ring-emerald-300/70'
          : ''}"
      >
        {#if !isDesktop}
          <!-- TAMPILAN KARTU MOBILE (< md) -->
          <div class="divide-y divide-slate-200/80">
            {#if loading && safeList.length === 0}
              {#each [1, 2, 3] as n (n)}
                <div class="p-4 space-y-3 animate-pulse motion-reduce:animate-none">
                  <div class="flex items-center justify-between">
                    <div class="h-6 w-24 bg-slate-200 rounded-lg"></div>
                    <div class="h-6 w-20 bg-slate-200 rounded-full"></div>
                  </div>
                  <div class="space-y-1.5">
                    <div class="h-4 w-44 bg-slate-200 rounded"></div>
                    <div class="h-3 w-36 bg-slate-100 rounded"></div>
                  </div>
                  <div class="h-16 bg-slate-100 rounded-2xl"></div>
                </div>
              {/each}
            {:else if visibleList.length === 0}
              <div class="p-5">
                <EmptyState
                  title="Data pasien tidak ditemukan"
                  desc="Data kunjungan pasien tidak ditemukan. Coba kata kunci lain atau hapus filter pencarian."
                />
              </div>
            {:else}
              {#each visibleList as entry (entry.raw.id_pendaftaran)}
                {@const row = entry.raw}
                {@const isEditing = editingId === row.id_pendaftaran}
                {@const pStyle = getPoliStyle(row.poli_tujuan)}
                {@const PoliIcon = pStyle.icon}
                <div class="p-4 space-y-3 hover:bg-sky-50/40 transition-colors">
                  <!-- Baris 1: Nomor Antrean + Tanggal & Status -->
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2 min-w-0">
                      <span
                        class="px-2.5 py-1 rounded-lg border font-mono font-bold text-xs shrink-0 {pStyle.ticket}"
                      >
                        {row.no_antrean}
                      </span>
                      <span class="text-xs font-mono text-muted truncate">
                        {entry.tanggalLabel}
                      </span>
                    </div>
                    <div class="shrink-0">
                      <StatusBadge status={row.status_antrean} />
                    </div>
                  </div>

                  <!-- Baris 2: Identitas Pasien -->
                  <div class="space-y-1 min-w-0">
                    <p class="font-heading font-bold text-sm text-[#072448] leading-snug break-words">
                      {row.nama_lengkap || '—'}
                    </p>
                    <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                      <span class="font-mono">NIK: {row.nik || '—'}</span>
                      {#if row.no_hp}
                        <span class="font-mono">HP: {row.no_hp}</span>
                      {/if}
                    </div>
                  </div>

                  <!-- Baris 3: Poliklinik & Keluhan Awal -->
                  <div class="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3 space-y-2">
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Keluhan Awal
                      </span>
                      <span
                        class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md border shrink-0 {pStyle.pill}"
                      >
                        <PoliIcon class="w-3 h-3" aria-hidden="true" />
                        <span>{row.poli_tujuan}</span>
                      </span>
                    </div>

                    {#if isEditing}
                      <textarea
                        rows="3"
                        use:autofocus
                        disabled={savingKeluhan}
                        aria-label="Ubah keluhan awal {row.nama_lengkap || ''}"
                        bind:value={keluhanDraft}
                        onkeydown={(e) => {
                          if (e.key === 'Escape') handleCancelEdit();
                          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                            handleSaveKeluhan(row.id_pendaftaran);
                          }
                        }}
                        class="w-full px-3 py-2 rounded-xl border border-[#0D4A8C] bg-white text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 disabled:opacity-60"
                      ></textarea>
                    {:else}
                      <p class="text-xs text-slate-700 leading-relaxed break-words">
                        {row.keluhan_awal || '—'}
                      </p>
                    {/if}
                  </div>

                  <!-- Baris 4: Aksi Ubah / Simpan Keluhan -->
                  {#if isEditing}
                    <div class="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={savingKeluhan}
                        onclick={handleCancelEdit}
                        aria-label="Batal ubah keluhan"
                        class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50/75 text-rose-600 hover:bg-rose-100 active:scale-[0.97] text-xs font-semibold transition-[transform,background-color] disabled:opacity-50"
                      >
                        <X class="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Batal</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingKeluhan}
                        onclick={() => handleSaveKeluhan(row.id_pendaftaran)}
                        class="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C] active:scale-[0.97] text-white text-xs font-semibold shadow-2xs transition-[transform,opacity] disabled:opacity-60"
                      >
                        {#if savingKeluhan}
                          <Loader2 class="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                          <span>Menyimpan...</span>
                        {:else}
                          <Check class="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Simpan</span>
                        {/if}
                      </button>
                    </div>
                  {:else}
                    <button
                      type="button"
                      disabled={savingKeluhan}
                      onclick={() => handleStartEdit(row)}
                      aria-label="Ubah keluhan {row.nama_lengkap || 'pasien'}"
                      class="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200/90 bg-sky-50/70 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] text-[#0D4A8C] hover:text-white active:scale-[0.98] text-xs font-semibold transition-colors disabled:opacity-50"
                    >
                      <Edit3 class="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Ubah Keluhan</span>
                    </button>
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
                class="bg-gradient-to-r from-sky-50/90 via-slate-50/90 to-sky-50/75 text-[11px] font-bold uppercase tracking-wider text-[#072448]/80 border-b border-sky-200/80"
              >
                <tr>
                  <th class="px-5 py-3.5">Antrean & Tgl</th>
                  <th class="px-5 py-3.5">Identitas Pasien</th>
                  <th class="px-5 py-3.5">Poliklinik</th>
                  <th class="px-5 py-3.5">Keluhan Awal Kunjungan</th>
                  <th class="px-5 py-3.5">Status</th>
                  <th class="px-5 py-3.5 text-right">Ubah Keluhan</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/80">
                {#if loading && safeList.length === 0}
                  {#each [1, 2, 3] as n (n)}
                    <tr class="animate-pulse motion-reduce:animate-none">
                      <td class="px-5 py-4"><div class="h-6 w-16 bg-slate-200 rounded-lg"></div></td>
                      <td class="px-5 py-4 space-y-1.5">
                        <div class="h-4 w-36 bg-slate-200 rounded"></div>
                        <div class="h-3 w-28 bg-slate-100 rounded"></div>
                      </td>
                      <td class="px-5 py-4"><div class="h-6 w-24 bg-slate-100 rounded-md"></div></td>
                      <td class="px-5 py-4"><div class="h-4 w-48 bg-slate-100 rounded"></div></td>
                      <td class="px-5 py-4"><div class="h-6 w-20 bg-slate-200 rounded-full"></div></td>
                      <td class="px-5 py-4"><div class="h-8 w-28 bg-slate-100 rounded-lg ml-auto"></div></td>
                    </tr>
                  {/each}
                {:else if visibleList.length === 0}
                  <tr>
                    <td colspan="6" class="px-5 py-8">
                      <EmptyState
                        title="Data pasien tidak ditemukan"
                        desc="Data kunjungan pasien tidak ditemukan. Coba kata kunci lain atau hapus filter pencarian."
                      />
                    </td>
                  </tr>
                {:else}
                  {#each visibleList as entry (entry.raw.id_pendaftaran)}
                    {@const row = entry.raw}
                    {@const isEditing = editingId === row.id_pendaftaran}
                    {@const pStyle = getPoliStyle(row.poli_tujuan)}
                    {@const PoliIcon = pStyle.icon}
                    <tr class="hover:bg-sky-50/45 transition-colors">
                      <td class="px-5 py-3.5 whitespace-nowrap">
                        <span
                          class="px-2.5 py-1 rounded-lg border font-mono font-bold text-xs {pStyle.ticket}"
                        >
                          {row.no_antrean}
                        </span>
                        <p class="text-[11px] font-mono text-muted mt-1">
                          {entry.tanggalLabel}
                        </p>
                      </td>

                      <td class="px-5 py-3.5">
                        <p class="font-semibold text-[#072448]">{row.nama_lengkap || '—'}</p>
                        <p class="text-xs font-mono text-muted">NIK: {row.nik || '—'}</p>
                        {#if row.no_hp}
                          <p class="text-[11px] text-muted">HP: {row.no_hp}</p>
                        {/if}
                      </td>

                      <td class="px-5 py-3.5 whitespace-nowrap">
                        <span
                          class="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-lg border {pStyle.pill}"
                        >
                          <PoliIcon class="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{row.poli_tujuan}</span>
                        </span>
                      </td>

                      <td class="px-5 py-3.5 sm:max-w-sm">
                        {#if isEditing}
                          <textarea
                            rows="2"
                            use:autofocus
                            disabled={savingKeluhan}
                            aria-label="Ubah keluhan awal {row.nama_lengkap || ''}"
                            bind:value={keluhanDraft}
                            onkeydown={(e) => {
                              if (e.key === 'Escape') handleCancelEdit();
                              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                                handleSaveKeluhan(row.id_pendaftaran);
                              }
                            }}
                            class="w-full px-3 py-2 rounded-xl border border-[#0D4A8C] text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/20 disabled:opacity-60"
                          ></textarea>
                        {:else}
                          <p class="text-slate-700">{row.keluhan_awal || '—'}</p>
                        {/if}
                      </td>

                      <td class="px-5 py-3.5">
                        <StatusBadge status={row.status_antrean} />
                      </td>

                      <td class="px-5 py-3.5 text-right whitespace-nowrap">
                        {#if isEditing}
                          <div class="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={savingKeluhan}
                              onclick={() => handleSaveKeluhan(row.id_pendaftaran)}
                              class="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0D4A8C] active:scale-[0.97] text-white text-xs font-semibold shadow-2xs transition-[transform,opacity] disabled:opacity-60"
                            >
                              {#if savingKeluhan}
                                <Loader2 class="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                <span>Menyimpan...</span>
                              {:else}
                                <Check class="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Simpan</span>
                              {/if}
                            </button>
                            <button
                              type="button"
                              disabled={savingKeluhan}
                              onclick={handleCancelEdit}
                              aria-label="Batal ubah keluhan"
                              class="min-h-[36px] px-2.5 py-1.5 rounded-xl border border-rose-200 bg-rose-50/75 text-rose-600 hover:bg-rose-100 active:scale-[0.97] transition-[transform,background-color] disabled:opacity-50"
                            >
                              <X class="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        {:else}
                          <button
                            type="button"
                            disabled={savingKeluhan}
                            onclick={() => handleStartEdit(row)}
                            aria-label="Ubah keluhan {row.nama_lengkap || 'pasien'}"
                            class="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-sky-200/90 bg-sky-50/70 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] text-[#0D4A8C] hover:text-white active:scale-[0.97] text-xs font-semibold transition-colors disabled:opacity-50"
                          >
                            <Edit3 class="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Ubah Keluhan</span>
                          </button>
                        {/if}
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
              <strong class="font-mono text-[#072448]">{filteredList.length}</strong> data kunjungan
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
</div>