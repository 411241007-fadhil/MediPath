// polling.js (versi yang disempurnakan dengan AbortSignal)
export function mulaiPolling(ambilData, intervalMs = 3000) {
  let berjalan = false;
  let berhenti = false;
  let timer = null;
  let controller = null;

  const jadwalkanBerikutnya = () => {
    if (berhenti || document.hidden) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(tick, intervalMs);
  };

  const tick = async () => {
    if (berhenti || berjalan || document.hidden) return;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }

    berjalan = true;
    controller = new AbortController();

    try {
      await ambilData(controller.signal);
    } catch (err) {
      // Abaikan error pembatalan maupun kegagalan jaringan sementara
    } finally {
      berjalan = false;
      controller = null;
      jadwalkanBerikutnya();
    }
  };

  const onVisible = () => {
    if (document.hidden) {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    } else {
      tick();
    }
  };

  jadwalkanBerikutnya();
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    berhenti = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (controller) {
      controller.abort();
      controller = null;
    }
    document.removeEventListener('visibilitychange', onVisible);
  };
}