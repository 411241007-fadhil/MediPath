// Action untuk <table>: di layar kecil, tiap baris tampil sebagai kartu.
// Label kolom diambil dari <thead> dan dipasang ke tiap sel sebagai data-label.
export function stackTable(node) {
  node.setAttribute('data-stack', '');
  let raf = 0;
  let cachedHeaders = [];

  function readHeaders() {
    const ths = node.tHead?.rows?.[0]?.cells;
    if (!ths) {
      cachedHeaders = [];
      return;
    }
    const next = new Array(ths.length);
    for (let i = 0; i < ths.length; i++) {
      next[i] = ths[i].textContent.trim();
    }
    cachedHeaders = next;
  }

  function applyLabels() {
    raf = 0;
    if (cachedHeaders.length === 0) readHeaders();
    const headers = cachedHeaders;
    if (headers.length === 0) return;

    const bodies = node.tBodies;
    for (let b = 0; b < bodies.length; b++) {
      const rows = bodies[b].rows;
      for (let r = 0; r < rows.length; r++) {
        const cells = rows[r].cells;
        for (let c = 0; c < cells.length; c++) {
          const td = cells[c];
          if (td.colSpan > 1) continue;
          const labelText = headers[c];
          if (labelText && td.dataset.label !== labelText) {
            td.dataset.label = labelText;
          }
        }
      }
    }
  }

  const scheduleLabels = () => {
    if (!raf) raf = requestAnimationFrame(applyLabels);
  };

  const targetBody = node.tBodies?.[0] || node;
  const bodyObserver = new MutationObserver(scheduleLabels);
  bodyObserver.observe(targetBody, { childList: true });

  let headObserver = null;
  if (node.tHead) {
    headObserver = new MutationObserver(() => {
      readHeaders();
      scheduleLabels();
    });
    headObserver.observe(node.tHead, { childList: true, subtree: true, characterData: true });
  }

  readHeaders();
  applyLabels();

  return {
    destroy() {
      bodyObserver.disconnect();
      headObserver?.disconnect();
      if (raf) cancelAnimationFrame(raf);
    },
  };
}