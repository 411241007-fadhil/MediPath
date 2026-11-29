<script>
  import { onMount, untrack } from 'svelte';
  import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from '@lucide/svelte';
  import { dismissToast } from '../lib/toast.svelte.js';

  let { item } = $props();

  const TOAST_VARIANTS = {
    success: {
      defaultTitle: 'Berhasil',
      icon: CheckCircle2,
      accentBarClass: 'bg-gradient-to-b from-emerald-500 to-emerald-600',
      progressClass: 'bg-emerald-600',
      iconWrapClass: 'bg-emerald-50 text-emerald-600 ring-emerald-200/80',
    },
    error: {
      defaultTitle: 'Terjadi Kendala',
      icon: AlertCircle,
      accentBarClass: 'bg-gradient-to-b from-rose-500 to-rose-600',
      progressClass: 'bg-rose-600',
      iconWrapClass: 'bg-rose-50 text-rose-600 ring-rose-200/80',
    },
    warning: {
      defaultTitle: 'Perhatian',
      icon: AlertTriangle,
      accentBarClass: 'bg-gradient-to-b from-amber-400 to-amber-500',
      progressClass: 'bg-amber-500',
      iconWrapClass: 'bg-amber-50 text-amber-600 ring-amber-200/80',
    },
    info: {
      defaultTitle: 'Informasi',
      icon: Info,
      accentBarClass: 'bg-gradient-to-b from-[#072448] via-[#0D4A8C] to-[#0277BD]',
      progressClass: 'bg-[#0D4A8C]',
      iconWrapClass: 'bg-sky-50 text-[#0D4A8C] ring-sky-200/80',
    },
  };

  const durationMs = untrack(() => item.duration || 4200);
  const variant = untrack(() => TOAST_VARIANTS[item.type] || TOAST_VARIANTS.info);
  const Icon = variant.icon;

  let visible = $state(false);
  let paused = $state(false);
  let remaining = durationMs;
  let startedAt = Date.now();
  let timer;

  function triggerClose() {
    visible = false;
    setTimeout(() => dismissToast(item.id), 240);
  }

  function startTimer() {
    startedAt = Date.now();
    timer = setTimeout(triggerClose, remaining);
  }

  function pauseTimer() {
    clearTimeout(timer);
    remaining = Math.max(0, remaining - (Date.now() - startedAt));
  }

  onMount(() => {
    const frame = requestAnimationFrame(() => (visible = true));
    startTimer();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  });

  function handleEnter() {
    if (paused) return;
    paused = true;
    pauseTimer();
  }

  function handleLeave() {
    if (!paused) return;
    paused = false;
    startTimer();
  }
</script>

<div
  role={item.type === 'error' ? 'alert' : 'status'}
  aria-live={item.type === 'error' ? 'assertive' : 'polite'}
  onmouseenter={handleEnter}
  onmouseleave={handleLeave}
  class="pointer-events-auto relative overflow-hidden rounded-2xl bg-white/95 border border-slate-200/90 ring-1 ring-slate-900/5 shadow-dock pl-4 pr-3 py-3.5 transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none {visible
    ? 'translate-y-0 scale-100 opacity-100'
    : '-translate-y-2 sm:translate-y-0 sm:translate-x-6 scale-[0.97] opacity-0'}"
>
  <span class="absolute inset-y-0 left-0 w-1.5 {variant.accentBarClass}" aria-hidden="true"></span>

  <div class="flex items-start gap-3">
    <span
      class="w-8 h-8 rounded-xl ring-1 flex items-center justify-center shrink-0 mt-0.5 {variant.iconWrapClass}"
      aria-hidden="true"
    >
      <Icon class="w-[17px] h-[17px]" strokeWidth={2.1} />
    </span>

    <div class="flex-1 min-w-0">
      <p class="font-heading text-[13px] font-bold text-[#072448] leading-snug">
        {item.title || variant.defaultTitle}
      </p>
      <p class="text-[13px] text-slate-600 leading-relaxed mt-0.5 break-words">
        {item.message}
      </p>
    </div>

    <button
      type="button"
      onclick={triggerClose}
      aria-label="Tutup notifikasi"
      class="w-9 h-9 -mr-1 -mt-1 rounded-xl text-slate-400 hover:text-[#072448] hover:bg-slate-100/90 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] transition-colors flex items-center justify-center shrink-0"
    >
      <X class="w-4 h-4" />
    </button>
  </div>

  <span
    aria-hidden="true"
    class="toast-progress absolute left-0 bottom-0 h-[2.5px] w-full origin-left {variant.progressClass} opacity-65 motion-reduce:hidden"
    style="animation-duration: {durationMs}ms; animation-play-state: {paused ? 'paused' : 'running'};"
  ></span>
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