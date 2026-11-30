// Penyegaran data berkala yang hemat: jeda 800 ms agar pembaruan status tampil cepat,
// berhenti saat tab disembunyikan, dan tidak pernah menumpuk permintaan.
export function mulaiPolling(ambilData, intervalMs = 800) {
  let berjalan = false;
  let berhenti = false;
  let timer = null;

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
    try {
      await ambilData();
    } catch {
      // Kegagalan satu putaran tidak menghentikan polling berikutnya.
    } finally {
      berjalan = false;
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
    document.removeEventListener('visibilitychange', onVisible);
  };
}