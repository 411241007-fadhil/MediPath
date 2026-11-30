<script>
  import { toastState } from '../lib/toast.svelte.js';
  import ToastItem from './ToastItem.svelte';
  import ConfirmDialog from './ConfirmDialog.svelte';
</script>

<div
  role="region"
  aria-label="Notifikasi sistem"
  class="fixed top-[calc(var(--topbar-h,4rem)+0.75rem+env(safe-area-inset-top))] left-3 right-3 sm:left-auto sm:right-5 z-[100] sm:w-full sm:max-w-[420px] max-h-[calc(100dvh-var(--topbar-h,4rem)-1.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] overflow-y-auto overscroll-contain px-1 pb-3 -mx-1 flex flex-col gap-2.5 pointer-events-none"
>
  {#each toastState.toasts as item (item.id)}
    <ToastItem {item} />
  {/each}
</div>

{#if toastState.confirmDialog}
  <ConfirmDialog dialog={toastState.confirmDialog} />
{/if}