<script>
  import { onMount, untrack } from 'svelte';
  import { CheckCircle2, AlertCircle, AlertTriangle, Info, Volume2, X } from '@lucide/svelte';
  import { dismissToast } from '../lib/toast.svelte.js';

  let { item } = $props();

  const TOAST_VARIANTS = {
    call: {
      defaultTitle: 'Panggilan Antrean',
      badgeLabel: 'Panggilan',
      icon: Volume2,
      cardRingClass: 'border-sky-300/90 ring-[#0D4A8C]/15',
      glowClass: 'from-sky-400/25 via-cyan-300/10 to-transparent',
      iconWrapClass:
        'bg-gradient-to-br from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white shadow-sm shadow-[#0D4A8C]/30 ring-1 ring-white/40',
      badgeClass: 'bg-sky-100 text-[#0D4A8C] border-sky-300/90',
      progressClass: 'bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD]',
    },
    success: {
      defaultTitle: 'Berhasil',
      badgeLabel: 'Selesai',
      icon: CheckCircle2,
      cardRingClass: 'border-emerald-200/80 ring-emerald-500/10',
      glowClass: 'from-emerald-400/18 via-teal-300/5 to-transparent',
      iconWrapClass:
        'bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm shadow-emerald-600/25 ring-1 ring-white/40',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
      progressClass: 'bg-gradient-to-r from-emerald-500 to-teal-500',
    },
    error: {
      defaultTitle: 'Terjadi Kendala',
      badgeLabel: 'Gagal',
      icon: AlertCircle,
      cardRingClass: 'border-rose-200/85 ring-rose-500/10',
      glowClass: 'from-rose-400/18 via-red-300/5 to-transparent',
      iconWrapClass:
        'bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-sm shadow-rose-600/25 ring-1 ring-white/40',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200/80',
      progressClass: 'bg-gradient-to-r from-rose-500 to-red-500',
    },
    warning: {
      defaultTitle: 'Perhatian',
      badgeLabel: 'Peringatan',
      icon: AlertTriangle,
      cardRingClass: 'border-amber-200/85 ring-amber-500/12',
      glowClass: 'from-amber-400/20 via-orange-300/5 to-transparent',
      iconWrapClass:
        'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm shadow-amber-500/25 ring-1 ring-white/40',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200/80',
      progressClass: 'bg-gradient-to-r from-amber-400 to-orange-500',
    },
    info: {
      defaultTitle: 'Informasi',
      badgeLabel: 'Info',
      icon: Info,
      cardRingClass: 'border-sky-200/85 ring-[#0277BD]/10',
      glowClass: 'from-sky-400/20 via-blue-300/5 to-transparent',
      iconWrapClass:
        'bg-gradient-to-br from-[#0B4382] to-[#0277BD] text-white shadow-sm shadow-[#0277BD]/25 ring-1 ring-white/40',
      badgeClass: 'bg-sky-50 text-[#0D4A8C] border-sky-200/80',
      progressClass: 'bg-gradient-to-r from-[#0B4382] via-[#0D4A8C] to-[#0277BD]',
    },
  };

  const durationMs = untrack(() => item.duration ?? 4500);
  const variant = untrack(() => TOAST_VARIANTS[item.type] || TOAST_VARIANTS.info);
  const Icon = variant.icon;

  let visible = $state(false);
  let paused = $state(false);
  let dragX = $state(0);
  let dragging = $state(false);

  let remaining = durationMs;
  let startedAt = Date.now();
  let timer;
  let closeTimer;
  let closing = false;
  let touchStartX = 0;
  let touchStartY = 0;

  function triggerClose() {
    if (closing) return;
    closing = true;
    clearTimeout(timer);
    visible = false;
    closeTimer = setTimeout(() => dismissToast(item.id), 240);
  }

  function startTimer() {
    if (durationMs <= 0 || closing) return;
    if (remaining <= 0) {
      triggerClose();
      return;
    }
    startedAt = Date.now();
    timer = setTimeout(triggerClose, remaining);
  }

  function pauseTimer() {
    clearTimeout(timer);
    if (durationMs > 0) {
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    }
  }

  onMount(() => {
    const frame = requestAnimationFrame(() => (visible = true));
    startTimer();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      clearTimeout(closeTimer);
    };
  });

  function handleEnter() {
    if (paused || closing) return;
    paused = true;
    pauseTimer();
  }

  function handleLeave() {
    if (!paused || closing) return;
    paused = false;
    startTimer();
  }

  function handleTouchStart(e) {
    if (closing) return;
    const t = e.touches?.[0];
    if (!t) return;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
    dragging = true;
    handleEnter();
  }

  function handleTouchMove(e) {
    if (!dragging) return;
    const t = e.touches?.[0];
    if (!t) return;
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    if (Math.abs(dx) > Math.abs(dy)) {
      dragX = dx;
    }
  }

  function handleTouchEnd() {
    if (!dragging) return;
    dragging = false;
    if (Math.abs(dragX) > 75) {
      dragX = dragX > 0 ? 180 : -180;
      triggerClose();
    } else {
      dragX = 0;
      handleLeave();
    }
  }
</script>

<div
  role={item.type === 'error' ? 'alert' : 'status'}
  aria-live={item.type === 'error' ? 'assertive' : 'polite'}
  onmouseenter={handleEnter}
  onmouseleave={handleLeave}
  ontouchstart={handleTouchStart}
  ontouchmove={handleTouchMove}
  ontouchend={handleTouchEnd}
  style={dragging || dragX !== 0
    ? `transform: translateX(${dragX}px); opacity: ${Math.max(0.25, 1 - Math.abs(dragX) / 220)};`
    : undefined}
  class="pointer-events-auto shrink-0 group relative overflow-hidden rounded-[22px] bg-white/95 backdrop-blur-xl border ring-1 shadow-[0_18px_38px_-12px_rgba(7,36,72,0.18),0_4px_12px_-2px_rgba(7,36,72,0.06)] px-3.5 py-3.5 select-none {variant.cardRingClass} {dragging
    ? 'transition-none'
    : 'transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'} {visible
    ? 'translate-y-0 translate-x-0 scale-100 opacity-100'
    : '-translate-y-3 sm:translate-y-0 sm:translate-x-8 scale-[0.95] opacity-0'}"
>
  <!-- Pendaran gradasi lembut sesuai status -->
  <div
    aria-hidden="true"
    class="pointer-events-none absolute inset-0 bg-gradient-to-br {variant.glowClass}"
  ></div>

  <div class="relative z-10 flex items-start gap-3">
    <span
      class="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 mt-0.5 transition-transform duration-300 ease-out {visible
        ? 'scale-100'
        : 'scale-75'} {variant.iconWrapClass}"
      aria-hidden="true"
    >
      <Icon class="w-[18px] h-[18px]" strokeWidth={2.2} />
    </span>

    <div class="flex-1 min-w-0 pt-0.5">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p class="font-heading text-[13.5px] font-bold text-[#072448] leading-snug break-words">
          {item.title || variant.defaultTitle}
        </p>
        <span
          class="px-1.5 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider shrink-0 {variant.badgeClass}"
        >
          {variant.badgeLabel}
        </span>
      </div>
      <p class="text-[12.5px] sm:text-[13px] text-slate-600 leading-relaxed mt-1 break-words">
        {item.message}
      </p>
    </div>

    <button
      type="button"
      onclick={triggerClose}
      aria-label="Tutup notifikasi"
      class="w-8 h-8 -mr-1 -mt-0.5 rounded-full text-slate-400 hover:text-[#072448] hover:bg-slate-900/5 active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] transition-all flex items-center justify-center shrink-0"
    >
      <X class="w-4 h-4" />
    </button>
  </div>

  <!-- Bilah progres hitung mundur -->
  {#if durationMs > 0}
    <div
      aria-hidden="true"
      class="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-slate-200/55 overflow-hidden motion-reduce:hidden"
    >
      <span
        class="toast-progress block h-full w-full origin-left rounded-full {variant.progressClass}"
        style="animation-duration: {durationMs}ms; animation-play-state: {paused ? 'paused' : 'running'};"
      ></span>
    </div>
  {/if}
</div>

<style>
  @keyframes toast-countdown {
    from {
      transform: scaleX(1);
    }
    to {
      transform: scaleX(0);
    }
  }
  .toast-progress {
    animation-name: toast-countdown;
    animation-timing-function: linear;
    animation-fill-mode: forwards;
  }
</style>