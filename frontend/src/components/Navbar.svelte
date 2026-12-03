<!-- frontend/src/components/Navbar.svelte -->
<script>
  import {
    LogOut,
    Home,
    Lock,
    LayoutDashboard,
    ListOrdered,
    Users,
    ShieldCheck,
    Stethoscope,
    Pill,
    User,
    Plus,
    Clock,
    ListChecks,
    ChevronDown,
  } from '@lucide/svelte';
  import { tick } from 'svelte';
  import Logo from './Logo.svelte';
  import { auth, logoutUser, homeByRole } from '../lib/auth.svelte.js';
  import { inisialDari } from '../lib/format.js';
  import { toast } from '../lib/toast.svelte.js';
  import { navigate, isActivePath, link } from '../lib/router.svelte.js';

  const roleLabels = {
    pasien: 'Pasien',
    admin_loket: 'Admin Loket',
    dokter: 'Dokter Pemeriksa',
    apoteker: 'Apoteker Farmasi',
  };

  const alurLoketSteps = [
    'Verifikasi akun dan terbitkan antrean',
    'Panggil pasien ke ruang poli',
    'Pantau status pemeriksaan dokter',
  ];

  const user = $derived(auth.user);
  const role = $derived(user?.role);
  const namaLengkap = $derived(user?.nama_lengkap);
  const poli = $derived(user?.poli);

  const desktopQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)')
      : null;

  let isDesktop = $state(Boolean(desktopQuery?.matches));
  let navListEl = $state(null);
  let pill = $state({ x: 0, w: 0, ready: false });
  let alurOpen = $state(false);
  let pillRaf = 0;

  $effect(() => {
    if (!desktopQuery) return;
    isDesktop = desktopQuery.matches;
    const onChange = (e) => {
      isDesktop = e.matches;
      if (!e.matches) {
        alurOpen = false;
        pill = { x: 0, w: 0, ready: false };
      }
    };
    desktopQuery.addEventListener('change', onChange);
    return () => desktopQuery.removeEventListener('change', onChange);
  });

  function handleLogout() {
    alurOpen = false;
    logoutUser();
    navigate('/login', { replace: true });
  }

  const isUnverifiedPasien = $derived(
    role === 'pasien' && user?.is_verified !== undefined && Number(user.is_verified) === 0
  );

  const initials = $derived(inisialDari(namaLengkap, 'U'));
  const homePath = $derived(homeByRole[role] || '/');

  function blockedDaftar() {
    toast.warning(
      'Akun Anda belum diverifikasi oleh Admin Loket. Pendaftaran berobat dibuka setelah identitas KTP/NIK diverifikasi.',
      'Akun Menunggu Verifikasi'
    );
  }

  const items = $derived.by(() => {
    switch (role) {
      case 'pasien':
        return [
          { to: '/pasien', end: true, label: 'Beranda', short: 'Beranda', icon: Home },
          {
            to: '/pasien/daftar',
            end: false,
            label: 'Daftar Berobat',
            short: 'Daftar',
            icon: isUnverifiedPasien ? Lock : Plus,
            locked: isUnverifiedPasien,
          },
          { to: '/profil', end: false, label: 'Akun Saya', short: 'Akun', icon: User },
        ];
      case 'admin_loket':
        return [
          { to: '/admin', end: true, label: 'Ringkasan Loket', short: 'Ringkasan', icon: LayoutDashboard },
          { to: '/admin/antrean', end: false, label: 'Manajemen Antrean', short: 'Antrean', icon: ListOrdered },
          { to: '/admin/pasien', end: false, label: 'Data Pasien', short: 'Pasien', icon: Users },
          { to: '/admin/pengguna', end: false, label: 'Peran dan Verifikasi', short: 'Peran', icon: ShieldCheck },
          { to: '/profil', end: false, label: 'Profil Saya', short: 'Profil', icon: User },
        ];
      case 'dokter':
        return [
          { to: '/dokter', end: true, label: 'Ruang Periksa', short: 'Periksa', icon: Stethoscope },
          { to: '/profil', end: false, label: 'Profil Saya', short: 'Profil', icon: User },
        ];
      case 'apoteker':
        return [
          { to: '/apoteker', end: true, label: 'Farmasi', short: 'Farmasi', icon: Pill },
          { to: '/profil', end: false, label: 'Profil Saya', short: 'Profil', icon: User },
        ];
      default:
        return [];
    }
  });

  const activeIndex = $derived(items.findIndex((it) => !it.locked && isActivePath(it.to, it.end)));

  function scheduleMeasurePill() {
    if (pillRaf) cancelAnimationFrame(pillRaf);
    pillRaf = requestAnimationFrame(() => {
      pillRaf = 0;
      if (!isDesktop || !navListEl || activeIndex < 0) {
        if (pill.ready) pill = { ...pill, ready: false };
        return;
      }
      const candidate = navListEl.children[activeIndex + 1];
      const el = candidate?.hasAttribute('data-nav-item')
        ? candidate
        : navListEl.querySelectorAll('[data-nav-item]')[activeIndex];
      if (!el) return;
      const nextX = el.offsetLeft;
      const nextW = el.offsetWidth;
      if (pill.x !== nextX || pill.w !== nextW || !pill.ready) {
        pill = { x: nextX, w: nextW, ready: true };
      }
    });
  }

  $effect(() => {
    if (!isDesktop) return;
    void activeIndex;
    void items;
    tick().then(scheduleMeasurePill);
  });

  $effect(() => {
    if (!isDesktop || !navListEl) return;
    let active = true;
    const ro = new ResizeObserver(scheduleMeasurePill);
    ro.observe(navListEl);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (active) scheduleMeasurePill();
      });
    }
    return () => {
      active = false;
      ro.disconnect();
      if (pillRaf) {
        cancelAnimationFrame(pillRaf);
        pillRaf = 0;
      }
    };
  });

  function hasHorizontalScrollParent(target) {
    let el = target instanceof Element ? target : null;
    while (el && el !== document.body) {
      if (el.scrollWidth > el.clientWidth + 4) {
        const overflowX = window.getComputedStyle(el).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') return true;
      }
      el = el.parentElement;
    }
    return false;
  }

  // Gestur swipe horizontal mobile/tablet untuk berpindah halaman pada dok bawah
  $effect(() => {
    if (isDesktop || !role || items.length <= 1) return;

    let startX = null;
    let startY = 0;
    let startTime = 0;
    let listenersAttached = false;

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) {
        startX = null;
        return;
      }

      const t = e.touches[0];
      if (!t || t.clientX < 24 || t.clientX > window.innerWidth - 24) {
        startX = null;
        return;
      }

      const target = e.target;
      if (
        target instanceof Element &&
        (target.closest(
          'input, textarea, select, [contenteditable="true"], [role="dialog"], [role="alert"], [role="status"], [data-no-swipe]'
        ) ||
          hasHorizontalScrollParent(target))
      ) {
        startX = null;
        return;
      }

      startX = t.clientX;
      startY = t.clientY;
      startTime = Date.now();
    };

    const onTouchEnd = (e) => {
      if (startX === null) return;
      const t = e.changedTouches?.[0];
      const originX = startX;
      startX = null;
      if (!t || activeIndex < 0) return;

      const dx = t.clientX - originX;
      const dy = t.clientY - startY;
      const elapsed = Date.now() - startTime;

      if (elapsed > 550 || Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.75) {
        return;
      }

      const nextIdx = dx < 0 ? activeIndex + 1 : activeIndex - 1;
      const targetItem = items[nextIdx];
      if (!targetItem) return;

      if (targetItem.locked) {
        blockedDaftar();
        return;
      }

      navigate(targetItem.to);
      window.scrollTo(0, 0);
    };

    const onTouchCancel = () => {
      startX = null;
    };

    const attachTimer = setTimeout(() => {
      listenersAttached = true;
      window.addEventListener('touchstart', onTouchStart, { passive: true });
      window.addEventListener('touchend', onTouchEnd, { passive: true });
      window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    }, 450);

    return () => {
      clearTimeout(attachTimer);
      if (listenersAttached) {
        window.removeEventListener('touchstart', onTouchStart);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchcancel', onTouchCancel);
      }
    };
  });

  // Listener global hanya dipasang saat popover alur loket terbuka
  $effect(() => {
    if (!alurOpen) return;
    const onKey = (e) => {
      if (e.key === 'Escape') alurOpen = false;
    };
    const onClick = (e) => {
      if (e.target instanceof Element && !e.target.closest('[data-alur]')) {
        alurOpen = false;
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  });

  const currentLabel = $derived(
    activeIndex >= 0 ? items[activeIndex].label : roleLabels[role] || 'MediPath'
  );
</script>

<a
  href="#konten-utama"
  class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-[#072448] focus:text-white focus:text-sm focus:font-semibold"
>
  Lewati ke konten utama
</a>

{#if user}
  {#if isDesktop}
    <!-- ===== Navigasi atas (desktop dan tablet landscape) ===== -->
    <header class="app-nav sticky top-0 z-40 h-[var(--topbar-h)]">
      <div class="h-full max-w-7xl mx-auto px-6 flex items-center justify-between gap-4">
        <a
          href={homePath}
          use:link
          aria-label="MediPath, ke beranda"
          class="nav-island flex items-center gap-3 h-14 pl-2 pr-5 rounded-full group shrink-0"
        >
          <span class="block transition-transform duration-300 ease-spring group-hover:-rotate-[6deg] group-hover:scale-105">
            <Logo size={38} />
          </span>
          <span class="min-w-0 leading-none">
            <span class="block font-heading font-extrabold text-[1.15rem] tracking-tight text-[#072448]">MediPath</span>
            <span class="hidden xl:block text-[11px] font-medium text-slate-500 mt-1">Puskesmas Jatirangga</span>
          </span>
        </a>

        <nav aria-label="Menu utama" class="nav-island rounded-full p-1.5 min-w-0">
          <ul bind:this={navListEl} class="relative flex items-center gap-0.5">
            <li
              aria-hidden="true"
              class="nav-pill"
              style="--x: {pill.x}px; --w: {pill.w}px; opacity: {pill.ready ? 1 : 0};"
            ></li>
            {#each items as item (item.to)}
              {@const Icon = item.icon}
              <li data-nav-item>
                {#if item.locked}
                  <button
                    type="button"
                    onclick={blockedDaftar}
                    class="nav-link"
                    title={item.label}
                    aria-label="{item.label} (terkunci, menunggu verifikasi)"
                  >
                    <Icon class="w-[18px] h-[18px] shrink-0 text-amber-600" aria-hidden="true" />
                    <span class="2xl:hidden">{item.short}</span>
                    <span class="hidden 2xl:inline">{item.label}</span>
                    <span class="hidden 2xl:inline text-[11px] font-bold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5">Terkunci</span>
                  </button>
                {:else}
                  <a
                    href={item.to}
                    use:link
                    aria-current={isActivePath(item.to, item.end) ? 'page' : undefined}
                    class="nav-link"
                  >
                    <Icon class="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span class="2xl:hidden">{item.short}</span>
                    <span class="hidden 2xl:inline">{item.label}</span>
                  </a>
                {/if}
              </li>
            {/each}
          </ul>
        </nav>

        <div class="nav-island flex items-center gap-1.5 h-14 pl-2 pr-2 rounded-full shrink-0">
          {#if role === 'admin_loket'}
            <div class="relative" data-alur>
              <button
                type="button"
                onclick={() => (alurOpen = !alurOpen)}
                aria-expanded={alurOpen}
                aria-haspopup="true"
                class="h-11 px-3 rounded-full inline-flex items-center gap-1.5 text-[13px] font-semibold text-slate-600 hover:text-[#0D4A8C] hover:bg-sky-50/90 transition-colors"
              >
                <ListChecks class="w-4 h-4 text-[#0D4A8C]" aria-hidden="true" />
                <span class="hidden 2xl:inline">Alur</span>
                <ChevronDown
                  aria-hidden="true"
                  class="w-3.5 h-3.5 transition-transform duration-200 {alurOpen ? 'rotate-180' : ''}"
                />
              </button>
              {#if alurOpen}
                <div
                  class="absolute right-0 top-[calc(100%+0.75rem)] w-72 rounded-2xl bg-white border border-slate-200/90 ring-1 ring-ink/10 shadow-dock p-4 animate-popover"
                >
                  <p class="pb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-[#0D4A8C]">Alur pelayanan loket</p>
                  <ol class="space-y-3 text-[13px] text-slate-700 leading-snug">
                    {#each alurLoketSteps as step, i (step)}
                      <li class="flex items-start gap-3">
                        <span class="w-5 h-5 rounded-full bg-gradient-to-br from-[#072448] to-[#0D4A8C] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                        <span>{step}</span>
                      </li>
                    {/each}
                  </ol>
                </div>
              {/if}
            </div>
          {/if}

          <span
            class="hidden 2xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-sky-50/90 border border-sky-200/80 text-xs text-[#072448] font-medium"
          >
            <Clock class="w-3.5 h-3.5 text-[#0D4A8C]" aria-hidden="true" />
            <span class="font-mono font-bold tabular-nums">07.30–14.30</span>
          </span>

          <a
            href="/profil"
            use:link
            title={namaLengkap}
            aria-label="Detail akun {namaLengkap || 'Pengguna'}"
            class="group flex items-center gap-2.5 h-11 pl-1 pr-3 rounded-full hover:bg-sky-50/80 transition-colors"
          >
            <span
              class="w-8 h-8 rounded-full bg-gradient-to-br from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white font-heading font-extrabold text-xs ring-2 ring-white shadow-xs flex items-center justify-center shrink-0 transition-transform duration-200 ease-spring group-hover:scale-105"
            >
              {initials}
            </span>
            <span class="hidden xl:block min-w-0 text-left leading-tight max-w-[16rem]">
              <span class="block text-[13px] font-bold text-[#072448] truncate">{namaLengkap}</span>
              <span class="block text-[11px] text-slate-500 truncate">
                {roleLabels[role]}{poli ? `, ${poli}` : ''}
              </span>
            </span>
          </a>

          <button
            type="button"
            onclick={handleLogout}
            aria-label="Keluar dari akun"
            title="Keluar"
            class="w-11 h-11 shrink-0 rounded-full text-slate-500 hover:text-rose-600 hover:bg-rose-50 active:scale-95 flex items-center justify-center transition-colors"
          >
            <LogOut class="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  {:else}
    <!-- ===== Bilah atas: ponsel dan tablet portrait ===== -->
    <header class="app-topbar sticky top-0 z-30 h-[var(--topbar-h)] contain-layout">
      <div class="h-full px-4 flex items-center justify-between gap-3">
        <a href={homePath} use:link aria-label="MediPath, ke beranda" class="flex items-center gap-3 min-w-0">
          <Logo size={36} />
          <span class="min-w-0 leading-none">
            <span class="block text-[11px] font-bold uppercase tracking-[0.16em] text-[#0D4A8C]">MediPath</span>
            <span class="block font-heading font-bold text-base text-[#072448] truncate mt-1">{currentLabel}</span>
          </span>
        </a>

        <div class="flex items-center gap-1.5">
          <a
            href="/profil"
            use:link
            aria-label="Detail akun {namaLengkap || 'Pengguna'}"
            class="w-11 h-11 rounded-full bg-gradient-to-br from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white font-heading font-extrabold text-xs ring-2 ring-white flex items-center justify-center shadow-xs"
          >
            {initials}
          </a>
          <button
            type="button"
            onclick={handleLogout}
            aria-label="Keluar dari akun"
            class="w-11 h-11 rounded-full text-slate-500 hover:text-rose-600 hover:bg-rose-50 active:scale-95 flex items-center justify-center transition-colors"
          >
            <LogOut class="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>

    <!-- ===== Dok bawah: ponsel dan tablet ===== -->
    {#if items.length > 1}
      <nav
        aria-label="Menu cepat"
        class="fixed z-40 inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] mx-auto max-w-md contain-layout"
      >
        <ul
          class="dock relative grid p-1.5 rounded-[1.6rem]"
          style="grid-template-columns: repeat({items.length}, minmax(0, 1fr));"
        >
          <li
            aria-hidden="true"
            class="dock-pill absolute top-1.5 bottom-1.5 left-1.5 rounded-[1.2rem] motion-reduce:!transition-none"
            style="width: calc((100% - 0.75rem) / {items.length}); transform: translate3d({Math.max(activeIndex, 0) * 100}%, 0, 0); opacity: {activeIndex >= 0 ? 1 : 0}; transition: transform 0.4s cubic-bezier(0.34, 1.3, 0.64, 1), opacity 0.2s ease;"
          ></li>

          {#each items as item, i (item.to)}
            {@const Icon = item.icon}
            <li class="min-w-0">
              {#if item.locked}
                <button
                  type="button"
                  onclick={blockedDaftar}
                  aria-label="{item.label} (terkunci, menunggu verifikasi)"
                  class="dock-item w-full !text-amber-600"
                >
                  <Icon class="w-5 h-5" aria-hidden="true" />
                  <span>{item.short}</span>
                </button>
              {:else}
                <a
                  href={item.to}
                  use:link
                  aria-current={i === activeIndex ? 'page' : undefined}
                  class="dock-item w-full"
                >
                  <Icon class="w-5 h-5" aria-hidden="true" />
                  <span>{item.short}</span>
                </a>
              {/if}
            </li>
          {/each}
        </ul>
      </nav>
    {/if}
  {/if}
{/if}