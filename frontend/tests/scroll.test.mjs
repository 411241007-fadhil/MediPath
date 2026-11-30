import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';

function setGlobal(key, value) {
  Object.defineProperty(globalThis, key, {
    value,
    configurable: true,
    writable: true,
  });
}

function buatLingkunganDom({
  scrollBehaviorSupport = true,
  reducedMotion = false,
  scrollbarGutterSupport = true,
  userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
  platform = 'Win32',
  maxTouchPoints = 0,
  scrollHeight = 2400,
  innerHeight = 800,
  innerWidth = 1280,
  clientWidth = 1265,
  scrollPaddingTop = '96px',
} = {}) {
  const listeners = new Map();
  const docListeners = new Map();
  const elementsById = new Map();
  const classSet = new Set();

  let rafId = 0;
  const rafQueue = new Map();

  const rootStyle = {
    overflow: '',
    scrollBehavior: '',
    setProperty() {},
  };
  if (scrollBehaviorSupport) {
    rootStyle.scrollBehavior = '';
  } else {
    delete rootStyle.scrollBehavior;
  }

  const documentElement = {
    style: rootStyle,
    dataset: {},
    scrollHeight,
    clientWidth,
  };

  const body = {
    style: {
      overflow: '',
      paddingRight: '',
      position: '',
      top: '',
      left: '',
      right: '',
      width: '',
    },
    classList: {
      add: (c) => classSet.add(c),
      remove: (c) => classSet.delete(c),
      contains: (c) => classSet.has(c),
    },
  };

  const scrollCalls = [];
  const win = {
    scrollY: 0,
    scrollX: 0,
    innerHeight,
    innerWidth,
    location: {
      pathname: '/pasien',
      search: '',
      hash: '',
    },
    history: {
      pushState(_state, _title, url) {
        const idx = String(url).indexOf('#');
        win.location.hash = idx >= 0 ? String(url).slice(idx) : '';
      },
    },
    scrollTo(arg1, arg2) {
      if (typeof arg1 === 'object' && arg1 !== null) {
        scrollCalls.push({
          x: arg1.left ?? 0,
          y: arg1.top ?? 0,
          behavior: arg1.behavior ?? 'auto',
          observedScrollBehavior: documentElement.style.scrollBehavior,
        });
        win.scrollX = arg1.left ?? 0;
        win.scrollY = arg1.top ?? 0;
      } else {
        scrollCalls.push({
          x: arg1 ?? 0,
          y: arg2 ?? 0,
          behavior: 'positional',
          observedScrollBehavior: documentElement.style.scrollBehavior,
        });
        win.scrollX = arg1 ?? 0;
        win.scrollY = arg2 ?? 0;
      }
    },
    matchMedia(query) {
      return {
        matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
        media: query,
      };
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    dispatchEvent(type, event = {}) {
      for (const fn of [...(listeners.get(type) || [])]) {
        fn(event);
      }
    },
  };

  const progressBar = {
    dataset: {},
    styles: {},
    style: {
      setProperty(k, v) {
        progressBar.styles[k] = v;
      },
    },
  };

  const doc = {
    documentElement,
    body,
    querySelector(selector) {
      if (selector === '.scroll-progress') return progressBar;
      return null;
    },
    querySelectorAll() {
      return [];
    },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn);
    },
    dispatchDocumentEvent(type, event = {}) {
      for (const fn of [...(docListeners.get(type) || [])]) {
        fn(event);
      }
    },
  };

  setGlobal('window', win);
  setGlobal('document', doc);
  setGlobal('navigator', { userAgent, platform, maxTouchPoints });
  setGlobal('CSS', {
    supports: (prop, val) => prop === 'scrollbar-gutter' && val === 'stable' && scrollbarGutterSupport,
  });
  setGlobal('getComputedStyle', (el) => ({
    scrollPaddingTop,
    scrollMarginTop: el?.scrollMarginTop ?? '0px',
  }));
  setGlobal('requestAnimationFrame', (cb) => {
    const id = ++rafId;
    rafQueue.set(id, cb);
    return id;
  });
  setGlobal('cancelAnimationFrame', (id) => {
    rafQueue.delete(id);
  });

  function flushRaf(timestamp = performance.now()) {
    const entries = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of entries) cb(timestamp);
  }

  function registerTarget(id, { top = 600, tagName = 'SECTION', scrollMarginTop = '0px' } = {}) {
    const attrs = new Map();
    const elListeners = new Map();
    const el = {
      id,
      tagName,
      scrollMarginTop,
      focused: false,
      getBoundingClientRect: () => ({ top }),
      hasAttribute: (name) => attrs.has(name),
      setAttribute: (name, val) => attrs.set(name, val),
      removeAttribute: (name) => attrs.delete(name),
      getAttribute: (name) => attrs.get(name),
      focus() {
        el.focused = true;
      },
      addEventListener(type, fn) {
        if (!elListeners.has(type)) elListeners.set(type, new Set());
        elListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        elListeners.get(type)?.delete(fn);
      },
    };
    elementsById.set(id, el);
    return el;
  }

  return {
    win,
    doc,
    body,
    documentElement,
    progressBar,
    scrollCalls,
    flushRaf,
    registerTarget,
    listeners,
    docListeners,
  };
}

describe('Smooth scrolling & modal scroll lock (MediPath v3)', () => {
  let scrollMod;
  let modalMod;

  beforeEach(async () => {
    scrollMod = await import('../src/lib/scroll.js');
    modalMod = await import('../src/lib/modal.js');
  });

  afterEach(() => {
    scrollMod?.destroySmoothScroll?.();
  });

  it('menghitung offset dari parameter eksplisit, scroll-padding-top, maupun scroll-margin-top target', () => {
    const env = buatLingkunganDom({ scrollPaddingTop: '104px' });
    env.win.scrollY = 200;
    const target = env.registerTarget('jadwal-poli', { top: 500 });

    // Tanpa offset eksplisit: memakai scrollPaddingTop (104px) -> 500 + 200 - 104 = 596
    scrollMod.scrollToEl(target);
    assert.equal(env.scrollCalls.at(-1).y, 596);
    assert.equal(env.scrollCalls.at(-1).behavior, 'smooth');

    // Target dengan scrollMarginTop lebih besar (144px) -> 500 + 200 - 144 = 556
    env.win.scrollY = 200;
    const targetDenganMargin = env.registerTarget('riwayat-poli', {
      top: 500,
      scrollMarginTop: '144px',
    });
    scrollMod.scrollToEl(targetDenganMargin);
    assert.equal(env.scrollCalls.at(-1).y, 556);

    // Dengan offset eksplisit -132 -> jarakAtas = 132 -> 500 + 200 - 132 = 568
    env.win.scrollY = 200;
    scrollMod.scrollToEl(target, { offset: -132 });
    assert.equal(env.scrollCalls.at(-1).y, 568);
  });

  it('melakukan pindah halaman instan tanpa tertahan CSS scroll-behavior: smooth', () => {
    const env = buatLingkunganDom({ scrollBehaviorSupport: true });
    env.documentElement.style.scrollBehavior = 'smooth';
    env.win.scrollY = 920;

    scrollMod.scrollToTop({ immediate: true });

    const terakhir = env.scrollCalls.at(-1);
    assert.equal(terakhir.y, 0);
    assert.equal(terakhir.observedScrollBehavior, 'auto');
    assert.equal(env.documentElement.style.scrollBehavior, 'smooth');
  });

  it('memakai fallback animasi requestAnimationFrame di browser lama dan berhenti saat pengguna menggulir', () => {
    const env = buatLingkunganDom({ scrollBehaviorSupport: false });
    assert.equal(scrollMod.deteksiSmoothBawaan(env.documentElement.style), false);

    env.win.scrollY = 0;
    scrollMod.scrollToTop({ immediate: false });
    const target = env.registerTarget('riwayat', { top: 1000 });
    scrollMod.scrollToEl(target, { offset: 0 });

    // Flush satu frame animasi rAF
    env.flushRaf(performance.now() + 150);
    assert.ok(env.win.scrollY > 0 && env.win.scrollY <= 1000);

    const posisiSebelumInterupsi = env.win.scrollY;
    // Simulasikan pengguna memutar roda mouse: animasi harus berhenti
    env.win.dispatchEvent('wheel');
    env.flushRaf(performance.now() + 600);
    assert.equal(env.win.scrollY, posisiSebelumInterupsi);

    // Kontainer gulir internal tanpa box.scrollTo tetap berjalan lewat cadangan animasiRaf
    const box = {
      scrollTop: 0,
      scrollHeight: 600,
      clientHeight: 200,
      addEventListener() {},
      removeEventListener() {},
    };
    scrollMod.scrollBoxTo(box, 240);
    env.flushRaf(performance.now() + 800);
    assert.equal(box.scrollTop, 240);
  });

  it('mematikan animasi gulir ketika prefers-reduced-motion: reduce aktif', () => {
    const env = buatLingkunganDom({ scrollBehaviorSupport: true, reducedMotion: true });
    env.documentElement.style.scrollBehavior = 'smooth';
    const target = env.registerTarget('status-kunjungan', { top: 750 });

    scrollMod.scrollToEl(target, { offset: -80 });
    const terakhir = env.scrollCalls.at(-1);
    assert.equal(terakhir.y, 670);
    assert.equal(terakhir.observedScrollBehavior, 'auto');
  });

  it('menangani anchor # beserta fokus aksesibel dan delegasi klik tautan', () => {
    const env = buatLingkunganDom({ scrollPaddingTop: '80px' });
    const mainEl = env.registerTarget('konten-utama', { top: 320, tagName: 'MAIN' });

    const ditemukan = scrollMod.scrollToHash('#konten-utama', { updateHistory: true });
    assert.equal(ditemukan, true);
    assert.equal(env.scrollCalls.at(-1).y, 240);
    assert.equal(mainEl.focused, true);
    assert.equal(mainEl.getAttribute('tabindex'), '-1');
    assert.equal(env.win.location.hash, '#konten-utama');

    // Hash yang tidak ada harus mengembalikan false tanpa error
    assert.equal(scrollMod.scrollToHash('#tidak-ada'), false);

    // Delegasi klik <a href="#konten-utama"> melalui initSmoothScroll
    scrollMod.initSmoothScroll();
    let prevented = false;
    env.doc.dispatchDocumentEvent('click', {
      button: 0,
      defaultPrevented: false,
      preventDefault() {
        prevented = true;
      },
      target: {
        closest(sel) {
          if (sel === 'a[href^="#"]') {
            return { getAttribute: () => '#konten-utama' };
          }
          return null;
        },
      },
    });
    assert.equal(prevented, true);
  });

  it('mengunci scroll modal secara tunggal dengan reference counting dan mode iOS', () => {
    // 1. Desktop tanpa dukungan scrollbar-gutter -> menambah paddingRight
    const desktop = buatLingkunganDom({
      scrollbarGutterSupport: false,
      innerWidth: 1280,
      clientWidth: 1264,
    });

    const buka1 = modalMod.kunciGulir();
    const buka2 = modalMod.kunciGulir();
    assert.equal(desktop.body.style.overflow, 'hidden');
    assert.equal(desktop.body.style.paddingRight, '16px');
    assert.equal(desktop.body.classList.contains('modal-open'), true);

    // Menutup modal kedua belum membuka kunci modal pertama
    buka2();
    assert.equal(desktop.body.style.overflow, 'hidden');

    // Pemanggilan ganda pada pembuka kunci yang sama bersifat aman (idempoten)
    buka2();
    assert.equal(desktop.body.style.overflow, 'hidden');

    // Menutup modal terakhir memulihkan halaman
    buka1();
    assert.equal(desktop.body.style.overflow, '');
    assert.equal(desktop.body.style.paddingRight, '');
    assert.equal(desktop.body.classList.contains('modal-open'), false);

    // 2. iOS Safari -> memakai position: fixed dan memulihkan posisi scrollY saat ditutup
    const ios = buatLingkunganDom({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    ios.win.scrollY = 480;

    const bukaIos = modalMod.kunciGulir();
    assert.equal(ios.body.style.position, 'fixed');
    assert.equal(ios.body.style.top, '-480px');

    bukaIos();
    assert.equal(ios.body.style.position, '');
    assert.equal(ios.scrollCalls.at(-1).y, 480);
  });

  it('memperbarui status gulir halaman dan melepas listener saat destroySmoothScroll dipanggil', () => {
    const env = buatLingkunganDom({ scrollHeight: 2400, innerHeight: 800 });
    scrollMod.initSmoothScroll();

    assert.equal(env.documentElement.dataset.scrolled, 'false');
    env.win.scrollY = 400;
    env.win.dispatchEvent('scroll');
    env.flushRaf();

    assert.equal(env.documentElement.dataset.scrolled, 'true');
    assert.equal(env.progressBar.dataset.active, 'true');
    assert.equal(env.progressBar.styles['--scroll'], '0.2500');

    scrollMod.destroySmoothScroll();
    assert.equal(env.listeners.get('scroll')?.size ?? 0, 0);
    assert.equal(env.listeners.get('resize')?.size ?? 0, 0);
    assert.equal(env.docListeners.get('click')?.size ?? 0, 0);
  });
});