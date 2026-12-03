<!-- frontend/src/pages/admin/DashboardAdmin.svelte -->
<script>
  import StatCard from '../../components/StatCard.svelte';
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import {
    Users,
    Clock,
    Activity,
    CheckCircle2,
    RefreshCw,
    ArrowRight,
    Stethoscope,
    Smile,
    Heart,
    AlertCircle,
    ClipboardList,
    UserPlus,
    Building2,
    ShieldCheck,
    FileSearch,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { mulaiPolling } from '../../lib/polling.js';
  import StatusBadge from '../../components/StatusBadge.svelte';
  import { toast } from '../../lib/toast.svelte.js';
  import { link } from '../../lib/router.svelte.js';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;

  const poliConfig = [
    {
      nama: 'Poli Umum',
      kode: 'Poli A',
      deskripsi: 'Pemeriksaan umum & keluhan demam',
      icon: Stethoscope,
      cardSurface:
        'bg-gradient-to-br from-sky-50/85 via-white to-blue-50/45 border-sky-200/90 hover:border-[#0277BD]/70',
      iconWrap: 'bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs',
      badgeClass: 'bg-white/90 text-[#0D4A8C] border-sky-200',
      countText: 'text-[#0D4A8C]',
      barFill: 'bg-[#0D4A8C]',
      barTrack: 'bg-sky-100/90',
      ticketClass: 'bg-sky-50 border-sky-200 text-[#0D4A8C]',
      pillClass: 'bg-sky-50/90 text-[#0D4A8C] border-sky-200/90',
    },
    {
      nama: 'Poli Gigi',
      kode: 'Poli B',
      deskripsi: 'Perawatan kesehatan gigi & mulut',
      icon: Smile,
      cardSurface:
        'bg-gradient-to-br from-indigo-50/85 via-white to-violet-50/45 border-indigo-200/90 hover:border-indigo-400',
      iconWrap: 'bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-xs',
      badgeClass: 'bg-white/90 text-indigo-700 border-indigo-200',
      countText: 'text-indigo-700',
      barFill: 'bg-indigo-600',
      barTrack: 'bg-indigo-100/90',
      ticketClass: 'bg-indigo-50 border-indigo-200 text-indigo-700',
      pillClass: 'bg-indigo-50/90 text-indigo-700 border-indigo-200/90',
    },
    {
      nama: 'Poli KIA',
      kode: 'Poli C',
      deskripsi: 'Kesehatan ibu, anak & imunisasi',
      icon: Heart,
      cardSurface:
        'bg-gradient-to-br from-rose-50/85 via-white to-pink-50/45 border-rose-200/90 hover:border-rose-400',
      iconWrap: 'bg-gradient-to-br from-rose-600 to-rose-700 text-white shadow-xs',
      badgeClass: 'bg-white/90 text-rose-700 border-rose-200',
      countText: 'text-rose-700',
      barFill: 'bg-rose-600',
      barTrack: 'bg-rose-100/90',
      ticketClass: 'bg-rose-50 border-rose-200 text-rose-700',
      pillClass: 'bg-rose-50/90 text-rose-700 border-rose-200/90',
    },
  ];

  const poliStyleMap = new Map(poliConfig.map((item) => [item.nama, item]));
  function getPoliStyle(poliNama) {
    return poliStyleMap.get(poliNama) || poliConfig[0];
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

  let antreanList = $state([]);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);
  let apiError = $state('');
  let statusFilter = $state('Semua');
  let isDesktop = $state(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  let activeController = null;
  let activeIsSilent = false;
  let syncedBadgeTimer = null;
  let hasInitialFetch = false;
  let isDestroyed = false;

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  async function loadRingkasan(silent = false, isManualRefresh = false, externalSignal = null) {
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
        syncedBadgeTimer = setTimeout(() => {
          justRefreshed = false;
          syncedBadgeTimer = null;
        }, 1400);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;

      const msg =
        err.response?.data?.message || 'Gagal memuat ringkasan operasional loket.';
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
    untrack(() => loadRingkasan(false, false));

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
        hentikanPolling = mulaiPolling(
          (signal) => loadRingkasan(true, false, signal),
          POLL_INTERVAL_MS
        );
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (hentikanPolling) hentikanPolling();
      mq?.removeEventListener('change', onMqChange);
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (activeController) activeController.abort();
    };
  });

  function handleChangeFilter(nextFilter) {
    if (nextFilter === statusFilter) return;
    statusFilter = nextFilter;
  }

  const summary = $derived.by(() => {
    const list = Array.isArray(antreanList) ? antreanList : [];
    const menungguList = [];
    const diprosesList = [];
    const selesaiList = [];

    const perPoli = new Map(
      poliConfig.map((p) => [p.nama, { count: 0, aktif: 0, selesai: 0 }])
    );

    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const status = item.status_antrean;

      if (status === 'Menunggu') {
        menungguList.push(item);
      } else if (status === 'Dipanggil' || status === 'Diperiksa') {
        diprosesList.push(item);
      } else if (status === 'Selesai') {
        selesaiList.push(item);
      }

      const bucket = perPoli.get(item.poli_tujuan);
      if (bucket) {
        bucket.count++;
        if (status === 'Selesai') {
          bucket.selesai++;
        } else if (
          status === 'Menunggu' ||
          status === 'Dipanggil' ||
          status === 'Diperiksa'
        ) {
          bucket.aktif++;
        }
      }
    }

    return {
      list,
      total: list.length,
      menungguList,
      diprosesList,
      selesaiList,
      menunggu: menungguList.length,
      diproses: diprosesList.length,
      selesai: selesaiList.length,
      perPoli,
    };
  });

  const safeList = $derived(summary.list);
  const totalKunjungan = $derived(summary.total);
  const menungguCount = $derived(summary.menunggu);
  const diprosesCount = $derived(summary.diproses);
  const selesaiCount = $derived(summary.selesai);

  const pct = (n) => (totalKunjungan > 0 ? Math.round((n / totalKunjungan) * 100) : 0);

  const poliStats = $derived(
    poliConfig.map((poli) => {
      const stats = summary.perPoli.get(poli.nama) || {
        count: 0,
        aktif: 0,
        selesai: 0,
      };
      const barRatio =
        totalKunjungan > 0
          ? Number(((stats.count / totalKunjungan) * 100).toFixed(2))
          : 0;
      return { ...poli, ...stats, barRatio };
    })
  );

  const filteredKunjungan = $derived.by(() => {
    if (statusFilter === 'Menunggu') return summary.menungguList;
    if (statusFilter === 'Diproses') return summary.diprosesList;
    if (statusFilter === 'Selesai') return summary.selesaiList;
    return safeList;
  });

  const visibleKunjungan = $derived(filteredKunjungan.slice(0, 10));

  const filterTabs = $derived([
    { key: 'Semua', label: 'Semua', count: totalKunjungan },
    { key: 'Menunggu', label: 'Menunggu', count: menungguCount },
    { key: 'Diproses', label: 'Diproses', count: diprosesCount },
    { key: 'Selesai', label: 'Selesai', count: selesaiCount },
  ]);
</script>

<div class="bg-clinical-grid flex flex-col">
  <div
    class="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4 lg:pb-8 gap-6"
  >
    <main id="konten-utama" tabindex="-1" class="flex-1 min-w-0 space-y-5 sm:space-y-6">
      <!-- Header Operasional Loket -->
      <div class="page-head flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-4">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0D4A8C]">
              Pusat Kendali Loket • Puskesmas Jatirangga
            </span>
            <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <span class="live-dot shrink-0"></span>
              <span>Real Time</span>
            </span>
          </div>
          <h1 class="font-heading text-xl sm:text-2xl font-bold text-[#072448]">
            Ringkasan Operasional Loket
          </h1>
          <p class="text-xs sm:text-sm text-muted">
            Pantau arus kunjungan pasien dan distribusi antrean poliklinik secara real-time
          </p>
        </div>

        <div class="flex flex-col min-[380px]:flex-row sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onclick={() => loadRingkasan(false, true)}
            disabled={refreshing}
            aria-busy={refreshing}
            class="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.98] shadow-2xs transition-[transform,background-color,border-color,color] duration-200 ease-out motion-reduce:transition-none cursor-pointer disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] focus-visible:ring-offset-2 shrink-0 {justRefreshed
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-sky-200/90 bg-sky-50/75 hover:bg-sky-100/80 hover:border-sky-300 text-[#0D4A8C]'}"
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
              <span>{refreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
            {/if}
          </button>

          <a
            href="/admin/antrean"
            use:link
            class="min-h-[42px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-sm transition-[transform] duration-200 ease-out motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] focus-visible:ring-offset-2"
          >
            <UserPlus class="w-4 h-4 shrink-0" aria-hidden="true" />
            <span class="sm:hidden">Kelola Antrean</span>
            <span class="hidden sm:inline">Kelola & Terbitkan Antrean</span>
          </a>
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

      <!-- 4 Kartu KPI Utama -->
      <section
        aria-label="Statistik Kunjungan Loket"
        class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4"
      >
        <StatCard
          label="Total Kunjungan"
          value={totalKunjungan}
          unit="pasien"
          sub="Pasien terdaftar pada loket"
          badge="Hari Ini"
          icon={Users}
          tone="azure"
          loading={loading && totalKunjungan === 0}
          ratio={totalKunjungan > 0 ? 100 : 0}
        />
        <StatCard
          label="Menunggu Panggilan"
          value={menungguCount}
          unit="pasien"
          sub={menungguCount > 0 ? 'Siap dipanggil petugas loket' : 'Semua pasien sudah dipanggil'}
          badge={menungguCount > 0 ? 'Antrean Aktif' : 'Terkendali'}
          icon={Clock}
          tone="amber"
          loading={loading && totalKunjungan === 0}
          ratio={pct(menungguCount)}
        />
        <StatCard
          label="Dipanggil / Diperiksa"
          value={diprosesCount}
          unit="pasien"
          sub={diprosesCount > 0 ? 'Sedang dalam pelayanan poli' : 'Tidak ada pemeriksaan aktif'}
          badge={diprosesCount > 0 ? 'Berjalan' : 'Standby'}
          icon={Activity}
          tone="indigo"
          loading={loading && totalKunjungan === 0}
          ratio={pct(diprosesCount)}
        />
        <StatCard
          label="Selesai Pemeriksaan"
          value={selesaiCount}
          unit="pasien"
          sub={selesaiCount > 0 ? 'Lanjut ke farmasi / pulang' : 'Belum ada yang selesai'}
          badge={selesaiCount > 0 ? 'Tuntas' : 'Belum Ada'}
          icon={CheckCircle2}
          tone="emerald"
          loading={loading && totalKunjungan === 0}
          ratio={pct(selesaiCount)}
        />
      </section>

      <!-- Distribusi Kunjungan per Poliklinik -->
      <section
        aria-label="Distribusi Kunjungan per Poliklinik"
        class="bg-white border border-sky-200/80 rounded-3xl p-4 sm:p-6 shadow-card space-y-4 sm:space-y-5"
      >
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div class="flex items-center gap-3 min-w-0">
            <div
              class="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs flex items-center justify-center shrink-0"
            >
              <Building2 class="w-5 h-5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <h2 class="font-heading text-base sm:text-lg font-bold text-[#072448]">
                Distribusi Kunjungan per Poliklinik
              </h2>
              <p class="text-xs text-muted">
                Perbandingan jumlah pasien dan beban antrean di setiap poliklinik
              </p>
            </div>
          </div>

          <span
            class="self-start sm:self-center px-3 py-1.5 rounded-xl bg-sky-50/80 border border-sky-200/80 text-xs font-semibold text-[#072448] shrink-0"
          >
            Total
            <strong class="font-mono text-[#0D4A8C]">{totalKunjungan}</strong>
            kunjungan terdaftar
          </span>
        </div>

        <!-- Bilah Komposisi Gabungan Lintas Poliklinik -->
        <div
          class="p-3.5 rounded-2xl bg-gradient-to-r from-sky-50/75 via-slate-50/90 to-indigo-50/60 border border-sky-200/75 space-y-2.5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="font-semibold text-[#072448]">Komposisi Pasien Lintas Poliklinik</span>
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
              {#each poliStats as p (p.nama)}
                <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
                  <span class="w-2.5 h-2.5 rounded-full shrink-0 {p.barFill}"></span>
                  <span>{p.nama}:</span>
                  <span class="font-mono font-bold text-[#072448]">{p.count} pasien</span>
                </span>
              {/each}
            </div>
          </div>

          <div class="h-3 w-full rounded-full bg-slate-200/80 overflow-hidden flex p-0.5">
            {#if totalKunjungan === 0}
              <div class="h-full w-full rounded-full bg-slate-300/60"></div>
            {:else}
              <div class="h-full w-full rounded-full overflow-hidden flex">
                {#each poliStats as p (p.nama)}
                  {#if p.count > 0}
                    <div
                      title="{p.nama}: {p.count} pasien"
                      class="h-full border-r border-white/80 last:border-r-0 transition-[width] duration-300 ease-out motion-reduce:transition-none {p.barFill}"
                      style="width: {p.barRatio}%"
                    ></div>
                  {/if}
                {/each}
              </div>
            {/if}
          </div>
        </div>

        <!-- 3 Kartu Detail Poliklinik -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
          {#each poliStats as poli (poli.nama)}
            {@const Icon = poli.icon}
            <div
              class="rounded-2xl border p-3.5 sm:p-5 space-y-3 sm:space-y-4 transition-[transform,border-color] duration-200 ease-out motion-reduce:transition-none hover:-translate-y-0.5 {poli.cardSurface}"
            >
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3 min-w-0">
                  <div
                    class="w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 {poli.iconWrap}"
                  >
                    <Icon class="w-4 h-4 sm:w-5 sm:h-5" aria-hidden="true" />
                  </div>
                  <div class="min-w-0">
                    <h3 class="font-heading font-bold text-sm sm:text-base text-[#072448] leading-tight truncate">
                      {poli.nama}
                    </h3>
                    <p class="text-[11px] text-muted mt-0.5 line-clamp-1">{poli.deskripsi}</p>
                  </div>
                </div>

                <span
                  class="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg border font-mono text-[11px] font-bold shrink-0 {poli.badgeClass}"
                >
                  {poli.kode}
                </span>
              </div>

              <div class="flex items-center justify-between gap-2">
                <div class="flex items-baseline gap-1.5">
                  <span class="font-heading text-2xl sm:text-3xl font-extrabold tabular-nums {poli.countText}">
                    {poli.count}
                  </span>
                  <span class="text-xs font-semibold text-slate-600">pasien</span>
                </div>

                <div class="flex items-center gap-3 text-[11px] text-slate-600 md:hidden">
                  <span>Aktif: <strong class="font-mono text-[#072448]">{poli.aktif}</strong></span>
                  <span>Selesai: <strong class="font-mono text-emerald-700">{poli.selesai}</strong></span>
                </div>
              </div>

              <div class="space-y-2">
                <div class="h-2 w-full rounded-full overflow-hidden {poli.barTrack}">
                  <div
                    class="h-full rounded-full transition-[width] duration-300 ease-out motion-reduce:transition-none {poli.barFill}"
                    style="width: {poli.barRatio}%"
                  ></div>
                </div>

                <div class="hidden md:flex items-center justify-between text-[11px] text-slate-600 pt-0.5">
                  <span>Aktif: <strong class="font-mono text-[#072448]">{poli.aktif}</strong></span>
                  <span>Selesai: <strong class="font-mono text-emerald-700">{poli.selesai}</strong></span>
                </div>
              </div>
            </div>
          {/each}
        </div>

        <!-- Pintasan Aksi Operasional Loket -->
        <div class="grid grid-cols-1 md:grid-cols-3 gap-2.5 sm:gap-3 pt-1">
          <a
            href="/admin/antrean"
            use:link
            class="group min-h-[52px] flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/90 to-blue-50/60 hover:from-sky-100/80 hover:to-blue-100/70 hover:-translate-y-0.5 active:translate-y-0 transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs flex items-center justify-center shrink-0"
              >
                <UserPlus class="w-4 h-4" aria-hidden="true" />
              </div>
              <div class="min-w-0">
                <p class="text-xs font-bold text-[#072448] truncate">Panggil & Antrean Walk-In</p>
                <p class="text-[11px] text-[#0D4A8C] truncate">Kelola pemanggilan nomor</p>
              </div>
            </div>
            <ArrowRight
              aria-hidden="true"
              class="w-4 h-4 text-[#0D4A8C] shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </a>

          <a
            href="/admin/pasien"
            use:link
            class="group min-h-[52px] flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/90 to-orange-50/50 hover:from-amber-100/80 hover:to-orange-100/60 hover:-translate-y-0.5 active:translate-y-0 transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-xs flex items-center justify-center shrink-0"
              >
                <FileSearch class="w-4 h-4" aria-hidden="true" />
              </div>
              <div class="min-w-0">
                <p class="text-xs font-bold text-[#072448] truncate">Data & Keluhan Pasien</p>
                <p class="text-[11px] text-amber-800 truncate">Perbarui keluhan awal</p>
              </div>
            </div>
            <ArrowRight
              aria-hidden="true"
              class="w-4 h-4 text-amber-700 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </a>

          <a
            href="/admin/pengguna"
            use:link
            class="group min-h-[52px] flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/90 to-teal-50/50 hover:from-emerald-100/80 hover:to-teal-100/60 hover:-translate-y-0.5 active:translate-y-0 transition-[transform,background-color] duration-200 ease-out motion-reduce:transition-none"
          >
            <div class="flex items-center gap-3 min-w-0">
              <div
                class="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-600 to-emerald-700 text-white shadow-xs flex items-center justify-center shrink-0"
              >
                <ShieldCheck class="w-4 h-4" aria-hidden="true" />
              </div>
              <div class="min-w-0">
                <p class="text-xs font-bold text-[#072448] truncate">Role & Verifikasi Akun</p>
                <p class="text-[11px] text-emerald-800 truncate">Validasi NIK & tenaga medis</p>
              </div>
            </div>
            <ArrowRight
              aria-hidden="true"
              class="w-4 h-4 text-emerald-700 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
            />
          </a>
        </div>
      </section>

      <!-- Daftar Kunjungan Terkini -->
      <section
        aria-label="Daftar Kunjungan Terkini"
        class="bg-white border border-sky-200/80 rounded-3xl shadow-card overflow-hidden"
      >
        <div
          class="p-4 sm:p-6 border-b border-sky-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4"
        >
          <div class="flex items-center gap-3 min-w-0">
            <div
              class="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs flex items-center justify-center shrink-0"
            >
              <ClipboardList class="w-5 h-5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <h2 class="font-heading text-base sm:text-lg font-bold text-[#072448]">
                Daftar Kunjungan Terkini
              </h2>
              <p class="text-xs text-muted">
                Ringkasan antrean pasien yang terdaftar hari ini di loket
              </p>
            </div>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full lg:w-auto">
            <div
              role="group"
              aria-label="Filter status kunjungan"
              class="flex items-center gap-1.5 overflow-x-auto p-1 rounded-xl bg-sky-50/85 border border-sky-200/80 w-full sm:w-auto"
            >
              {#each filterTabs as tab (tab.key)}
                {@const active = statusFilter === tab.key}
                <button
                  type="button"
                  aria-pressed={active}
                  onclick={() => handleChangeFilter(tab.key)}
                  class="min-h-[36px] inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] {active
                    ? 'bg-[#0D4A8C] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#072448]'}"
                >
                  <span>{tab.label}</span>
                  <span class="font-mono text-[11px] {active ? 'text-sky-200' : 'opacity-75'}">
                    ({tab.count})
                  </span>
                </button>
              {/each}
            </div>

            <a
              href="/admin/antrean"
              use:link
              class="min-h-[40px] w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-[#0D4A8C] border border-sky-200 text-xs font-bold text-[#0D4A8C] hover:text-white transition-colors duration-150 motion-reduce:transition-none shrink-0"
            >
              <span>Buka Manajemen Antrean</span>
              <ArrowRight class="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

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
            {:else if visibleKunjungan.length === 0}
              <div class="p-5">
                <EmptyState
                  title="Belum ada kunjungan"
                  desc="Belum ada data kunjungan pada kategori status ini. Daftar akan terisi otomatis saat ada pasien."
                />
              </div>
            {:else}
              {#each visibleKunjungan as row (row.id_pendaftaran)}
                {@const poliStyle = getPoliStyle(row.poli_tujuan)}
                {@const PoliIcon = poliStyle.icon}
                <div class="p-4 space-y-3 hover:bg-sky-50/40 transition-colors">
                  <!-- Baris 1: Nomor Antrean, Poliklinik & Status -->
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span
                        class="px-2.5 py-1 rounded-lg border font-mono font-bold text-xs shrink-0 {poliStyle.ticketClass}"
                      >
                        {row.no_antrean}
                      </span>
                      <span
                        class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-semibold {poliStyle.pillClass}"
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
                      <p class="font-semibold text-sm text-[#072448] leading-snug break-words">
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

                  <!-- Baris 3: Tindakan -->
                  <a
                    href="/admin/antrean"
                    use:link
                    aria-label="Kelola antrean {row.no_antrean} atas nama {row.nama_lengkap || 'pasien'}"
                    class="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200/90 bg-sky-50/65 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white active:scale-[0.98] text-xs font-semibold text-[#0D4A8C] transition-colors duration-150"
                  >
                    <span>Kelola Antrean</span>
                    <ArrowRight class="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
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
                  <th class="px-5 py-3.5">No. Antrean</th>
                  <th class="px-5 py-3.5">Identitas Pasien</th>
                  <th class="px-5 py-3.5">Poliklinik</th>
                  <th class="px-5 py-3.5">Keluhan Awal</th>
                  <th class="px-5 py-3.5">Status</th>
                  <th class="px-5 py-3.5 text-right">Aksi</th>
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
                      <td class="px-5 py-4"><div class="h-6 w-24 bg-slate-100 rounded-lg"></div></td>
                      <td class="px-5 py-4"><div class="h-4 w-44 bg-slate-100 rounded"></div></td>
                      <td class="px-5 py-4"><div class="h-6 w-20 bg-slate-200 rounded-full"></div></td>
                      <td class="px-5 py-4">
                        <div class="h-7 w-20 bg-slate-100 rounded-lg ml-auto"></div>
                      </td>
                    </tr>
                  {/each}
                {:else if visibleKunjungan.length === 0}
                  <tr>
                    <td colspan="6" class="px-5 py-8">
                      <EmptyState
                        title="Belum ada kunjungan"
                        desc="Belum ada data kunjungan pada kategori status ini. Daftar akan terisi otomatis saat ada pasien."
                      />
                    </td>
                  </tr>
                {:else}
                  {#each visibleKunjungan as row (row.id_pendaftaran)}
                    {@const poliStyle = getPoliStyle(row.poli_tujuan)}
                    {@const PoliIcon = poliStyle.icon}
                    <tr class="hover:bg-sky-50/50 transition-colors duration-150">
                      <td class="px-5 py-3.5">
                        <span
                          class="px-2.5 py-1 rounded-lg border font-mono font-bold text-xs {poliStyle.ticketClass}"
                        >
                          {row.no_antrean}
                        </span>
                      </td>
                      <td class="px-5 py-3.5">
                        <p class="font-semibold text-[#072448]">{row.nama_lengkap || '—'}</p>
                        <p class="text-xs text-muted font-mono">NIK: {row.nik || '—'}</p>
                      </td>
                      <td class="px-5 py-3.5">
                        <span
                          class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold {poliStyle.pillClass}"
                        >
                          <PoliIcon class="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{row.poli_tujuan}</span>
                        </span>
                      </td>
                      <td
                        class="px-5 py-3.5 text-slate-700 sm:max-w-xs sm:truncate"
                        title={row.keluhan_awal || ''}
                      >
                        {row.keluhan_awal || '—'}
                      </td>
                      <td class="px-5 py-3.5">
                        <StatusBadge status={row.status_antrean} />
                      </td>
                      <td class="px-5 py-3.5 text-right">
                        <a
                          href="/admin/antrean"
                          use:link
                          aria-label="Kelola antrean {row.no_antrean} atas nama {row.nama_lengkap || 'pasien'}"
                          class="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-sky-200/90 bg-sky-50/50 hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white text-xs font-semibold text-[#0D4A8C] transition-colors duration-150"
                        >
                          <span>Kelola</span>
                          <ArrowRight class="w-3 h-3" aria-hidden="true" />
                        </a>
                      </td>
                    </tr>
                  {/each}
                {/if}
              </tbody>
            </table>
          </div>
        {/if}

        {#if filteredKunjungan.length > 10}
          <div
            class="px-4 sm:px-5 py-3 bg-sky-50/60 border-t border-sky-100 flex items-center justify-between text-xs text-slate-600"
          >
            <span>
              Menampilkan <strong class="font-mono text-[#072448]">10</strong> dari
              <strong class="font-mono text-[#072448]">{filteredKunjungan.length}</strong> kunjungan
            </span>
            <a
              href="/admin/antrean"
              use:link
              class="font-semibold text-[#0D4A8C] hover:text-[#072448] inline-flex items-center gap-1"
            >
              <span>Lihat semua</span>
              <ArrowRight class="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        {/if}
      </section>
    </main>
  </div>
</div>