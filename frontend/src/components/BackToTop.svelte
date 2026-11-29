<!-- frontend/src/components/BackToTop.svelte -->
<script>
  import { onMount } from 'svelte';
  import { ArrowUp } from '@lucide/svelte';
  import { scrollToTop } from '../lib/scroll.js';

  let show = $state(false);
  let progressCircle = $state(null);

  const RADIUS = 21;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

  onMount(() => {
    const root = document.documentElement;
    let ticking = false;

    const update = () => {
      ticking = false;
      const y = window.scrollY;
      const nextShow = y > 640;
      if (show !== nextShow) show = nextShow;

      if (nextShow && progressCircle) {
        const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
        const pct = maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0;
        progressCircle.style.strokeDashoffset = String(CIRCUMFERENCE - pct * CIRCUMFERENCE);
      }
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  });
</script>

<button
  type="button"
  onclick={() => scrollToTop()}
  aria-label="Kembali ke atas halaman"
  title="Kembali ke atas"
  tabindex={show ? 0 : -1}
  class="group fixed right-4 sm:right-6 bottom-[calc(7.75rem+env(safe-area-inset-bottom))] lg:bottom-8 z-40 w-12 h-12 rounded-full bg-white text-[#072448] shadow-dock ring-1 ring-ink/10 flex items-center justify-center hover:bg-sky-50 hover:text-[#0D4A8C] hover:ring-[#0277BD]/45 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] focus-visible:ring-offset-2 transition-[transform,opacity,background-color,color] duration-250 ease-out motion-reduce:transition-none {show
    ? 'translate-y-0 opacity-100 scale-100'
    : 'translate-y-4 opacity-0 scale-90 pointer-events-none'}"
>
  <svg
    class="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
    viewBox="0 0 48 48"
    aria-hidden="true"
  >
    <circle
      cx="24"
      cy="24"
      r={RADIUS}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      class="text-slate-200/65"
    />
    <circle
      bind:this={progressCircle}
      cx="24"
      cy="24"
      r={RADIUS}
      fill="none"
      stroke="#0277BD"
      stroke-width="2.25"
      stroke-linecap="round"
      stroke-dasharray={CIRCUMFERENCE}
      stroke-dashoffset={CIRCUMFERENCE}
    />
  </svg>

  <ArrowUp
    class="relative z-10 w-[18px] h-[18px] transition-transform duration-200 ease-out group-hover:-translate-y-0.5"
  />
</button>