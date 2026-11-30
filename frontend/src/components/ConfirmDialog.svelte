<script>
  import { onMount } from 'svelte';
  import { kunciGulir } from '../lib/modal.js';
  import { AlertTriangle, CheckCircle2 } from '@lucide/svelte';
  import { resolveConfirm } from '../lib/toast.svelte.js';

  let { dialog } = $props();

  let visible = $state(false);
  let panelEl = $state(null);
  let closing = false;
  let closeTimer;
  const isDanger = $derived(dialog?.variant === 'danger');

  function handleChoice(result) {
    if (closing) return;
    closing = true;
    visible = false;
    closeTimer = setTimeout(() => resolveConfirm(result), 180);
  }

  function autofocus(node) {
    node.focus({ preventScroll: true });
  }

  onMount(() => {
    if (!dialog) return;

    const bukaKunci = kunciGulir();
    const previouslyFocused = document.activeElement;

    const frame = requestAnimationFrame(() => (visible = true));

    const onKey = (e) => {
      if (e.key === 'Escape') {
        handleChoice(false);
        return;
      }
      if (e.key === 'Tab' && panelEl) {
        const items = panelEl.querySelectorAll('button:not([disabled])');
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (!panelEl.contains(document.activeElement)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(closeTimer);
      window.removeEventListener('keydown', onKey);
      bukaKunci();
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
    };
  });
</script>

{#if dialog}
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="medipath-confirm-title"
    aria-describedby="medipath-confirm-desc"
    class="fixed inset-0 z-[110] flex items-end sm:items-center justify-center sm:p-4"
  >
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div
      onclick={() => handleChoice(false)}
      class="fixed inset-0 bg-ink/55 transition-opacity duration-200 motion-reduce:transition-none {visible
        ? 'opacity-100'
        : 'opacity-0'}"
    ></div>

    <div
      bind:this={panelEl}
      class="relative z-10 w-full sm:max-w-md bg-white ring-1 ring-ink/10 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-card-hover transition-[transform,opacity] duration-250 ease-out motion-reduce:transition-none {visible
        ? 'translate-y-0 scale-100 opacity-100'
        : 'translate-y-6 sm:translate-y-3 sm:scale-95 opacity-0'}"
    >
      <div
        class="h-1.5 w-full {isDanger
          ? 'bg-gradient-to-r from-rose-500 via-rose-600 to-amber-500'
          : 'bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD]'}"
        aria-hidden="true"
      ></div>

      <div class="p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6">
        <span
          class="sm:hidden block w-10 h-1 rounded-full bg-slate-300 mx-auto -mt-2 mb-4"
          aria-hidden="true"
        ></span>

        <div class="flex items-start gap-4">
          <span
            class="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ring-1 {isDanger
              ? 'bg-rose-50 text-rose-600 ring-rose-200/80'
              : 'bg-sky-50 text-[#0D4A8C] ring-sky-200/80'}"
          >
            {#if isDanger}
              <AlertTriangle class="w-5 h-5" />
            {:else}
              <CheckCircle2 class="w-5 h-5" />
            {/if}
          </span>

          <div class="space-y-1.5 flex-1 min-w-0">
            <h3
              id="medipath-confirm-title"
              class="font-heading text-lg font-bold text-[#072448] leading-snug"
            >
              {dialog?.title || 'Konfirmasi tindakan'}
            </h3>
            <p id="medipath-confirm-desc" class="text-sm text-slate-600 leading-relaxed">
              {dialog?.message}
            </p>
          </div>
        </div>

        <div class="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
          <button
            type="button"
            onclick={() => handleChoice(false)}
            class="min-h-[48px] px-5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] text-sm font-semibold text-slate-700 transition-colors"
          >
            {dialog?.cancelText || 'Batal'}
          </button>
          <button
            type="button"
            use:autofocus
            onclick={() => handleChoice(true)}
            class="min-h-[48px] px-5 rounded-xl text-white text-sm font-semibold shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 transition-[transform,opacity,background-color] {isDanger
              ? 'bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-600'
              : 'bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] focus-visible:ring-[#0D4A8C]'}"
          >
            {dialog?.confirmText || 'Ya, lanjutkan'}
          </button>
        </div>
      </div>
    </div>
  </div>
{/if}