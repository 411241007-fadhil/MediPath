<script>
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  let { value = 0, duration = 650, format = false } = $props();

  const formatter = new Intl.NumberFormat('id-ID');
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // svelte-ignore state_referenced_locally
  const t = new Tween(0, { duration: reduced ? 0 : duration, easing: cubicOut });
  const numeric = $derived(
    value !== null &&
      typeof value !== 'boolean' &&
      String(value).trim() !== '' &&
      Number.isFinite(Number(value))
  );

  $effect(() => {
    const next = numeric ? Number(value) : 0;
    if (t.target !== next) {
      if (reduced) {
        t.set(next, { duration: 0 });
      } else {
        t.target = next;
      }
    }
  });

  const rendered = $derived.by(() => {
    if (!numeric) return value;
    const rounded = Math.round(t.current);
    return format ? formatter.format(rounded) : rounded;
  });
</script>

{rendered}