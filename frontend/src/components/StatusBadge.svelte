<script>
  let { status } = $props();

  const STATUS_CONFIG = {
    Menunggu: { box: 'bg-amber-50 text-amber-900 border-amber-200', dot: 'bg-amber-500' },
    Dipanggil: { box: 'bg-sky-50 text-[#072448] border-sky-200', dot: 'bg-[#0284C7]', pulse: true },
    Diperiksa: { box: 'bg-sky-100/80 text-[#072448] border-sky-300', dot: 'bg-[#0D4A8C]', pulse: true },
    'Sedang Diperiksa': { box: 'bg-sky-100/80 text-[#072448] border-sky-300', dot: 'bg-[#0D4A8C]', pulse: true },
    Selesai: { box: 'bg-emerald-50 text-emerald-900 border-emerald-200', dot: 'bg-emerald-500' },
    Diterima: { box: 'bg-slate-100 text-slate-800 border-slate-300', dot: 'bg-slate-500' },
    'Sedang Disiapkan': { box: 'bg-sky-50 text-[#072448] border-sky-200', dot: 'bg-[#0277BD]', pulse: true },
    'Siap Diambil': { box: 'bg-amber-100 text-amber-900 border-amber-300', dot: 'bg-amber-600' },
    Diserahkan: { box: 'bg-emerald-100 text-emerald-900 border-emerald-300', dot: 'bg-emerald-600' },
    Terverifikasi: { box: 'bg-emerald-50 text-emerald-900 border-emerald-200', dot: 'bg-emerald-600' },
    'Menunggu Verifikasi': { box: 'bg-amber-50 text-amber-900 border-amber-200', dot: 'bg-amber-500' },
    Aktif: { box: 'bg-emerald-50 text-emerald-900 border-emerald-200', dot: 'bg-emerald-600' },
    Nonaktif: { box: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' },
    Dibatalkan: { box: 'bg-rose-50 text-rose-900 border-rose-200', dot: 'bg-rose-500' },
  };

  const cfg = $derived(
    STATUS_CONFIG[status] || { box: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' }
  );
</script>

<span
  class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-bold whitespace-nowrap shadow-2xs {cfg.box}"
>
  <span class="relative flex h-2 w-2 shrink-0 items-center justify-center">
    {#if cfg.pulse}
      <span
        class="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-60 {cfg.dot}"
      ></span>
    {/if}
    <span class="relative inline-flex rounded-full h-1.5 w-1.5 {cfg.dot}"></span>
  </span>
  {status || '-'}
</span>