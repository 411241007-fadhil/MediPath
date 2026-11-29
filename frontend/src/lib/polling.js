// Penyegaran data berkala yang hemat: berhenti saat tab disembunyikan, langsung segar saat
// tab dibuka lagi, dan tidak pernah menumpuk permintaan bila server lambat membalas.
export function mulaiPolling(ambilData, intervalMs = 3000) {
  let berjalan = false;
  let timer = null;

  const tick = async () => {
    if (berjalan || document.hidden) return;
    berjalan = true;
    try {
      await ambilData();
    } catch {
      // Kegagalan satu putaran tidak boleh menghentikan polling.
    } finally {
      berjalan = false;
    }
  };

  const onVisible = () => {
    if (!document.hidden) tick();
  };

  timer = setInterval(tick, intervalMs);
  document.addEventListener('visibilitychange', onVisible);

  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
