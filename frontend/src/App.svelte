<script>
  import { auth, homeByRole } from './lib/auth.svelte.js';
  import { route, navigate } from './lib/router.svelte.js';
  import { onMount, tick, untrack } from 'svelte';
  import { toast } from './lib/toast.svelte.js';
  import ToastHost from './components/ToastHost.svelte';
  import BackToTop from './components/BackToTop.svelte';
  import Logo from './components/Logo.svelte';
  import Navbar from './components/Navbar.svelte';
  import {
    initSmoothScroll,
    destroySmoothScroll,
    scrollToHash,
    scrollToTop,
    refreshReveals,
  } from './lib/scroll.js';


  const ALL_ROLES = ['pasien', 'admin_loket', 'dokter', 'apoteker'];

  // Halaman dimuat saat dibutuhkan (code splitting): pengguna hanya mengunduh halaman perannya,
  // sehingga muat awal lebih cepat dan hemat memori di perangkat mobile.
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

  onMount(() => {
    initSmoothScroll();

    const onError = (e) => {
      if (e?.error) pageError = e.error;
    };
    window.addEventListener('error', onError);

    return () => {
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

    const t1 = setTimeout(refreshReveals, 140);
    const t2 = setTimeout(refreshReveals, 750);

    if (hash && currentPage) {
      tick().then(() => {
        if (!scrollToHash(hash)) {
          scrollToTop({ immediate: true });
        }
      });
    }

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  });

  $effect(() => {
    const load = resolved.load;
    const seq = ++loadSeq;
    Page = null;
    if (!load) return;
    load()
      .then((m) => {
        if (seq === loadSeq) Page = m.default;
      })
      .catch((err) => {
        if (seq === loadSeq) pageError = err;
      });
  });

  const showChrome = $derived(
    Boolean(auth.user) && Boolean(resolved.load) && Boolean(routes[normalizedPath]?.roles)
  );
</script>

<div class="scroll-progress" aria-hidden="true"></div>

{#if showChrome}
  <Navbar />
{/if}

<div class="app-body" data-chrome={showChrome ? 'true' : 'false'}>
  {#key normalizedPath}
    <div class="animate-page-enter">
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
      {/if}
    </div>
  {/key}
</div>

<BackToTop />
<ToastHost />