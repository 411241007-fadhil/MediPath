let stateBound = false;
let unbindListeners = null;
let revealObserver = null;
const processedReveals = new WeakSet();

const reduced = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function fokusTargetAnchor(el) {
  if (!el || typeof el.focus !== 'function') return;
  const sudahFocusable =
    el.hasAttribute('tabindex') || /^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
  if (!sudahFocusable) {
    el.setAttribute('tabindex', '-1');
    el.addEventListener(
      'blur',
      () => {
        el.removeAttribute('tabindex');
      },
      { once: true }
    );
  }
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

function bindScrollState() {
  if (stateBound || typeof window === 'undefined' || typeof document === 'undefined') return;
  stateBound = true;

  const root = document.documentElement;
  const bar = document.querySelector('.scroll-progress');
  let lastScrolled = '';
  let lastBarActive = '';
  let ticking = false;

  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const nextScrolled = y > 8 ? 'true' : 'false';

    if (lastScrolled !== nextScrolled) {
      lastScrolled = nextScrolled;
      root.dataset.scrolled = nextScrolled;
    }

    if (bar) {
      if (y <= 24) {
        if (lastBarActive !== 'false') {
          lastBarActive = 'false';
          bar.dataset.active = 'false';
        }
        return;
      }

      const maxScroll = Math.max(0, root.scrollHeight - window.innerHeight);
      const active = maxScroll > 160 ? 'true' : 'false';
      if (lastBarActive !== active) {
        lastBarActive = active;
        bar.dataset.active = active;
      }
      if (active === 'true') {
        const p = Math.min(1, y / maxScroll);
        bar.style.setProperty('--scroll', p.toFixed(4));
      }
    }
  };

  const requestUpdate = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  };

  const onAnchorClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    const anchor = e.target?.closest?.('a[href^="#"]');
    if (!anchor) return;
    const href = anchor.getAttribute('href');
    if (!href || href === '#') return;
    if (scrollToHash(href, { updateHistory: true })) {
      e.preventDefault();
    }
  };

  const onHashChange = () => {
    if (window.location.hash && window.location.hash !== '#') {
      scrollToHash(window.location.hash, { updateHistory: false });
    }
  };

  window.addEventListener('scroll', requestUpdate, { passive: true });
  window.addEventListener('resize', requestUpdate, { passive: true });
  document.addEventListener('click', onAnchorClick);
  window.addEventListener('hashchange', onHashChange);
  requestUpdate();

  unbindListeners = () => {
    window.removeEventListener('scroll', requestUpdate);
    window.removeEventListener('resize', requestUpdate);
    document.removeEventListener('click', onAnchorClick);
    window.removeEventListener('hashchange', onHashChange);
  };
}

export function initSmoothScroll() {
  bindScrollState();
}

export function destroySmoothScroll() {
  revealObserver?.disconnect();
  revealObserver = null;
  if (unbindListeners) {
    unbindListeners();
    unbindListeners = null;
  }
  stateBound = false;
}

export function refreshReveals() {
  if (typeof IntersectionObserver === 'undefined' || typeof document === 'undefined') return;

  const targets = document.querySelectorAll('[data-reveal]');
  if (!targets.length) return;

  if (reduced()) {
    targets.forEach((el) => el.classList.remove('reveal-pending'));
    return;
  }

  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target;
          revealObserver.unobserve(el);
          el.style.setProperty('--reveal-delay', `${Math.min(order, 4) * 55}ms`);
          order += 1;
          el.classList.add('reveal-in');
          el.classList.remove('reveal-pending');
          setTimeout(() => {
            el.classList.remove('reveal-in');
            el.style.removeProperty('--reveal-delay');
          }, 900);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0 }
    );
  }

  const fold = window.innerHeight * 0.98;
  for (let i = 0; i < targets.length; i++) {
    const el = targets[i];
    if (processedReveals.has(el)) continue;
    processedReveals.add(el);

    if (el.getBoundingClientRect().top <= fold) continue;
    el.classList.add('reveal-pending');
    revealObserver.observe(el);
  }
}

const rootEl = () => document.documentElement;

export const deteksiSmoothBawaan = (gayaRoot) => Boolean(gayaRoot) && 'scrollBehavior' in gayaRoot;
const bisaSmoothBawaan = () =>
  typeof document !== 'undefined' && deteksiSmoothBawaan(document.documentElement?.style);

export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const lamaGulir = (jarak) => Math.min(700, Math.max(260, Math.abs(jarak) * 0.45));

const animasiAktif = new WeakMap();

function batalkanAnimasi(el) {
  const a = animasiAktif.get(el);
  if (!a) return;
  cancelAnimationFrame(a.raf);
  a.lepas();
  animasiAktif.delete(el);
}

export function animasiRaf(el, tujuan, { jendela }) {
  batalkanAnimasi(el);
  const awal = jendela ? window.scrollY : el.scrollTop;
  const jarak = tujuan - awal;
  if (Math.abs(jarak) < 2) return;

  const durasi = lamaGulir(jarak);
  const mulai = performance.now();
  const set = jendela ? (y) => window.scrollTo(0, y) : (y) => (el.scrollTop = y);

  const target = jendela ? window : el;
  const hentikan = () => batalkanAnimasi(el);
  const peristiwa = ['wheel', 'touchstart', 'mousedown', 'keydown'];
  peristiwa.forEach((p) => target.addEventListener(p, hentikan, { passive: true, once: true }));
  const lepas = () => peristiwa.forEach((p) => target.removeEventListener(p, hentikan));

  const langkah = (sekarang) => {
    const t = Math.min(1, (sekarang - mulai) / durasi);
    set(awal + jarak * easeInOutCubic(t));
    if (t < 1) {
      const a = animasiAktif.get(el);
      if (a) a.raf = requestAnimationFrame(langkah);
    } else {
      batalkanAnimasi(el);
    }
  };
  animasiAktif.set(el, { raf: requestAnimationFrame(langkah), lepas });
}

export function scrollInstant(x, y) {
  if (typeof window === 'undefined') return;
  if (window.scrollX === x && window.scrollY === y) return;
  try {
    window.scrollTo({ top: y, left: x, behavior: 'instant' });
  } catch {
    const root = rootEl();
    const sebelumnya = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(x, y);
    root.style.scrollBehavior = sebelumnya;
  }
}

const batasY = (y) => {
  if (y <= 0) return 0;
  const maxY = Math.max(0, rootEl().scrollHeight - window.innerHeight);
  return Math.max(0, Math.min(y, maxY));
};

function gulirWindow(y, immediate) {
  const tujuan = batasY(y);
  if (immediate || reduced()) {
    batalkanAnimasi(window);
    scrollInstant(0, tujuan);
  } else if (bisaSmoothBawaan()) {
    window.scrollTo({ top: tujuan, left: 0, behavior: 'smooth' });
  } else {
    animasiRaf(window, tujuan, { jendela: true });
  }
}

export function scrollToEl(el, { immediate = false, offset } = {}) {
  if (!el) return;
  let jarakAtas;
  if (typeof offset === 'number') {
    jarakAtas = -offset;
  } else {
    const paddingAtas = parseFloat(getComputedStyle(rootEl()).scrollPaddingTop) || 0;
    const marginAtas = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
    jarakAtas = Math.max(paddingAtas, marginAtas);
  }
  const y = el.getBoundingClientRect().top + window.scrollY - jarakAtas;
  gulirWindow(y, immediate);
}

export function scrollToHash(
  hash,
  { immediate = false, offset, updateHistory = false, focus = true } = {}
) {
  if (typeof document === 'undefined' || !hash) return false;
  const rawId = String(hash).replace(/^#/, '');
  if (!rawId) return false;

  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    id = rawId;
  }

  const targetEl = document.getElementById(id);
  if (!targetEl) return false;

  scrollToEl(targetEl, { immediate, offset });
  if (focus) fokusTargetAnchor(targetEl);
  if (updateHistory && typeof window !== 'undefined' && window.history?.pushState) {
    const nextUrl = `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`;
    if (window.location.hash !== `#${id}` && window.location.hash !== `#${encodeURIComponent(id)}`) {
      window.history.pushState({}, '', nextUrl);
    }
  }
  return true;
}

export function scrollToTop({ immediate = false } = {}) {
  gulirWindow(0, immediate);
}

export function scrollBoxTo(box, top, { immediate = false } = {}) {
  if (!box) return;
  const tujuan = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
  if (immediate || reduced()) {
    batalkanAnimasi(box);
    box.scrollTop = tujuan;
  } else if (bisaSmoothBawaan() && typeof box.scrollTo === 'function') {
    box.scrollTo({ top: tujuan, behavior: 'smooth' });
  } else {
    animasiRaf(box, tujuan, { jendela: false });
  }
}