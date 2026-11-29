<script>
  import { untrack } from 'svelte';
  import { Calendar, AlertCircle, CheckCircle2, X } from '@lucide/svelte';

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
  const pad = (n) => String(n).padStart(2, '0');
  const batasUsiaIso = (usia) => {
    const d = new Date();
    const y = d.getFullYear() - usia;
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const cek = new Date(y, m - 1, day);
    if (cek.getMonth() !== m - 1) {
      return `${y}-${pad(m)}-28`;
    }
    return `${y}-${pad(m)}-${pad(day)}`;
  };
  const maxIso = $derived(max ?? batasUsiaIso(minAge));

  let digits = $state('');
  let picker = $state(null);
  let touched = $state(false);

  const fromIso = (v) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    return m ? `${m[3]}${m[2]}${m[1]}` : '';
  };
  const toIso = (d) => `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}`;

  function isValidIso(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return false;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return false;
    return iso >= min && iso <= maxIso;
  }

  $effect(() => {
    const incoming = fromIso(value);
    untrack(() => {
      if (value && incoming !== digits) digits = incoming;
      if (!value && digits && valid) digits = '';
    });
  });

  const display = $derived(
    digits.slice(0, 2) +
      (digits.length > 2 ? '/' + digits.slice(2, 4) : '') +
      (digits.length > 4 ? '/' + digits.slice(4, 8) : '')
  );
  const complete = $derived(digits.length === 8);
  const valid = $derived(complete && isValidIso(toIso(digits)));
  const bad = $derived((complete && !valid) || (invalid && !valid));

  const errorText = $derived.by(() => {
    if (!complete || valid) return '';
    const iso = toIso(digits);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.';
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) {
      return 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.';
    }
    if (iso > maxIso) {
      return max
        ? 'Tanggal melebihi batas maksimal yang diizinkan.'
        : `Usia minimal ${minAge} tahun sesuai kepemilikan KTP.`;
    }
    if (iso < min) {
      return 'Tahun lahir tidak boleh sebelum 1900.';
    }
    return 'Tanggal tidak valid. Periksa hari, bulan, dan tahunnya.';
  });

  const preview = $derived.by(() => {
    if (!valid) return '';
    const iso = toIso(digits);
    const [y, m, d] = iso.split('-').map(Number);
    const now = new Date();
    let umur = now.getFullYear() - y;
    if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) umur -= 1;
    const tgl = `${d} ${BULAN[m - 1]} ${y}`;
    return showAge && umur >= 0 ? `${tgl} · ${umur} tahun` : tgl;
  });

  function handleInput(e) {
    touched = true;
    digits = e.target.value.replace(/\D/g, '').slice(0, 8);
    e.target.value = display;
    value = complete && isValidIso(toIso(digits)) ? toIso(digits) : '';
  }

  function handlePicked(e) {
    const v = e.target.value;
    touched = true;
    if (v) {
      digits = fromIso(v);
      value = isValidIso(v) ? v : '';
    }
  }

  function clearDate() {
    digits = '';
    value = '';
    touched = false;
  }

  function openPicker() {
    if (!picker) return;
    try {
      if (typeof picker.showPicker === 'function') picker.showPicker();
      else picker.focus();
    } catch {
      picker.focus();
    }
  }
</script>

<div>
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
        type="button"
        onclick={openPicker}
        aria-label="Buka kalender"
        title="Pilih dari kalender"
        class="w-11 h-11 rounded-lg flex items-center justify-center text-[#0D4A8C] hover:bg-sky-50 border border-transparent hover:border-sky-200/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D4A8C] transition"
      >
        <Calendar class="w-5 h-5" />
      </button>
    </div>

    <input
      bind:this={picker}
      type="date"
      tabindex="-1"
      aria-hidden="true"
      {min}
      max={maxIso}
      value={valid ? toIso(digits) : ''}
      onchange={handlePicked}
      class="absolute right-2 bottom-0 w-0 h-0 opacity-0 pointer-events-none"
    />
  </div>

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