// Router History API minimal pengganti react-router-dom.
import { tick } from 'svelte';

export const route = $state({
  pathname: window.location.pathname,
  search: window.location.search,
  hash: window.location.hash,
});

function apply() {
  route.pathname = window.location.pathname;
  route.search = window.location.search;
  route.hash = window.location.hash;
}

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Perpindahan antarhalaman memakai View Transitions bila browser mendukung.
// Bila tidak didukung (atau gerak dikurangi), halaman berganti seketika seperti biasa.
function sync({ animate = false } = {}) {
  const canAnimate =
    animate &&
    typeof document.startViewTransition === 'function' &&
    !prefersReducedMotion() &&
    window.location.pathname !== route.pathname;

  if (!canAnimate) {
    apply();
    return;
  }

  document.startViewTransition(async () => {
    apply();
    await tick();
  });
}

window.addEventListener('popstate', () => sync({ animate: true }));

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
  if (end) return p === to;
  return p === to || p.startsWith(to + '/');
}

// Action untuk <a>: cegat klik internal agar tidak reload halaman.
export function link(node) {
  function onClick(e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = node.getAttribute('href');
    if (!href || !href.startsWith('/')) return;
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
