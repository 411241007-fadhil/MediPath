<script>
  import { Inbox } from '@lucide/svelte';

  export let title = 'Belum ada data';
  export let desc = '';
  export let icon = Inbox;
  export let compact = false;
</script>

<div class="empty-state" class:!py-6={compact}>
  <span
    class="empty-icon !bg-gradient-to-br !from-sky-50 !via-blue-50 !to-sky-100/80 !text-[#0D4A8C] border border-sky-200/90 shadow-2xs"
  >
    <svelte:component this={icon} class="w-6 h-6" strokeWidth={1.9} />
  </span>
  <p class="font-heading font-bold text-base text-[#072448] mt-1">{title}</p>
  {#if desc}<p class="max-w-sm leading-relaxed text-slate-600">{desc}</p>{/if}
  {#if $$slots.default}
    <div class="mt-2 flex flex-wrap items-center justify-center gap-2">
      <slot />
    </div>
  {/if}
</div>