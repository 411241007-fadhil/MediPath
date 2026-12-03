// Router History API minimal pengganti react-router-dom.
import { tick } from 'svelte';

export const route = $state({
  pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
  search: typeof window !== 'undefined' ? window.location.search : '',
  hash: typeof window !== 'undefined' ? window.location.hash : '',
});

const reducedMotionQuery =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

function apply() {
  const { pathname, search, hash } = window.location;
  if (route.pathname !== pathname) route.pathname = pathname;
  if (route.search !== search) route.search = search;
  if (route.hash !== hash) route.hash = hash;
}

// Perpindahan antarhalaman memakai View Transitions bila browser mendukung.
// Bila tidak didukung (atau gerak dikurangi), halaman berganti seketika seperti biasa.
function sync({ animate = false } = {}) {
  const canAnimate =
    animate &&
    typeof document.startViewTransition === 'function' &&
    !reducedMotionQuery?.matches &&
    window.location.pathname !== route.pathname;

  if (!canAnimate) {
    apply();
    return;
  }

  try {
    const transition = document.startViewTransition(async () => {
      apply();
      await tick();
    });
    transition?.finished?.catch(() => {});
  } catch {
    apply();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => sync({ animate: true }));
}

export function navigate(to, options = {}) {
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (to !== current) {
    if (options.replace) window.history.replaceState({}, '', to);
    else window.history.pushState({}, '', to);
  }
  sync({ animate: !options.replace });
}

// Cocok dengan NavLink react-router: end = true hanya cocok persis.
export function isActivePath(to, end = false) {
  const p = route.pathname;
  const target = to.length > 1 ? to.replace(/\/+$/, '') : to;
  if (end) return p === target;
  return p === target || p.startsWith(`${target}/`);
}

// Action untuk <a>: cegat klik internal agar tidak reload halaman.
export function link(node) {
  function onClick(e) {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      node.hasAttribute('download') ||
      (node.target && node.target !== '_self')
    ) {
      return;
    }
    const href = node.getAttribute('href');
    if (!href || !href.startsWith('/') || href.startsWith('//')) return;
    e.preventDefault();
    navigate(href);
  }
  node.addEventListener('click', onClick);
  return {
    destroy() {
      node.removeEventListener('click', onClick);
    },
  };
}