<script>
  import CountUp from './CountUp.svelte';

  let {
    label,
    value = 0,
    unit = '',
    sub = '',
    badge = '',
    icon = null,
    tone = 'brand',
    ratio = null,
    loading = false,
    compact = false,
    featured = false,
    active = false,
    onclick = null,
  } = $props();

  const TONES = {
    brand: {
      card: 'from-sky-50/95 via-[#F7FBFF] to-blue-100/50 border-sky-200/90 hover:border-[#0277BD]/70',
      activeRing: 'ring-2 ring-[#0277BD]/25 border-[#0277BD]',
      chip: 'bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs',
      label: 'text-[#072448]/85',
      sub: 'text-[#0D4A8C]',
      pill: 'bg-sky-100/90 text-[#072448] border border-sky-200/90',
      on: 'bg-[#0277BD]',
      off: 'bg-sky-200/65',
      tile: 'bg-sky-50 border-sky-200/80 text-[#0D4A8C]',
    },
    azure: {
      card: 'from-sky-50/95 via-[#F7FBFF] to-blue-100/50 border-sky-200/90 hover:border-[#0277BD]/70',
      activeRing: 'ring-2 ring-[#0277BD]/25 border-[#0277BD]',
      chip: 'bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-xs',
      label: 'text-[#072448]/85',
      sub: 'text-[#0D4A8C]',
      pill: 'bg-sky-100/90 text-[#072448] border border-sky-200/90',
      on: 'bg-[#0277BD]',
      off: 'bg-sky-200/65',
      tile: 'bg-sky-50 border-sky-200/80 text-[#0D4A8C]',
    },
    amber: {
      card: 'from-amber-50/95 via-[#FFFDF7] to-amber-100/55 border-amber-200/90 hover:border-amber-400/80',
      activeRing: 'ring-2 ring-amber-500/25 border-amber-500',
      chip: 'bg-gradient-to-br from-amber-500 to-amber-600 text-white shadow-xs',
      label: 'text-amber-950/85',
      sub: 'text-amber-900/85',
      pill: 'bg-amber-100/90 text-amber-900 border border-amber-200/90',
      on: 'bg-amber-500',
      off: 'bg-amber-200/65',
      tile: 'bg-amber-50 border-amber-200/80 text-amber-800',
    },
    aqua: {
      card: 'from-cyan-50/95 via-[#F6FCFF] to-sky-100/55 border-cyan-200/90 hover:border-cyan-400/80',
      activeRing: 'ring-2 ring-cyan-500/25 border-cyan-500',
      chip: 'bg-gradient-to-br from-[#0369A1] to-[#0284C7] text-white shadow-xs',
      label: 'text-sky-950/85',
      sub: 'text-sky-800',
      pill: 'bg-cyan-100/90 text-cyan-900 border border-cyan-200/90',
      on: 'bg-[#0284C7]',
      off: 'bg-cyan-200/65',
      tile: 'bg-cyan-50 border-cyan-200/80 text-cyan-800',
    },
    emerald: {
      card: 'from-emerald-50/95 via-[#F7FEFA] to-emerald-100/50 border-emerald-200/90 hover:border-emerald-400/80',
      activeRing: 'ring-2 ring-emerald-500/25 border-emerald-500',
      chip: 'bg-gradient-to-br from-emerald-600 to-emerald-700 text-white shadow-xs',
      label: 'text-emerald-950/85',
      sub: 'text-emerald-900/85',
      pill: 'bg-emerald-100/90 text-emerald-900 border border-emerald-200/90',
      on: 'bg-emerald-600',
      off: 'bg-emerald-200/65',
      tile: 'bg-emerald-50 border-emerald-200/80 text-emerald-800',
    },
    indigo: {
      card: 'from-indigo-50/95 via-[#F8F9FF] to-indigo-100/50 border-indigo-200/90 hover:border-indigo-400/80',
      activeRing: 'ring-2 ring-indigo-500/25 border-indigo-500',
      chip: 'bg-gradient-to-br from-indigo-600 to-indigo-700 text-white shadow-xs',
      label: 'text-indigo-950/85',
      sub: 'text-indigo-900/85',
      pill: 'bg-indigo-100/90 text-indigo-900 border border-indigo-200/90',
      on: 'bg-indigo-600',
      off: 'bg-indigo-200/65',
      tile: 'bg-indigo-50 border-indigo-200/80 text-indigo-800',
    },
    rose: {
      card: 'from-rose-50/95 via-[#FFF8F9] to-rose-100/50 border-rose-200/90 hover:border-rose-400/80',
      activeRing: 'ring-2 ring-rose-500/25 border-rose-500',
      chip: 'bg-gradient-to-br from-rose-600 to-rose-700 text-white shadow-xs',
      label: 'text-rose-950/85',
      sub: 'text-rose-900/85',
      pill: 'bg-rose-100/90 text-rose-900 border border-rose-200/90',
      on: 'bg-rose-600',
      off: 'bg-rose-200/65',
      tile: 'bg-rose-50 border-rose-200/80 text-rose-800',
    },
  };

  const t = $derived(TONES[tone] || TONES.brand);
  const Icon = $derived(icon);
  const clampedRatio = $derived(
    ratio === null ? null : Math.max(0, Math.min(100, Math.round(Number(ratio) || 0)))
  );
  const numeric = $derived(
    value !== null &&
      typeof value !== 'boolean' &&
      String(value).trim() !== '' &&
      Number.isFinite(Number(value))
  );
  const isInteractive = $derived(typeof onclick === 'function');

  const cardClass = $derived(
    `stat-card relative overflow-hidden group text-left w-full rounded-2xl border p-3.5 sm:p-5 flex flex-col justify-between min-h-[144px] sm:min-h-[156px] transition-[transform,border-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
      featured
        ? 'bg-gradient-to-br from-[#072448] via-[#0B4382] to-[#0277BD] border-[#0B4382] text-white shadow-sm hover:from-[#072448] hover:via-[#0D4A8C] hover:to-[#0284C7]'
        : `bg-gradient-to-br ${t.card}`
    } ${active ? (featured ? 'ring-2 ring-[#0277BD]/40' : t.activeRing) : ''}`
  );
</script>

{#if compact}
  <div class="stat-card rounded-2xl border px-3 py-2.5 text-center {t.tile}">
    <span class="text-[10px] font-bold uppercase tracking-wider block">{label}</span>
    <span class="font-heading text-2xl font-extrabold text-[#072448] tabular-nums leading-none block mt-1">
      {#if loading}–{:else if numeric}<CountUp {value} />{:else}{value}{/if}
    </span>
  </div>
{:else if isInteractive}
  <button
    type="button"
    {onclick}
    aria-pressed={active}
    class="{cardClass} cursor-pointer hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] focus-visible:ring-offset-2"
  >
    {#if featured}
      <span
        aria-hidden="true"
        class="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_0%,transparent_70%)]"
      ></span>
    {/if}

    <div class="relative flex flex-wrap sm:flex-nowrap items-center sm:items-start justify-between gap-2 w-full">
      {#if Icon}
        <span
          aria-hidden="true"
          class="order-1 w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 {featured
            ? 'bg-white/15 border border-white/25 text-white'
            : t.chip}"
        >
          <Icon class="w-4 h-4 sm:w-[18px] sm:h-[18px]" strokeWidth={2.1} />
        </span>
      {/if}

      {#if badge}
        <span
          class="order-2 sm:order-3 sm:ml-auto shrink-0 rounded-full px-2 sm:px-2.5 py-0.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider {featured
            ? 'bg-white/15 text-sky-100 border border-white/20'
            : t.pill}"
        >
          {badge}
        </span>
      {/if}

      <span
        class="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:min-w-0 sm:self-center text-xs sm:text-[13px] font-bold tracking-[-0.01em] leading-snug mt-1 sm:mt-0 {featured
          ? 'text-sky-100'
          : t.label}"
      >
        {label}
      </span>
    </div>

    <div class="relative mt-3 sm:mt-4 mb-2.5 sm:mb-3">
      {#if loading}
        <div
          class="h-8 sm:h-9 w-20 sm:w-24 rounded-lg animate-pulse motion-reduce:animate-none {featured
            ? 'bg-white/20'
            : 'bg-slate-200/80'}"
        ></div>
      {:else}
        <div class="flex items-baseline gap-1.5">
          <span
            class="font-heading text-2xl sm:text-[34px] font-extrabold leading-none tracking-tight tabular-nums {featured
              ? 'text-white'
              : 'text-[#072448]'}"
          >
            {#if numeric}<CountUp {value} />{:else}{value}{/if}
          </span>
          {#if unit}
            <span class="text-[11px] sm:text-xs font-semibold {featured ? 'text-sky-100/90' : 'text-slate-600'}">
              {unit}
            </span>
          {/if}
        </div>
      {/if}
    </div>

    <div class="relative space-y-1.5 sm:space-y-2 w-full">
      {#if clampedRatio !== null}
        <div
          class="h-1.5 w-full rounded-full overflow-hidden {featured ? 'bg-white/20' : t.off}"
          role="img"
          aria-label="{clampedRatio} persen dari total"
        >
          <div
            class="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {featured
              ? 'bg-white'
              : t.on}"
            style="width: {clampedRatio}%"
          ></div>
        </div>
      {/if}

      {#if sub}
        <p class="text-[11px] sm:text-xs font-medium truncate {featured ? 'text-sky-100/95' : t.sub}">
          {sub}
        </p>
      {/if}
    </div>
  </button>
{:else}
  <div class={cardClass}>
    {#if featured}
      <span
        aria-hidden="true"
        class="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-[radial-gradient(circle,rgba(255,255,255,0.14)_0%,transparent_70%)]"
      ></span>
    {/if}

    <div class="relative flex flex-wrap sm:flex-nowrap items-center sm:items-start justify-between gap-2 w-full">
      {#if Icon}
        <span
          aria-hidden="true"
          class="order-1 w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 {featured
            ? 'bg-white/15 border border-white/25 text-white'
            : t.chip}"
        >
          <Icon class="w-4 h-4 sm:w-[18px] sm:h-[18px]" strokeWidth={2.1} />
        </span>
      {/if}

      {#if badge}
        <span
          class="order-2 sm:order-3 sm:ml-auto shrink-0 rounded-full px-2 sm:px-2.5 py-0.5 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider {featured
            ? 'bg-white/15 text-sky-100 border border-white/20'
            : t.pill}"
        >
          {badge}
        </span>
      {/if}

      <span
        class="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:min-w-0 sm:self-center text-xs sm:text-[13px] font-bold tracking-[-0.01em] leading-snug mt-1 sm:mt-0 {featured
          ? 'text-sky-100'
          : t.label}"
      >
        {label}
      </span>
    </div>

    <div class="relative mt-3 sm:mt-4 mb-2.5 sm:mb-3">
      {#if loading}
        <div
          class="h-8 sm:h-9 w-20 sm:w-24 rounded-lg animate-pulse motion-reduce:animate-none {featured
            ? 'bg-white/20'
            : 'bg-slate-200/80'}"
        ></div>
      {:else}
        <div class="flex items-baseline gap-1.5">
          <span
            class="font-heading text-2xl sm:text-[34px] font-extrabold leading-none tracking-tight tabular-nums {featured
              ? 'text-white'
              : 'text-[#072448]'}"
          >
            {#if numeric}<CountUp {value} />{:else}{value}{/if}
          </span>
          {#if unit}
            <span class="text-[11px] sm:text-xs font-semibold {featured ? 'text-sky-100/90' : 'text-slate-600'}">
              {unit}
            </span>
          {/if}
        </div>
      {/if}
    </div>

    <div class="relative space-y-1.5 sm:space-y-2 w-full">
      {#if clampedRatio !== null}
        <div
          class="h-1.5 w-full rounded-full overflow-hidden {featured ? 'bg-white/20' : t.off}"
          role="img"
          aria-label="{clampedRatio} persen dari total"
        >
          <div
            class="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {featured
              ? 'bg-white'
              : t.on}"
            style="width: {clampedRatio}%"
          ></div>
        </div>
      {/if}

      {#if sub}
        <p class="text-[11px] sm:text-xs font-medium truncate {featured ? 'text-sky-100/95' : t.sub}">
          {sub}
        </p>
      {/if}
    </div>
  </div>
{/if}