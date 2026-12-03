// polling.js (sadar visibilitas tab, status jaringan offline/online, AbortSignal, dan backoff)
export function mulaiPolling(ambilData, intervalMs = 3000) {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return () => {};
  }

  const MAX_BACKOFF_MS = Math.max(intervalMs * 5, 15000);
  let berjalan = false;
  let berhenti = false;
  let perluSegeraJalan = false;
  let gagalBeruntun = 0;
  let timer = null;
  let controller = null;

  const isLuring = () => typeof navigator !== 'undefined' && navigator.onLine === false;

  const hitungJeda = () => {
    if (gagalBeruntun <= 0) return intervalMs;
    const faktor = Math.min(gagalBeruntun, 3);
    return Math.min(intervalMs * 2 ** faktor, MAX_BACKOFF_MS);
  };

  const bersihkanTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };

  const jadwalkanBerikutnya = () => {
    if (berhenti || document.hidden || isLuring()) return;
    bersihkanTimer();
    timer = setTimeout(tick, hitungJeda());
  };

  const tick = async () => {
    if (berhenti || document.hidden || isLuring()) return;
    if (berjalan) {
      perluSegeraJalan = true;
      return;
    }

    bersihkanTimer();
    berjalan = true;
    perluSegeraJalan = false;
    controller = new AbortController();

    try {
      await ambilData(controller.signal);
      gagalBeruntun = 0;
    } catch (err) {
      if (err?.name !== 'AbortError' && err?.code !== 'ERR_CANCELED') {
        gagalBeruntun += 1;
      }
    } finally {
      berjalan = false;
      controller = null;
      if (!berhenti && !document.hidden && !isLuring()) {
        if (perluSegeraJalan) {
          perluSegeraJalan = false;
          tick();
        } else {
          jadwalkanBerikutnya();
        }
      }
    }
  };

  const onVisible = () => {
    if (document.hidden) {
      bersihkanTimer();
      if (controller) {
        controller.abort();
      }
    } else {
      gagalBeruntun = 0;
      tick();
    }
  };

  const onOnline = () => {
    gagalBeruntun = 0;
    if (!document.hidden) {
      tick();
    }
  };

  const onOffline = () => {
    bersihkanTimer();
    if (controller) {
      controller.abort();
    }
  };

  jadwalkanBerikutnya();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  return () => {
    berhenti = true;
    bersihkanTimer();
    if (controller) {
      controller.abort();
      controller = null;
    }
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
  };
}