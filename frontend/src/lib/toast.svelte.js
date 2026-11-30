export const toastState = $state({
  toasts: [],
  confirmDialog: null,
  soundEnabled: true,
});

let audioCtx = null;
let audioUnlocked = false;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  return audioCtx;
}

// Buka kunci AudioContext pada interaksi pertama pengguna agar suara lancar di Chrome Android / iOS
if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    if (audioUnlocked) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    audioUnlocked = true;
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };

  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
}

function playTone(ctx, { freq, endFreq, start = 0, duration = 0.24, type = 'sine', gain = 0.075, filterFreq = null }) {
  const now = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration * 0.7);
  }

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.exponentialRampToValueAtTime(gain, now + 0.014);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  if (filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }

  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playToastSound(type = 'info') {
  if (!toastState.soundEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  try {
    if (type === 'success') {
      // Nada naik harmonis (D5 -> A5)
      playTone(ctx, { freq: 587.33, start: 0, duration: 0.2, type: 'sine', gain: 0.07 });
      playTone(ctx, { freq: 880, start: 0.085, duration: 0.3, type: 'sine', gain: 0.08 });
    } else if (type === 'warning') {
      // Ketukan ganda lembut (A4 -> G4)
      playTone(ctx, { freq: 440, start: 0, duration: 0.16, type: 'triangle', gain: 0.065, filterFreq: 1300 });
      playTone(ctx, { freq: 392, start: 0.13, duration: 0.22, type: 'triangle', gain: 0.065, filterFreq: 1300 });
    } else if (type === 'error') {
      // Nada rendah bulat tidak menusuk (E4 -> C4)
      playTone(ctx, { freq: 329.63, start: 0, duration: 0.18, type: 'triangle', gain: 0.08, filterFreq: 850 });
      playTone(ctx, { freq: 261.63, start: 0.12, duration: 0.28, type: 'triangle', gain: 0.085, filterFreq: 850 });
    } else {
      // Denting info bersih (E5 -> G5)
      playTone(ctx, { freq: 659.25, endFreq: 783.99, start: 0, duration: 0.22, type: 'sine', gain: 0.065 });
    }
  } catch {
    // Abaikan jika browser membatasi audio sebelum interaksi pertama
  }
}

export function setToastSound(enabled) {
  toastState.soundEnabled = Boolean(enabled);
}

function pushToast(type, message, title, duration = 4200, options = {}) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  toastState.toasts = [...toastState.toasts.slice(-3), { id, type, message, title, duration }];
  if (!options.silent) {
    playToastSound(type);
  }
}

export function dismissToast(id) {
  toastState.toasts = toastState.toasts.filter((t) => t.id !== id);
}

export const toast = {
  success: (message, title, options) => pushToast('success', message, title, 4000, options),
  error: (message, title, options) => pushToast('error', message, title, 5200, options),
  warning: (message, title, options) => pushToast('warning', message, title, 4800, options),
  info: (message, title, options) => pushToast('info', message, title, 4000, options),
};

export function confirm(options) {
  const config = typeof options === 'string' ? { message: options } : options;
  return new Promise((resolve) => {
    toastState.confirmDialog = { ...config, resolve };
  });
}

export function resolveConfirm(result) {
  const dlg = toastState.confirmDialog;
  if (dlg?.resolve) dlg.resolve(result);
  toastState.confirmDialog = null;
}