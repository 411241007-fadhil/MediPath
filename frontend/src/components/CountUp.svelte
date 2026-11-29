<script>
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  let { value = 0, duration = 650, format = false } = $props();

  const reduced =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const formatter = new Intl.NumberFormat('id-ID');

  // svelte-ignore state_referenced_locally
  const t = new Tween(0, { duration: reduced ? 0 : duration, easing: cubicOut });
  const numeric = $derived(Number.isFinite(Number(value)) && String(value).trim() !== '');

  $effect(() => {
    const next = numeric ? Number(value) : 0;
    if (t.target !== next) t.target = next;
  });

  const rendered = $derived.by(() => {
    if (!numeric) return value;
    const rounded = Math.round(t.current);
    return format ? formatter.format(rounded) : rounded;
  });
</script>

{rendered}