import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileModule } from 'svelte/compiler';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const libDir = path.resolve(__dirname, '../src/lib');

function setGlobal(key, value) {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

function buatStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

function siapkanBrowserMock(initialPath = '/pasien') {
  const winListeners = new Map();
  const docListeners = new Map();
  const sessionStorage = buatStorage();

  const win = {
    location: {
      pathname: initialPath,
      search: '',
      hash: '',
    },
    history: {
      pushState(_state, _title, url) {
        const parsed = new URL(String(url), 'http://localhost:5173');
        win.location.pathname = parsed.pathname;
        win.location.search = parsed.search;
        win.location.hash = parsed.hash;
      },
      replaceState(_state, _title, url) {
        const parsed = new URL(String(url), 'http://localhost:5173');
        win.location.pathname = parsed.pathname;
        win.location.search = parsed.search;
        win.location.hash = parsed.hash;
      },
    },
    matchMedia(query) {
      return {
        matches: query.includes('prefers-reduced-motion'),
        media: query,
      };
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    dispatchEvent(type, event = {}) {
      for (const fn of [...(winListeners.get(type) || [])]) fn(event);
    },
  };

  const doc = {
    hidden: false,
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchVisibilityChange(hidden) {
      doc.hidden = hidden;
      for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn();
    },
  };

  setGlobal('window', win);
  setGlobal('document', doc);
  setGlobal('sessionStorage', sessionStorage);

  return { win, doc, sessionStorage };
}

async function importSvelteModule(filename) {
  const fullPath = path.join(libDir, filename);
  const source = fs.readFileSync(fullPath, 'utf8');
  const compiled = compileModule(source, {
    filename: fullPath,
    generate: 'client',
  });
  const runnableCode = compiled.js.code
    .replace(
      /^import\s+\*\s+as\s+\$\s+from\s+['"]svelte\/internal\/client['"];?/m,
      'const $ = { proxy: (v) => v, state: (v) => v, get: (v) => v, set: (_s, v) => v };'
    )
    .replace(
      /^import\s+\{\s*tick\s*\}\s+from\s+['"]svelte['"];?/m,
      'const tick = () => Promise.resolve();'
    );
  const encoded = Buffer.from(runnableCode, 'utf8').toString('base64');
  return import(`data:text/javascript;base64,${encoded}`);
}

// Replikasi aturan akses rute dari frontend/src/App.svelte (baris 20-69)
const ALL_ROLES = ['pasien', 'admin_loket', 'dokter', 'apoteker'];
const ROUTE_ROLES = {
  '/login': null,
  '/register': null,
  '/profil': ALL_ROLES,
  '/pasien': ['pasien'],
  '/pasien/daftar': ['pasien'],
  '/admin': ['admin_loket'],
  '/admin/antrean': ['admin_loket'],
  '/admin/pasien': ['admin_loket'],
  '/admin/pengguna': ['admin_loket'],
  '/dokter': ['dokter'],
  '/apoteker': ['apoteker'],
};

function jalankanGuardRute({ pathname, auth, homeByRole, toast, navigate }) {
  const normalizedPath = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const hasEntry = Object.prototype.hasOwnProperty.call(ROUTE_ROLES, normalizedPath);
  const allowedRoles = ROUTE_ROLES[normalizedPath];
  const user = auth.user;

  if (!hasEntry) {
    const target = !user ? '/login' : homeByRole[user.role] || '/login';
    navigate(target, { replace: true });
    return { allowed: false, redirect: target, unauthorized: false };
  }

  if (allowedRoles) {
    if (!user) {
      navigate('/login', { replace: true });
      return { allowed: false, redirect: '/login', unauthorized: false };
    }
    if (!allowedRoles.includes(user.role)) {
      const target = homeByRole[user.role] || '/login';
      toast.warning(
        'Anda tidak memiliki hak akses untuk membuka halaman tersebut.',
        'Akses Ditolak'
      );
      navigate(target, { replace: true });
      return { allowed: false, redirect: target, unauthorized: true };
    }
  }

  return { allowed: true, redirect: null, unauthorized: false };
}

describe('Pencocokan Bab 5 — TC-07 (RBAC Route Guard) & TC-03 (Polling Antrean Klien)', () => {
  let stopPolling = null;

  beforeEach(() => {
    siapkanBrowserMock('/pasien');
  });

  afterEach(() => {
    if (stopPolling) {
      stopPolling();
      stopPolling = null;
    }
  });

  it('TC-07: menolak akses akun pasien ke /dokter dengan notifikasi Akses Ditolak dan mengalihkan ke /pasien', async () => {
    const { auth, loginUser, logoutUser, homeByRole } = await importSvelteModule('auth.svelte.js');
    const { route, navigate } = await importSvelteModule('router.svelte.js');
    const { toast, toastState, dismissToast } = await importSvelteModule('toast.svelte.js');

    for (const t of [...toastState.toasts]) dismissToast(t.id);
    logoutUser();

    // Prasyarat TC-07: Login sebagai pasien
    loginUser('jwt-pasien-demo', {
      id_pengguna: 12,
      role: 'pasien',
      nama_lengkap: 'Zikry Muliyana',
      is_verified: 1,
    });
    assert.equal(auth.user.role, 'pasien');

    // Langkah Uji TC-07: Alamat halaman dokter (/dokter) dibuka manual lewat peramban
    navigate('/dokter');
    assert.equal(route.pathname, '/dokter');

    const hasil = jalankanGuardRute({
      pathname: route.pathname,
      auth,
      homeByRole,
      toast,
      navigate,
    });

    // Expected Result TC-07: Akses ditolak dengan pesan tidak memiliki hak akses dan dialihkan ke /pasien
    assert.equal(hasil.allowed, false);
    assert.equal(hasil.unauthorized, true);
    assert.equal(hasil.redirect, '/pasien');
    assert.equal(route.pathname, '/pasien');
    assert.equal(toastState.toasts.length, 1);
    assert.equal(toastState.toasts[0].type, 'warning');
    assert.equal(toastState.toasts[0].title, 'Akses Ditolak');
    assert.equal(
      toastState.toasts[0].message,
      'Anda tidak memiliki hak akses untuk membuka halaman tersebut.'
    );
  });

  it('TC-07 (kontrol peran sah): mengizinkan akun dokter mengakses /dokter tanpa pengalihan', async () => {
    const { auth, loginUser, logoutUser, homeByRole } = await importSvelteModule('auth.svelte.js');
    const { route, navigate } = await importSvelteModule('router.svelte.js');
    const { toast, toastState, dismissToast } = await importSvelteModule('toast.svelte.js');

    for (const t of [...toastState.toasts]) dismissToast(t.id);
    logoutUser();

    loginUser('jwt-dokter-demo', {
      id_pengguna: 5,
      role: 'dokter',
      nama_lengkap: 'dr. Liska Suspeni',
      poli: 'Poli Umum',
    });

    navigate('/dokter');
    const hasil = jalankanGuardRute({
      pathname: route.pathname,
      auth,
      homeByRole,
      toast,
      navigate,
    });

    assert.equal(hasil.allowed, true);
    assert.equal(hasil.redirect, null);
    assert.equal(route.pathname, '/dokter');
    assert.equal(toastState.toasts.length, 0);
  });

  it('TC-03 (polling klien): memperbarui jumlah antrean di depan dan memicu status giliran mendekat saat admin memanggil', async () => {
    const { doc } = siapkanBrowserMock('/pasien');
    const { mulaiPolling } = await import('../src/lib/polling.js');

    // Prasyarat TC-03: Pasien punya antrean berjalan A-003 dengan 2 antrean di depan
    let serverSnapshot = {
      no_antrean: 'A-003',
      poli: 'Poli Umum',
      status: 'Menunggu',
      antrean_di_depan: 2,
    };

    let statePasien = { ...serverSnapshot };
    let notifikasiGiliranMendekat = false;

    const segarkanAntrean = async () => {
      statePasien = { ...serverSnapshot };
      if (statePasien.status === 'Dipanggil' || statePasien.antrean_di_depan <= 1) {
        notifikasiGiliranMendekat = true;
      }
    };

    await segarkanAntrean();
    assert.equal(statePasien.antrean_di_depan, 2);
    assert.equal(notifikasiGiliranMendekat, false);

    stopPolling = mulaiPolling(segarkanAntrean, 40);

    // Simulasikan Admin Loket menekan tombol Panggil pada A-003
    serverSnapshot = {
      no_antrean: 'A-003',
      poli: 'Poli Umum',
      status: 'Dipanggil',
      antrean_di_depan: 0,
    };

    await new Promise((r) => setTimeout(r, 70));

    assert.equal(statePasien.status, 'Dipanggil');
    assert.equal(statePasien.antrean_di_depan, 0);
    assert.equal(notifikasiGiliranMendekat, true);

    // Saat tab disembunyikan, polling tidak menembak request baru
    let jumlahFetch = 0;
    stopPolling();
    stopPolling = mulaiPolling(async () => {
      jumlahFetch += 1;
    }, 30);

    doc.dispatchVisibilityChange(true);
    await new Promise((r) => setTimeout(r, 75));
    assert.equal(jumlahFetch, 0);

    // Saat tab kembali dibuka, segera menyegarkan data sekali
    doc.dispatchVisibilityChange(false);
    await new Promise((r) => setTimeout(r, 15));
    assert.ok(jumlahFetch >= 1);
  });
});