<script>
  // Panel "Riwayat Perubahan Akun": mandiri, memuat sendiri datanya. `refreshKey` dinaikkan
  // halaman induk setiap daftar pengguna dimuat ulang agar riwayat ikut segar.
  import { History, Loader2 } from '@lucide/svelte';
  import api from '../lib/api.js';

  let { refreshKey = 0 } = $props();

  let logAkun = $state([]);
  let loadingLog = $state(false);
  let showLog = $state(false);
  let logSeq = 0;

  const waktuFormatter = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  function formatWaktuLog(waktu) {
    if (!waktu) return '—';
    const dt = new Date(waktu);
    if (Number.isNaN(dt.getTime())) return String(waktu);
    return waktuFormatter.format(dt);
  }

  async function loadLogAkun() {
    const seq = ++logSeq;
    loadingLog = true;
    try {
      const res = await api.get('/auth/log-akun');
      if (seq !== logSeq) return;
      logAkun = Array.isArray(res.data) ? res.data : res.data?.logs || [];
    } catch {
      // Abaikan jika log belum tersedia
    } finally {
      if (seq === logSeq) loadingLog = false;
    }
  }

  const safeLogs = $derived(Array.isArray(logAkun) ? logAkun : []);

  $effect(() => {
    refreshKey;
    loadLogAkun();
  });
</script>

<section
  aria-label="Riwayat Perubahan Akun"
  class="rounded-2xl border border-slate-200/90 bg-white shadow-card overflow-hidden"
>
  <button
    type="button"
    onclick={() => {
      showLog = !showLog;
      if (showLog) loadLogAkun();
    }}
    aria-expanded={showLog}
    class="w-full min-h-[50px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-sky-50/40 transition-colors"
  >
    <span class="flex items-center gap-2.5 text-sm font-bold text-ink">
      <span
        class="w-7 h-7 rounded-lg bg-sky-50 border border-sky-200/80 text-[#0D4A8C] flex items-center justify-center shrink-0"
      >
        <History class="w-3.5 h-3.5" />
      </span>
      <span>Riwayat Perubahan Akun</span>
      <span
        class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-xs font-semibold"
      >
        {safeLogs.length}
      </span>
    </span>
    <span class="text-xs font-semibold text-[#0D4A8C] shrink-0">
      {showLog ? 'Sembunyikan' : 'Tampilkan'}
    </span>
  </button>

  {#if showLog}
    <div class="border-t border-slate-200/80 max-h-60 overflow-y-auto overscroll-contain">
      {#if loadingLog && safeLogs.length === 0}
        <div class="px-5 py-6 flex items-center gap-2 text-xs text-muted">
          <Loader2 class="w-4 h-4 animate-spin text-[#0D4A8C]" />
          <span>Memuat riwayat perubahan akun...</span>
        </div>
      {:else if safeLogs.length === 0}
        <p class="px-5 py-6 text-sm text-muted">
          Belum ada perubahan role atau verifikasi akun yang tercatat.
        </p>
      {:else}
        <ul class="divide-y divide-slate-100">
          {#each safeLogs as l (l.id_log)}
            <li class="px-4 sm:px-5 py-3 text-sm hover:bg-sky-50/30 transition-colors">
              <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <span class="font-semibold text-ink">{l.aksi}: {l.nama_target || '-'}</span>
                <span class="text-xs text-muted whitespace-nowrap tabular-nums">
                  {formatWaktuLog(l.waktu)}
                </span>
              </div>
              <p class="text-xs text-slate-600 mt-0.5">
                oleh {l.nama_pelaku || 'sistem'}{l.detail ? ' · ' + l.detail : ''}
              </p>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</section>
