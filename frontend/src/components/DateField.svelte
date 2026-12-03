<script>
  import { untrack } from 'svelte';
  import {
    Calendar,
    AlertCircle,
    CheckCircle2,
    X,
    ChevronLeft,
    ChevronRight,
  } from '@lucide/svelte';

  let {
    value = $bindable(''),
    invalid = false,
    id = undefined,
    ariaLabel = 'Tanggal lahir',
    min = '1900-01-01',
    max = undefined,
    minAge = 17,
    showAge = true,
  } = $props();

  const BULAN = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const HARI = ['SEN', 'SEL', 'RAB', 'KAM', 'JUM', 'SAB', 'MIN'];

  const NOW = new Date();
  const NOW_YEAR = NOW.getFullYear();
  const NOW_MONTH = NOW.getMonth();
  const NOW_DAY = NOW.getDate();

  const pad = (n) => String(n).padStart(2, '0');

  function batasUsiaIso(usia) {
    const y = NOW_YEAR - usia;
    const m = NOW_MONTH + 1;
    const cek = new Date(y, NOW_MONTH, NOW_DAY);
    if (cek.getMonth() !== NOW_MONTH) {
      return `${y}-${pad(m)}-28`;
    }
    return `${y}-${pad(m)}-${pad(NOW_DAY)}`;
  }

  const maxIso = $derived(max ?? batasUsiaIso(minAge));

  let digits = $state('');
  let touched = $state(false);
  let open = $state(false);
  let step = $state('days'); // 'days' | 'years' | 'months'
  let viewYear = $state(NOW_YEAR - 17);
  let viewMonth = $state(NOW_MONTH);
  let rootEl = $state(null);
  let triggerBtnEl = $state(null);
  let yearScrollEl = $state(null);
  let viewportEl = $state(null);
  let trackEl = $state(null);

  // State geser 60 fps mobile (GPU translate3d + requestAnimationFrame)
  let dragX = $state(0);
  let isDragging = $state(false);
  let isAnimating = $state(false);
  let pendingDelta = 0;
  let slideTimer = null;
  let rafId = 0;
  let pendingDragX = 0;
  let touchStartX = 0;
  let touchStartY = 0;
  let touchStartTime = 0;

  const fromIso = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? `${m[3]}${m[2]}${m[1]}` : '';
  };
  const toIso = (d) => `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;

  function cekTanggalIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return { valid: false, reason: 'format' };
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
      return { valid: false, reason: 'calendar' };
    }
    if (iso > maxIso) return { valid: false, reason: 'max' };
    if (iso < min) return { valid: false, reason: 'min' };
    return { valid: true, reason: '' };
  }

  const display = $derived(
    digits.slice(0, 2) +
      (digits.length > 2 ? '/' + digits.slice(2, 4) : '') +
      (digits.length > 4 ? '/' + digits.slice(4, 8) : '')
  );
  const complete = $derived(digits.length === 8);
  const chosenIso = $derived(complete ? toIso(digits) : '');
  const validationState = $derived(
    complete ? cekTanggalIso(chosenIso) : { valid: false, reason: '' }
  );
  const valid = $derived(complete && validationState.valid);
  const bad = $derived((complete && !valid) || (invalid && !valid));

  $effect(() => {
    const incoming = fromIso(value);
    untrack(() => {
      if (value && incoming !== digits) digits = incoming;
      if (!value && digits && valid) digits = '';
    });
  });

  const errorText = $derived.by(() => {
    if (!complete || valid) return '';
    if (validationState.reason === 'max') {
      return max
        ? 'Tanggal melebihi batas maksimal yang diizinkan.'
        : `Usia minimal ${minAge} tahun sesuai kepemilikan KTP.`;
    }
    if (validationState.reason === 'min') {
      return 'Tahun lahir tidak boleh sebelum 1900.';
    }
    return 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.';
  });

  const preview = $derived.by(() => {
    if (!valid) return '';
    const [y, m, d] = chosenIso.split('-').map(Number);
    let umur = NOW_YEAR - y;
    if (NOW_MONTH + 1 < m || (NOW_MONTH + 1 === m && NOW_DAY < d)) umur -= 1;
    const tgl = `${d} ${BULAN[m - 1]} ${y}`;
    return showAge && umur >= 0 ? `${tgl} · ${umur} tahun` : tgl;
  });

  const minYear = $derived(Number(min.slice(0, 4)));
  const maxYear = $derived(Number(maxIso.slice(0, 4)));

  const canGoPrevMonth = $derived(viewYear > minYear || (viewYear === minYear && viewMonth > 0));
  const canGoNextMonth = $derived(viewYear < maxYear || (viewYear === maxYear && viewMonth < 11));

  const yearOptions = $derived.by(() => {
    const list = [];
    for (let y = maxYear; y >= minYear; y -= 1) {
      list.push(y);
    }
    return list;
  });

  function shiftYearMonth(year, month, delta) {
    let m = month + delta;
    let y = year;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    return { year: y, month: m };
  }

  // Tinggi tetap 42 sel (6 baris) agar tinggi kalender stabil saat digeser 60 fps
  function buildMonthCells(year, month) {
    const firstMonIndex = (new Date(year, month, 1).getDay() + 6) % 7;
    const totalDays = new Date(year, month + 1, 0).getDate();
    const prevLastDay = new Date(year, month, 0).getDate();
    const cells = [];

    for (let i = firstMonIndex - 1; i >= 0; i -= 1) {
      cells.push({
        key: `prev-${year}-${month}-${prevLastDay - i}`,
        day: prevLastDay - i,
        inMonth: false,
        iso: '',
        colIndex: cells.length % 7,
      });
    }

    for (let d = 1; d <= totalDays; d += 1) {
      const iso = `${year}-${pad(month + 1)}-${pad(d)}`;
      cells.push({
        key: iso,
        day: d,
        inMonth: true,
        iso,
        colIndex: cells.length % 7,
      });
    }

    const trailing = 42 - cells.length;
    for (let d = 1; d <= trailing; d += 1) {
      cells.push({
        key: `next-${year}-${month}-${d}`,
        day: d,
        inMonth: false,
        iso: '',
        colIndex: cells.length % 7,
      });
    }

    return cells;
  }

  const monthPanels = $derived.by(() => {
    const prev = shiftYearMonth(viewYear, viewMonth, -1);
    const next = shiftYearMonth(viewYear, viewMonth, 1);
    return [
      {
        id: `panel-${prev.year}-${prev.month}`,
        year: prev.year,
        month: prev.month,
        cells: buildMonthCells(prev.year, prev.month),
      },
      {
        id: `panel-${viewYear}-${viewMonth}`,
        year: viewYear,
        month: viewMonth,
        cells: buildMonthCells(viewYear, viewMonth),
      },
      {
        id: `panel-${next.year}-${next.month}`,
        year: next.year,
        month: next.month,
        cells: buildMonthCells(next.year, next.month),
      },
    ];
  });

  function handleInput(e) {
    touched = true;
    digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    e.target.value = display;
    const iso = complete ? toIso(digits) : '';
    value = complete && cekTanggalIso(iso).valid ? iso : '';
  }

  function clearDate() {
    digits = '';
    value = '';
    touched = false;
  }

  function resetSlideState() {
    if (slideTimer) {
      clearTimeout(slideTimer);
      slideTimer = null;
    }
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    pendingDelta = 0;
    pendingDragX = 0;
    isDragging = false;
    isAnimating = false;
    dragX = 0;
  }

  function closeCalendar(restoreFocus = false) {
    resetSlideState();
    open = false;
    if (restoreFocus) {
      triggerBtnEl?.focus();
    }
  }

  function toggleCalendar() {
    if (open) {
      closeCalendar(false);
      return;
    }

    if (chosenIso && /^\d{4}-\d{2}-\d{2}$/.test(chosenIso)) {
      viewYear = Number(chosenIso.slice(0, 4));
      viewMonth = Number(chosenIso.slice(5, 7)) - 1;
    } else {
      viewYear = Number(maxIso.slice(0, 4));
      viewMonth = Number(maxIso.slice(5, 7)) - 1;
    }

    resetSlideState();
    step = 'days';
    open = true;
  }

  function commitMonthChange(delta) {
    const next = shiftYearMonth(viewYear, viewMonth, delta);
    if (next.year < minYear || next.year > maxYear) return;
    viewYear = next.year;
    viewMonth = next.month;
  }

  function finishSlide() {
    if (slideTimer) {
      clearTimeout(slideTimer);
      slideTimer = null;
    }
    if (!isAnimating) return;
    const d = pendingDelta;
    pendingDelta = 0;
    isAnimating = false;
    dragX = 0;
    if (d !== 0) {
      commitMonthChange(d);
    }
  }

  function startSlide(delta) {
    if (delta === -1 && !canGoPrevMonth) delta = 0;
    if (delta === 1 && !canGoNextMonth) delta = 0;

    if (isAnimating) {
      finishSlide();
    }

    const w = viewportEl?.clientWidth || 300;
    pendingDelta = delta;
    isAnimating = true;
    dragX = delta === 0 ? 0 : delta === 1 ? -w : w;

    slideTimer = setTimeout(() => {
      finishSlide();
    }, 230);
  }

  function handleTrackTransitionEnd(e) {
    if (e.target === trackEl && e.propertyName === 'transform') {
      finishSlide();
    }
  }

  function pickYear(y) {
    resetSlideState();
    viewYear = y;
    step = 'months';
  }

  function pickMonth(idx) {
    resetSlideState();
    viewMonth = idx;
    step = 'days';
  }

  function pickDay(cell) {
    if (!cell.inMonth || isDragging) return;
    touched = true;
    digits = fromIso(cell.iso);
    value = cekTanggalIso(cell.iso).valid ? cell.iso : '';
    closeCalendar(false);
  }

  function onCalendarTouchStart(e) {
    if (step !== 'days' || e.touches.length !== 1) return;
    if (isAnimating) {
      finishSlide();
    }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchStartTime = performance.now();
    isDragging = false;
    pendingDragX = 0;
  }

  function onCalendarTouchMove(e) {
    if (step !== 'days' || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - touchStartX;
    const dy = e.touches[0].clientY - touchStartY;

    if (!isDragging) {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        isDragging = true;
      } else {
        return;
      }
    }

    if ((dx > 0 && !canGoPrevMonth) || (dx < 0 && !canGoNextMonth)) {
      pendingDragX = dx * 0.25;
    } else {
      pendingDragX = dx;
    }

    if (!rafId) {
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (isDragging) {
          dragX = pendingDragX;
        }
      });
    }
  }

  function onCalendarTouchEnd() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (step !== 'days' || !isDragging) {
      isDragging = false;
      dragX = 0;
      return;
    }

    isDragging = false;
    const finalDx = pendingDragX;
    const elapsed = Math.max(1, performance.now() - touchStartTime);
    const velocity = Math.abs(finalDx) / elapsed;
    const w = viewportEl?.clientWidth || 300;
    const threshold = Math.min(54, w * 0.18);

    if ((finalDx <= -threshold || (finalDx < -16 && velocity > 0.35)) && canGoNextMonth) {
      startSlide(1);
    } else if ((finalDx >= threshold || (finalDx > 16 && velocity > 0.35)) && canGoPrevMonth) {
      startSlide(-1);
    } else {
      startSlide(0);
    }
  }

  $effect(() => {
    if (open && step === 'years' && yearScrollEl) {
      const anchor = yearScrollEl.querySelector('[data-scroll-anchor="true"]');
      anchor?.scrollIntoView({ block: 'center' });
    }
  });

  // Kunci scroll halaman belakang saat modal kalender terbuka di mobile & tangani klik luar
  $effect(() => {
    if (!open) return;
    const isMobile = window.matchMedia('(max-width: 639px)').matches;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;

    if (isMobile) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    }

    const onOutside = (e) => {
      if (rootEl && !rootEl.contains(e.target)) {
        closeCalendar(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') {
        closeCalendar(true);
      }
    };

    document.addEventListener('pointerdown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      resetSlideState();
      if (isMobile) {
        document.body.style.overflow = prevBodyOverflow;
        document.documentElement.style.overflow = prevHtmlOverflow;
      }
      document.removeEventListener('pointerdown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  });
</script>

<div bind:this={rootEl} class="relative">
  <div class="relative">
    <input
      {id}
      type="text"
      inputmode="numeric"
      autocomplete="bday"
      maxlength="10"
      placeholder="HH/BB/TTTT"
      aria-label={ariaLabel}
      aria-invalid={bad ? 'true' : undefined}
      aria-describedby={id ? `${id}-info` : undefined}
      value={display}
      oninput={handleInput}
      onblur={() => (touched = true)}
      class="w-full h-[52px] pl-4 {digits.length > 0 ? 'pr-22' : 'pr-14'} rounded-xl border bg-white text-[15px] font-medium text-[#072448] tabular-nums tracking-wide placeholder:text-slate-400 placeholder:font-normal placeholder:tracking-normal hover:border-slate-400 focus:outline-none focus:ring-4 focus:ring-[#0277BD]/15 focus:border-[#0277BD] transition-[border-color,box-shadow,background-color] {bad
        ? 'border-rose-400 bg-rose-50/40'
        : valid
          ? 'border-emerald-400 bg-emerald-50/15'
          : 'border-slate-300'}"
    />

    <div class="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
      {#if digits.length > 0}
        <button
          type="button"
          onclick={clearDate}
          aria-label="Hapus tanggal"
          class="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 active:scale-95 transition-colors"
        >
          <X class="w-4 h-4" />
        </button>
      {/if}

      <button
        bind:this={triggerBtnEl}
        type="button"
        onclick={toggleCalendar}
        aria-label="Buka kalender"
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Pilih dari kalender"
        class="w-11 h-11 rounded-lg flex items-center justify-center active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] transition {open
          ? 'bg-[#0D4A8C] text-white shadow-xs'
          : 'text-[#0D4A8C] hover:bg-sky-50 border border-transparent hover:border-sky-200/80'}"
      >
        <Calendar class="w-5 h-5" />
      </button>
    </div>
  </div>

  {#if open}
    <div
      role="dialog"
      tabindex="-1"
      aria-label="Kalender tanggal lahir"
      onpointerdown={(e) => {
        if (e.target === e.currentTarget) {
          closeCalendar(false);
        }
      }}
      ontouchstart={onCalendarTouchStart}
      ontouchmove={(e) => {
        if (e.target === e.currentTarget) e.preventDefault();
        onCalendarTouchMove(e);
      }}
      ontouchend={onCalendarTouchEnd}
      ontouchcancel={onCalendarTouchEnd}
      class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-[1.5px] overscroll-contain sm:absolute sm:inset-auto sm:left-0 sm:top-[calc(100%+8px)] sm:block sm:p-0 sm:bg-transparent sm:backdrop-blur-none"
    >
      <div
        class="w-[min(340px,calc(100vw-2rem))] sm:w-[332px] rounded-3xl bg-white border border-slate-200/90 shadow-[0_20px_48px_-12px_rgba(15,23,42,0.2)] px-4 pt-3.5 pb-4 text-[#072448] select-none {step === 'days' ? 'touch-none' : ''}"
      >
        <!-- Baris Atas: Judul Kecil + Tombol Close -->
        <div class="flex items-center justify-between mb-2">
          <span class="text-xs font-semibold text-slate-400 pl-1">
            Pilih tanggal lahir
          </span>
          <button
            type="button"
            onclick={() => closeCalendar(true)}
            aria-label="Tutup kalender"
            class="w-8 h-8 -mr-1 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 active:scale-95 transition"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- Header Navigasi: Panah Kiri, Kapsul Bulan/Tahun, Panah Kanan -->
        <div class="flex items-center justify-between gap-2 mb-3.5">
          <button
            type="button"
            onclick={() => {
              if (step === 'days') {
                startSlide(-1);
              } else {
                resetSlideState();
                step = 'days';
              }
            }}
            disabled={step === 'days' && !canGoPrevMonth}
            aria-label={step === 'days' ? 'Bulan sebelumnya' : 'Kembali ke tanggal'}
            class="w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition"
          >
            <ChevronLeft class="w-5 h-5" />
          </button>

          <button
            type="button"
            onclick={() => {
              resetSlideState();
              step = step === 'days' ? 'years' : 'days';
            }}
            title="Ketuk untuk memilih tahun dan bulan"
            class="min-w-[148px] h-10 px-5 rounded-full border border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/80 active:scale-[0.98] text-[15px] font-bold tracking-tight text-[#072448] inline-flex items-center justify-center transition"
          >
            {#if step === 'years'}
              <span>Pilih Tahun</span>
            {:else if step === 'months'}
              <span>{viewYear}</span>
            {:else}
              <span>{BULAN[viewMonth]} {viewYear}</span>
            {/if}
          </button>

          {#if step === 'days'}
            <button
              type="button"
              onclick={() => startSlide(1)}
              disabled={!canGoNextMonth}
              aria-label="Bulan berikutnya"
              class="w-10 h-10 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 active:scale-95 disabled:opacity-30 disabled:pointer-events-none transition"
            >
              <ChevronRight class="w-5 h-5" />
            </button>
          {:else}
            <span class="w-10 h-10" aria-hidden="true"></span>
          {/if}
        </div>

        {#if step === 'years'}
          <!-- Pilihan Tahun -->
          <div
            bind:this={yearScrollEl}
            class="grid grid-cols-4 gap-1.5 max-h-[256px] overflow-y-auto overscroll-contain touch-pan-y pr-0.5 pt-1"
          >
            {#each yearOptions as y (y)}
              {@const isChosenYear = valid && Number(chosenIso.slice(0, 4)) === y}
              <button
                type="button"
                data-scroll-anchor={y === viewYear ? 'true' : undefined}
                onclick={() => pickYear(y)}
                class="h-10 rounded-full text-sm font-semibold tabular-nums transition {isChosenYear
                  ? 'bg-[#2B8CFF] text-white shadow-xs'
                  : 'text-[#072448] hover:bg-slate-100 active:scale-95'}"
              >
                {y}
              </button>
            {/each}
          </div>
        {:else if step === 'months'}
          <!-- Pilihan Bulan -->
          <div class="grid grid-cols-3 gap-2 pt-1 pb-1">
            {#each BULAN as namaBulan, idx (namaBulan)}
              {@const isChosenMonth =
                valid &&
                Number(chosenIso.slice(0, 4)) === viewYear &&
                Number(chosenIso.slice(5, 7)) - 1 === idx}
              <button
                type="button"
                onclick={() => pickMonth(idx)}
                class="h-11 rounded-full text-sm font-semibold transition {isChosenMonth
                  ? 'bg-[#2B8CFF] text-white shadow-xs'
                  : 'text-[#072448] hover:bg-slate-100 active:scale-95'}"
              >
                {namaBulan}
              </button>
            {/each}
          </div>
        {:else}
          <!-- Header Nama Hari + Garis Tipis -->
          <div class="grid grid-cols-7 text-center pb-2 mb-1.5 border-b border-slate-100">
            {#each HARI as namaHari, idx (namaHari)}
              <span
                class="text-[11px] font-bold tracking-wider {idx >= 5
                  ? 'text-slate-400'
                  : 'text-slate-600'}"
              >
                {namaHari}
              </span>
            {/each}
          </div>

          <!-- Lintasan 3-Panel 60 fps (Bulan Sebelumnya, Aktif, Berikutnya) -->
          <div bind:this={viewportEl} class="overflow-hidden">
            <div
              bind:this={trackEl}
              ontransitionend={handleTrackTransitionEnd}
              style="transform: translate3d(calc(-33.333333% + {dragX}px), 0, 0); transition: {isAnimating ? 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none'}; will-change: {isDragging || isAnimating ? 'transform' : 'auto'}; backface-visibility: hidden;"
              class="flex w-[300%]"
            >
              {#each monthPanels as panel, panelIdx (panel.id)}
                <div
                  aria-hidden={panelIdx !== 1 ? 'true' : undefined}
                  class="w-1/3 shrink-0 grid grid-cols-7 gap-y-1 text-center"
                >
                  {#each panel.cells as cell (cell.key)}
                    {@const isChosen = valid && cell.inMonth && chosenIso === cell.iso}
                    {@const isWeekend = cell.colIndex >= 5}
                    <button
                      type="button"
                      tabindex={panelIdx === 1 && cell.inMonth ? 0 : -1}
                      disabled={!cell.inMonth || panelIdx !== 1}
                      onclick={() => pickDay(cell)}
                      aria-label={cell.inMonth ? `${cell.day} ${BULAN[panel.month]} ${panel.year}` : undefined}
                      aria-pressed={isChosen}
                      class="h-10 w-10 mx-auto rounded-full text-[15px] font-medium tabular-nums flex items-center justify-center transition-colors {isChosen
                        ? 'bg-[#2B8CFF] text-white font-semibold shadow-xs'
                        : !cell.inMonth
                          ? 'text-slate-300 cursor-default'
                          : isWeekend
                            ? 'text-slate-400 hover:bg-slate-100 hover:text-[#072448] active:scale-95'
                            : 'text-[#072448] hover:bg-slate-100 active:scale-95'}"
                    >
                      {cell.day}
                    </button>
                  {/each}
                </div>
              {/each}
            </div>
          </div>

          <p class="text-[11px] text-slate-400 text-center mt-2.5 sm:hidden">
            Geser kiri/kanan untuk ganti bulan
          </p>
        {/if}
      </div>
    </div>
  {/if}

  <div id={id ? `${id}-info` : undefined} class="mt-1.5 text-xs min-h-[1.35rem]" aria-live="polite">
    {#if bad && complete}
      <span class="inline-flex items-center gap-1 font-medium text-rose-700">
        <AlertCircle class="w-3.5 h-3.5 shrink-0" />
        <span>{errorText || 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.'}</span>
      </span>
    {:else if valid}
      <span
        class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200/80 font-semibold text-emerald-800"
      >
        <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span>{preview}</span>
      </span>
    {:else}
      <span class="text-slate-600">Ketik 8 angka, contoh 12051998, atau tekan ikon kalender.</span>
    {/if}
  </div>
</div>