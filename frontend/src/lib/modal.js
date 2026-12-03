// Pengunci gulir halaman untuk modal: satu implementasi untuk semua halaman.
//
// - Hitung referensi: modal bertumpuk (mis. modal + dialog konfirmasi) tidak saling membuka
//   kunci sebelum waktunya.
// - Desktop: overflow disembunyikan; lebar scrollbar dipertahankan lewat `scrollbar-gutter`
//   (app.css) atau, di browser yang belum mendukungnya, lewat padding kanan, sehingga layar
//   tidak bergeser saat modal dibuka.
// - iOS/iPadOS Safari: `overflow: hidden` pada body saja tidak menahan gulir sentuh pada versi
//   lama, jadi body dikunci dengan position: fixed dan posisi gulir dikembalikan saat dibuka.
import { scrollInstant } from './scroll.js';

let jumlahKunci = 0;
let pulihkan = null;

const adalahIOS =
  typeof navigator !== 'undefined' &&
  (/iP(hone|ad|od)/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

const dukungGutter =
  typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('scrollbar-gutter', 'stable');

function terapkanKunci() {
  const html = document.documentElement;
  const body = document.body;
  const y = window.scrollY;
  const lebarBar = Math.max(0, window.innerWidth - html.clientWidth);
  const awal = {
    htmlOverflow: html.style.overflow,
    overflow: body.style.overflow,
    padding: body.style.paddingRight,
    position: body.style.position,
    top: body.style.top,
    left: body.style.left,
    right: body.style.right,
    width: body.style.width,
  };

  body.classList.add('modal-open');
  html.style.overflow = 'hidden';
  body.style.overflow = 'hidden';

  if (adalahIOS) {
    body.style.position = 'fixed';
    body.style.top = `-${y}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
  } else if (lebarBar > 0 && !dukungGutter) {
    body.style.paddingRight = `${lebarBar}px`;
  }

  return () => {
    body.classList.remove('modal-open');
    html.style.overflow = awal.htmlOverflow;
    body.style.overflow = awal.overflow;
    body.style.paddingRight = awal.padding;
    body.style.position = awal.position;
    body.style.top = awal.top;
    body.style.left = awal.left;
    body.style.right = awal.right;
    body.style.width = awal.width;
    if (adalahIOS && y > 0) scrollInstant(0, y);
  };
}

// Mengunci gulir halaman. Mengembalikan fungsi pembuka kunci (aman dipanggil lebih dari sekali).
export function kunciGulir() {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }
  if (jumlahKunci === 0) pulihkan = terapkanKunci();
  jumlahKunci += 1;
  let terbuka = false;
  return () => {
    if (terbuka) return;
    terbuka = true;
    jumlahKunci = Math.max(0, jumlahKunci - 1);
    if (jumlahKunci === 0 && pulihkan) {
      pulihkan();
      pulihkan = null;
    }
  };
}