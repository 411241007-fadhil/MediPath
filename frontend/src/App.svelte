<script>
  import { auth, homeByRole } from './lib/auth.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { onMount, tick, untrack } from 'svelte';
  import { toast } from './lib/toast.svelte.js';
  import Logo from './components/Logo.svelte';
  import {
    initSmoothScroll,
    destroySmoothScroll,
    scrollToHash,
    scrollToTop,
    refreshReveals,
  } from './lib/scroll.js';

  const ALL_ROLES = ['pasien', 'admin_loket', 'dokter', 'apoteker'];

  const routes = {
    '/login': { load: () => import('./pages/auth/LoginPage.svelte'), roles: null },
    '/register': { load: () => import('./pages/auth/RegisterPasienPage.svelte'), roles: null },
    '/profil': { load: () => import('./pages/profil/DetailAkunPage.svelte'), roles: ALL_ROLES },
    '/pasien': { load: () => import('./pages/pasien/DashboardPasien.svelte'), roles: ['pasien'] },
    '/pasien/daftar': { load: () => import('./pages/pasien/FormDaftarBerobat.svelte'), roles: ['pasien'] },
    '/admin': { load: () => import('./pages/admin/DashboardAdmin.svelte'), roles: ['admin_loket'] },
    '/admin/antrean': { load: () => import('./pages/admin/ManajemenAntreanPage.svelte'), roles: ['admin_loket'] },
    '/admin/pasien': { load: () => import('./pages/admin/DataPasienPage.svelte'), roles: ['admin_loket'] },
    '/admin/pengguna': { load: () => import('./pages/admin/ManajemenPenggunaPage.svelte'), roles: ['admin_loket'] },
    '/dokter': { load: () => import('./pages/dokter/WorkspaceDokter.svelte'), roles: ['dokter'] },
    '/apoteker': { load: () => import('./pages/apoteker/WorkspaceApoteker.svelte'), roles: ['apoteker'] },
  };

  function normalize(path) {
    return path.length > 1 ? path.replace(/\/+$/, '') : path;
  }

  const pageCache = new Map();

  function loadRouteComponent(path, loader) {
    if (pageCache.has(path)) {
      return Promise.resolve(pageCache.get(path));
    }
    return loader().then((m) => {
      pageCache.set(path, m.default);
      return m.default;
    });
  }

  // Preload chunk tujuan akhir lebih awal (termasuk saat membuka root '/')
  if (typeof window !== 'undefined') {
    const initialPath = normalize(window.location.pathname);
    const initialEntry = routes[initialPath];

    if (!auth.user) {
      const targetAuthPath = initialPath === '/register' ? '/register' : '/login';
      loadRouteComponent(targetAuthPath, routes[targetAuthPath].load).catch(() => {});
    } else if (initialEntry?.roles?.includes(auth.user.role)) {
      loadRouteComponent(initialPath, initialEntry.load).catch(() => {});
    } else {
      const homePath = homeByRole[auth.user.role] || '/login';
      if (routes[homePath]) {
        loadRouteComponent(homePath, routes[homePath].load).catch(() => {});
      }
    }
  }

  const normalizedPath = $derived(normalize(route.pathname));
  let pageError = $state(null);

  const resolved = $derived.by(() => {
    const entry = routes[normalizedPath];
    const user = auth.user;

    if (!entry) {
      if (!user) return { redirect: '/login' };
      return { redirect: homeByRole[user.role] || '/login' };
    }
    if (entry.roles) {
      if (!user) return { redirect: '/login' };
      if (!entry.roles.includes(user.role)) {
        return {
          redirect: homeByRole[user.role] || '/login',
          unauthorized: true,
        };
      }
    }
    return { load: entry.load };
  });

  $effect(() => {
    if (resolved.redirect) {
      if (resolved.unauthorized) {
        untrack(() => {
          toast.warning(
            'Anda tidak memiliki hak akses untuk membuka halaman tersebut.',
            'Akses Ditolak'
          );
        });
      }
      navigate(resolved.redirect, { replace: true });
    }
  });

  let NavbarComp = $state.raw(null);
  let ToastHostComp = $state.raw(null);

  const showChrome = $derived(
    Boolean(auth.user) && Boolean(resolved.load) && Boolean(routes[normalizedPath]?.roles)
  );

  $effect(() => {
    if (showChrome && !NavbarComp) {
      import('./components/Navbar.svelte')
        .then((m) => {
          NavbarComp = m.default;
        })
        .catch(() => {});
    }
  });

  onMount(() => {
    const scheduleIdle =
      typeof window.requestIdleCallback === 'function'
        ? (cb) => window.requestIdleCallback(cb, { timeout: 1200 })
        : (cb) => setTimeout(cb, 300);

    const idleId = scheduleIdle(() => {
      initSmoothScroll();
      import('./components/ToastHost.svelte')
        .then((m) => {
          ToastHostComp = m.default;
        })
        .catch(() => {});
    });

    const onError = (e) => {
      if (e?.error) pageError = e.error;
    };
    window.addEventListener('error', onError);

    return () => {
      if (typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(idleId);
      } else {
        clearTimeout(idleId);
      }
      window.removeEventListener('error', onError);
      destroySmoothScroll();
    };
  });

  let Page = $state.raw(null);
  let loadSeq = 0;

  $effect(() => {
    normalizedPath;
    pageError = null;
    if (!route.hash) {
      scrollToTop({ immediate: true });
    }
  });

  $effect(() => {
    normalizedPath;
    const currentPage = Page;
    const hash = route.hash;

    const t1 = setTimeout(refreshReveals, 350);

    if (hash && currentPage) {
      tick().then(() => {
        if (!scrollToHash(hash)) {
          scrollToTop({ immediate: true });
        }
      });
    }

    return () => {
      clearTimeout(t1);
    };
  });

  $effect(() => {
    const load = resolved.load;
    const path = normalizedPath;
    const seq = ++loadSeq;

    if (!load) {
      Page = null;
      return;
    }

    if (pageCache.has(path)) {
      Page = pageCache.get(path);
      return;
    }

    Page = null;
    loadRouteComponent(path, load)
      .then((comp) => {
        if (seq === loadSeq) Page = comp;
      })
      .catch((err) => {
        if (seq === loadSeq) pageError = err;
      });
  });
</script>

<div class="scroll-progress" aria-hidden="true"></div>

{#if showChrome && NavbarComp}
  <NavbarComp />
{/if}

<div class="app-body" data-chrome={showChrome ? 'true' : 'false'}>
  {#if pageError}
    <div class="min-h-screen bg-clinical-grid flex items-center justify-center p-4">
      <div class="bg-white border border-line rounded-2xl p-7 sm:p-9 max-w-md w-full space-y-5">
        <Logo size={36} />
        <div class="space-y-2">
          <h2 class="font-heading text-xl font-bold text-ink">Halaman gagal dimuat</h2>
          <p class="text-sm text-muted leading-relaxed">
            {pageError?.message || 'Halaman mengalami kendala saat dimuat.'}
          </p>
        </div>
        <div class="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onclick={() => window.location.reload()}
            class="min-h-[46px] px-5 rounded-lg bg-tealMed hover:bg-tealMed-hover text-white text-sm font-semibold"
          >
            Muat ulang halaman
          </button>
          <button
            type="button"
            onclick={() => (window.location.href = '/')}
            class="min-h-[46px] px-5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold"
          >
            Kembali ke beranda
          </button>
        </div>
      </div>
    </div>
  {:else if Page}
    <Page />
  {:else}
    <div class="min-h-screen bg-clinical-grid flex items-center justify-center p-4">
      <div class="flex flex-col items-center gap-3 text-center">
        <Logo size={38} />
        <p class="text-xs font-medium text-muted animate-pulse">Memuat MediPath...</p>
      </div>
    </div>
  {/if}
</div>

{#if ToastHostComp}
  <ToastHostComp />
{/if}