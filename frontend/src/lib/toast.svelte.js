export const toastState = $state({
  toasts: [],
  confirmDialog: null,
});

let muted = $state(false);
let nextId = 1;
let sharedAudioCtx = null;
let audioUnlockBound = false;
let lastPlayedKey = '';
let lastPlayedAt = 0;
let lastWarningAt = 0;

const MAX_VISIBLE_TOASTS = 3;
const toastTimers = new Map();

const SOUND_FILES = {
  call: '/sounds/panggil-pasien.mp3',
  farmasi: '/sounds/obat-siap.mp3',
  warning: '/sounds/toast-warning.mp3',
};

const SOUND_KEYS = Object.keys(SOUND_FILES);

const preloadedTracks = {
  call: { audio: null, ready: false, failed: false, active: false },
  farmasi: { audio: null, ready: false, failed: false, active: false },
  warning: { audio: null, ready: false, failed: false, active: false },
};

function initPreloadedAudio() {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return;

  for (const key of SOUND_KEYS) {
    const track = preloadedTracks[key];
    if (track.audio || track.failed) continue;

    try {
      const audio = new Audio(SOUND_FILES[key]);
      audio.preload = 'auto';
      audio.volume = key === 'warning' ? 0.82 : 0.92;

      const markReady = () => {
        track.ready = true;
        track.failed = false;
      };

      audio.addEventListener('loadeddata', markReady, { once: true });
      audio.addEventListener('canplaythrough', markReady, { once: true });
      audio.addEventListener(
        'error',
        () => {
          track.ready = false;
          track.failed = true;
        },
        { once: true }
      );

      track.audio = audio;
      audio.load();
    } catch {
      track.failed = true;
    }
  }
}

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function runWithAudioContext(fn) {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'running') {
    fn(ctx);
    return;
  }

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          fn(ctx);
        }
      })
      .catch(() => {});
  }
}

function bindSilentAudioWarmup() {
  if (typeof window === 'undefined' || audioUnlockBound) return;
  audioUnlockBound = true;
  initPreloadedAudio();

  const warmup = () => {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    for (const key of SOUND_KEYS) {
      const track = preloadedTracks[key];
      if (!track.audio || track.failed || track.active) continue;
      try {
        const prevMuted = track.audio.muted;
        track.audio.muted = true;
        const p = track.audio.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            if (!track.active) {
              track.audio.pause();
              track.audio.currentTime = 0;
              track.audio.muted = prevMuted;
            }
          }).catch(() => {
            if (!track.active) {
              track.audio.muted = prevMuted;
            }
          });
        }
      } catch {
        // Abaikan jika browser menunda pemutaran
      }
    }

    window.removeEventListener('pointerdown', warmup, true);
    window.removeEventListener('keydown', warmup, true);
  };

  window.addEventListener('pointerdown', warmup, { passive: true, capture: true });
  window.addEventListener('keydown', warmup, { passive: true, capture: true });
}

bindSilentAudioWarmup();

function playGlassyChime(ctx, { freq, start, duration, peak = 0.24 }) {
  const oscMain = ctx.createOscillator();
  const oscOvertone = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gainMain = ctx.createGain();
  const gainOvertone = ctx.createGain();

  oscMain.type = 'sine';
  oscMain.frequency.setValueAtTime(freq, start);

  oscOvertone.type = 'sine';
  oscOvertone.frequency.setValueAtTime(freq * 2, start);

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(3400, start);
  filter.frequency.exponentialRampToValueAtTime(1600, start + duration);

  gainMain.gain.setValueAtTime(0.0001, start);
  gainMain.gain.linearRampToValueAtTime(peak, start + 0.006);
  gainMain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  gainOvertone.gain.setValueAtTime(0.0001, start);
  gainOvertone.gain.linearRampToValueAtTime(peak * 0.22, start + 0.005);
  gainOvertone.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.45);

  oscMain.connect(filter);
  oscOvertone.connect(gainOvertone);
  gainOvertone.connect(filter);
  filter.connect(gainMain);
  gainMain.connect(ctx.destination);

  oscMain.start(start);
  oscOvertone.start(start);

  const stopAt = start + duration + 0.03;
  oscMain.stop(stopAt);
  oscOvertone.stop(stopAt);
}

// Suara 1: Panggil Pasien Poli (denting 2-nada naik bersih G5 -> C6)
function synthesizeCallBell() {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime + 0.005;
    playGlassyChime(ctx, { freq: 783.99, start: now, duration: 0.34, peak: 0.25 });
    playGlassyChime(ctx, { freq: 1046.5, start: now + 0.135, duration: 0.62, peak: 0.28 });
  });
}

// Suara 2: Obat Farmasi Siap Diambil (denting 3-nada naik F5 -> A5 -> C6)
function synthesizeFarmasiChime() {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime + 0.005;
    playGlassyChime(ctx, { freq: 698.46, start: now, duration: 0.26, peak: 0.23 });
    playGlassyChime(ctx, { freq: 880.0, start: now + 0.125, duration: 0.28, peak: 0.25 });
    playGlassyChime(ctx, { freq: 1046.5, start: now + 0.255, duration: 0.58, peak: 0.28 });
  });
}

// Suara 3: Warning (denting 2-nada singkat F5 -> D5)
function synthesizeWarningChime() {
  runWithAudioContext((ctx) => {
    const now = ctx.currentTime + 0.005;
    playGlassyChime(ctx, { freq: 698.46, start: now, duration: 0.22, peak: 0.2 });
    playGlassyChime(ctx, { freq: 587.33, start: now + 0.125, duration: 0.34, peak: 0.22 });
  });
}

function playNotificationSound(type, options = {}) {
  if (muted || options.silent === true || options.sound === false) return;

  const soundKey = options.soundKey || type;
  if (!SOUND_KEYS.includes(soundKey)) return;

  const nowMs = Date.now();
  if (lastPlayedKey === soundKey && nowMs - lastPlayedAt < 350) return;
  lastPlayedKey = soundKey;
  lastPlayedAt = nowMs;

  const fallbackFn =
    soundKey === 'farmasi'
      ? synthesizeFarmasiChime
      : soundKey === 'call'
        ? synthesizeCallBell
        : synthesizeWarningChime;
  const track = preloadedTracks[soundKey];

  if (track?.audio && !track.failed) {
    try {
      track.active = true;
      track.audio.muted = false;
      if (track.audio.readyState === 0) {
        track.audio.load();
      }
      if (!track.audio.paused || track.audio.currentTime > 0) {
        track.audio.pause();
        track.audio.currentTime = 0;
      }
      track.audio.onended = () => {
        track.active = false;
      };
      const p = track.audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          track.active = false;
          if (err?.name === 'NotAllowedError' || err?.name === 'AbortError') {
            return;
          }
          fallbackFn();
        });
      }
      return;
    } catch {
      track.active = false;
      fallbackFn();
      return;
    }
  }

  fallbackFn();
}

function clearToastTimer(id) {
  const timerId = toastTimers.get(id);
  if (timerId !== undefined && typeof window !== 'undefined') {
    window.clearTimeout(timerId);
  }
  toastTimers.delete(id);
}

export function dismissToast(id) {
  clearToastTimer(id);
  toastState.toasts = toastState.toasts.filter((t) => t.id !== id);
}

function push(type, message, title = '', options = {}) {
  const nowMs = Date.now();

  // Jika beberapa warning dipicu serentak dalam satu klik validasi (< 150 ms),
  // pertahankan warning pertama agar kartu tidak menumpuk.
  if (type === 'warning') {
    const existingWarning = toastState.toasts.find((t) => t.type === 'warning');
    if (existingWarning && nowMs - lastWarningAt < 150) {
      return existingWarning.id;
    }
    lastWarningAt = nowMs;
  }

  const id = nextId++;
  const duration = options.duration ?? (type === 'call' ? 8500 : 4500);
  const item = {
    id,
    type,
    variant: type,
    title,
    message,
    duration,
  };

  // Bersihkan duplikat identik serta ganti toast call/warning aktif sebelumnya agar tidak menumpuk
  const filtered = toastState.toasts.filter((t) => {
    const isDuplicate = t.type === type && t.title === title && t.message === message;
    const isReplacedCall = type === 'call' && t.type === 'call';
    const isReplacedWarning = type === 'warning' && t.type === 'warning';
    if (isDuplicate || isReplacedCall || isReplacedWarning) {
      clearToastTimer(t.id);
      return false;
    }
    return true;
  });

  const maxKeep = type === 'call' ? Math.max(0, MAX_VISIBLE_TOASTS - 2) : MAX_VISIBLE_TOASTS - 1;
  const dropped = filtered.slice(0, Math.max(0, filtered.length - maxKeep));
  for (const old of dropped) {
    clearToastTimer(old.id);
  }

  const baseToasts = filtered.slice(-maxKeep);
  toastState.toasts = [...baseToasts, item];
  playNotificationSound(type, options);

  if (duration > 0 && typeof window !== 'undefined') {
    const timerId = window.setTimeout(() => dismissToast(id), duration);
    toastTimers.set(id, timerId);
  }
  return id;
}

export function resolveConfirm(confirmed = false) {
  const active = toastState.confirmDialog;
  toastState.confirmDialog = null;
  if (active && typeof active.resolve === 'function') {
    active.resolve(Boolean(confirmed));
  }
}

export function confirm(arg1, arg2 = 'Konfirmasi', arg3 = {}) {
  if (toastState.confirmDialog && typeof toastState.confirmDialog.resolve === 'function') {
    toastState.confirmDialog.resolve(false);
  }

  const opts =
    typeof arg1 === 'object' && arg1 !== null
      ? arg1
      : { message: arg1, title: arg2, ...(typeof arg3 === 'object' && arg3 !== null ? arg3 : {}) };

  return new Promise((resolve) => {
    toastState.confirmDialog = {
      title: opts.title || 'Konfirmasi Tindakan',
      message: opts.message || opts.desc || opts.text || 'Apakah Anda yakin ingin melanjutkan?',
      confirmText: opts.confirmText || opts.okText || 'Ya, Lanjutkan',
      cancelText: opts.cancelText || 'Batal',
      variant: opts.variant || (opts.danger ? 'danger' : 'primary'),
      danger: Boolean(opts.danger || opts.variant === 'danger'),
      resolve,
      onConfirm: () => resolveConfirm(true),
      onCancel: () => resolveConfirm(false),
    };
  });
}

export const toast = {
  get items() {
    return toastState.toasts;
  },
  get toasts() {
    return toastState.toasts;
  },
  get muted() {
    return muted;
  },
  set muted(val) {
    muted = Boolean(val);
  },
  toggleMute() {
    muted = !muted;
    return muted;
  },
  show(type, message, title = '', options = {}) {
    return push(type, message, title, options);
  },
  call(message, title = 'Panggilan Antrean', options = {}) {
    return push('call', message, title, options);
  },
  farmasi(message, title = 'Obat Farmasi Siap Diambil', options = {}) {
    return push('call', message, title, { ...options, soundKey: 'farmasi' });
  },
  warning(message, title = 'Perhatian', options = {}) {
    return push('warning', message, title, options);
  },
  warn(message, title = 'Perhatian', options = {}) {
    return push('warning', message, title, options);
  },
  success(message, title = 'Berhasil', options = {}) {
    return push('success', message, title, { ...options, silent: true });
  },
  error(message, title = 'Gagal', options = {}) {
    return push('error', message, title, { ...options, silent: true });
  },
  info(message, title = 'Informasi', options = {}) {
    return push('info', message, title, { ...options, silent: true });
  },
  confirm,
  resolveConfirm,
  dismiss: dismissToast,
  remove: dismissToast,
  clear() {
    for (const id of toastTimers.keys()) {
      clearToastTimer(id);
    }
    toastState.toasts = [];
  },
};

export default toast;