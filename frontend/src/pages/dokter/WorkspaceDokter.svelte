<!-- frontend/src/pages/dokter/WorkspaceDokter.svelte -->
<script>
  import StatCard from '../../components/StatCard.svelte';
  import EmptyState from '../../components/EmptyState.svelte';
  import { untrack } from 'svelte';
  import { mulaiPolling } from '../../lib/polling.js';
  import {
    Pill,
    Plus,
    Trash2,
    CheckCircle2,
    RefreshCw,
    User,
    Activity,
    FileText,
    History,
    AlertCircle,
    AlertTriangle,
    Save,
    Send,
    Lock,
    Stethoscope,
    Clock,
    ChevronRight,
    ExternalLink,
    Sparkles,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { auth } from '../../lib/auth.svelte.js';
  import { toast } from '../../lib/toast.svelte.js';
  import { scrollToEl, scrollBoxTo } from '../../lib/scroll.js';
  import StatusBadge from '../../components/StatusBadge.svelte';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const DEFAULT_CATATAN_RESEP_LUAR = 'Stok obat puskesmas kosong/menipis, mohon ditebus di apotek luar';
  const SENT_RESEP_STORAGE_KEY = 'medipath_sent_resep_meta';

  const quickPemeriksaanChips = [
    'Keadaan umum baik, kesadaran compos mentis',
    'Tampak sakit ringan, mukosa faring hiperemis',
    'Nyeri tekan lokal (+), pembengkakan ringan',
  ];

  const quickAturanPakaiChips = [
    '3 x 1 sesudah makan',
    '2 x 1 sesudah makan',
    '3 x 1 bila demam/nyeri',
  ];

  const tanggalFormatter = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const toBool = (val) => val === true || val === 1 || String(val).trim() === '1';

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function hasSameAntreanPayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_pendaftaran !== b.id_pendaftaran ||
        a.status_antrean !== b.status_antrean ||
        a.id_rekam_medis !== b.id_rekam_medis ||
        a.id_resep !== b.id_resep ||
        (a.status_penyiapan || '') !== (b.status_penyiapan || '') ||
        (a.keluhan_awal || '') !== (b.keluhan_awal || '') ||
        (a.diagnosis || '') !== (b.diagnosis || '')
      ) {
        return false;
      }
    }
    return true;
  }

  function hasSameObatPayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_obat !== b.id_obat ||
        a.nama_obat !== b.nama_obat ||
        Number(a.stok_tersedia) !== Number(b.stok_tersedia) ||
        (a.satuan || '') !== (b.satuan || '')
      ) {
        return false;
      }
    }
    return true;
  }

  function hasSameRiwayatPayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_rekam_medis !== b.id_rekam_medis ||
        (a.diagnosis || '') !== (b.diagnosis || '') ||
        (a.hasil_pemeriksaan || '') !== (b.hasil_pemeriksaan || '') ||
        (a.tanggal_periksa || '') !== (b.tanggal_periksa || '') ||
        (a.poli_tujuan || '') !== (b.poli_tujuan || '') ||
        (a.no_antrean || '') !== (b.no_antrean || '') ||
        (a.nama_dokter || '') !== (b.nama_dokter || '')
      ) {
        return false;
      }
    }
    return true;
  }

  function loadSentResepMap() {
    try {
      const raw = sessionStorage.getItem(SENT_RESEP_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  // Menyesuaikan tinggi textarea otomatis mengikuti panjang kalimat di desktop & mobile
  function autoResize(node, _value) {
    const resize = () => {
      if (!node) return;
      node.style.height = 'auto';
      const isDesktop = window.innerWidth >= 640;
      const minHeight = isDesktop ? 140 : 120;
      const maxHeight = isDesktop ? 440 : 340;
      const nextHeight = Math.min(Math.max(node.scrollHeight + 2, minHeight), maxHeight);
      node.style.height = `${nextHeight}px`;
    };

    const scheduleResize = () => requestAnimationFrame(resize);

    scheduleResize();
    node.addEventListener('input', resize);
    window.addEventListener('resize', resize);

    return {
      update() {
        scheduleResize();
      },
      destroy() {
        node.removeEventListener('input', resize);
        window.removeEventListener('resize', resize);
      },
    };
  }

  const user = $derived(auth.user);

  let antreanPoli = $state([]);
  let obatList = $state([]);
  let selectedPasien = $state(null);
  let patientSwitching = $state(false);
  let riwayatKlinis = $state([]);
  let riwayatLoading = $state(false);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);

  let savingRm = $state(false);
  let sendingResep = $state(false);
  let saveRmLock = false;
  let sendResepLock = false;
  let resepItemSeq = 0;

  let savedRekamMedisId = $state(null);
  let savedRmSnapshot = $state(null);
  let rmFeedback = $state('');
  let resepFeedback = $state('');
  let apiError = $state('');
  let stokAlert = $state(null);
  let sentResepMap = $state(loadSentResepMap());

  let activeController = null;
  let activeIsSilent = false;
  let riwayatController = null;
  let riwayatReqSeq = 0;
  let hasInitialFetch = false;
  let isDestroyed = false;
  let switchTimer = null;
  let syncedBadgeTimer = null;
  const riwayatCache = new Map();

  // Elemen untuk independent smooth scrolling antara sidebar kiri & panel kanan
  let rightPaneEl = $state(null);
  let tahap1El = $state(null);
  let tahap2El = $state(null);
  let riwayatEl = $state(null);

  let pemeriksaan = $state({
    tekanan_darah: '',
    suhu_tubuh: '',
    berat_badan: '',
    hasil_pemeriksaan: '',
    diagnosis: '',
    catatan_resep_luar: '',
  });

  let resepItems = $state([]);

  function buildRmSnapshot(data) {
    return {
      tekanan_darah: String(data?.tekanan_darah || '').trim(),
      suhu_tubuh: String(data?.suhu_tubuh || '').trim(),
      berat_badan: String(data?.berat_badan || '').trim(),
      hasil_pemeriksaan: String(data?.hasil_pemeriksaan || '').trim(),
      diagnosis: String(data?.diagnosis || '').trim(),
    };
  }

  function syncCatatanResepLuar(items, currentCatatan) {
    const adaResepLuar = items.some((it) => toBool(it.is_resep_luar));
    const trimmed = (currentCatatan || '').trim();

    if (adaResepLuar && !trimmed) {
      return DEFAULT_CATATAN_RESEP_LUAR;
    }
    if (!adaResepLuar && trimmed === DEFAULT_CATATAN_RESEP_LUAR) {
      return '';
    }
    return currentCatatan;
  }

  function applyPatientData(pasien) {
    selectedPasien = pasien || null;
    savedRekamMedisId = pasien?.id_rekam_medis || null;
    rmFeedback = '';
    resepFeedback = '';
    stokAlert = null;

    let td = '';
    let suhu = '';
    let bb = '';
    let hasilText = pasien?.hasil_pemeriksaan || '';

    const vitalMatch = hasilText.match(
      /^\[TD:\s*(.*?)\s*mmHg\s*\|\s*Suhu:\s*(.*?)\s*°C\s*\|\s*BB:\s*(.*?)\s*kg\]\n?([\s\S]*)$/
    );
    if (vitalMatch) {
      td = vitalMatch[1] === '-' ? '' : vitalMatch[1];
      suhu = vitalMatch[2] === '-' ? '' : vitalMatch[2];
      bb = vitalMatch[3] === '-' ? '' : vitalMatch[3];
      hasilText = vitalMatch[4] || '';
    }

    pemeriksaan = {
      tekanan_darah: td,
      suhu_tubuh: suhu,
      berat_badan: bb,
      hasil_pemeriksaan: hasilText,
      diagnosis: pasien?.diagnosis || '',
      catatan_resep_luar: pasien?.catatan_resep_luar || '',
    };
    savedRmSnapshot = pasien?.id_rekam_medis ? buildRmSnapshot(pemeriksaan) : null;
    resepItems = [];
  }

  function selectPatient(pasien, animate = true) {
    const isDifferent = pasien && selectedPasien?.id_pendaftaran !== pasien.id_pendaftaran;

    if (switchTimer) {
      clearTimeout(switchTimer);
      switchTimer = null;
    }

    const resetOrScrollRightPane = () => {
      const pane = rightPaneEl;
      if (!pane) return;
      if (window.innerWidth >= 1024) {
        scrollBoxTo(pane, 0);
      } else if (animate) {
        scrollToEl(pane, { offset: -76 });
      }
    };

    if (animate && isDifferent) {
      patientSwitching = true;
      switchTimer = setTimeout(() => {
        switchTimer = null;
        if (isDestroyed) return;
        applyPatientData(pasien);
        resetOrScrollRightPane();
        requestAnimationFrame(() => {
          if (!isDestroyed) patientSwitching = false;
        });
      }, 130);
    } else {
      patientSwitching = false;
      applyPatientData(pasien);
      if (isDifferent) resetOrScrollRightPane();
    }
  }

  function handleAppendHasilChip(text) {
    if (sudahKirimResep) return;
    const current = pemeriksaan.hasil_pemeriksaan.trim();
    if (!current) {
      pemeriksaan.hasil_pemeriksaan = text;
      return;
    }
    if (current.toLowerCase().includes(text.toLowerCase())) return;
    pemeriksaan.hasil_pemeriksaan = `${current}. ${text}`;
  }

  // Smooth scroll khusus di dalam panel kanan tanpa menggeser sidebar kiri
  function scrollToSection(target) {
    const container = rightPaneEl;
    if (!target) return;

    if (container && window.innerWidth >= 1024) {
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const targetScrollTop = targetRect.top - containerRect.top + container.scrollTop - 12;

      scrollBoxTo(container, targetScrollTop);
    } else {
      scrollToEl(target, { offset: -124 });
    }
  }

  async function fetchRiwayatKlinis(idPasien, { force = false, silent = false } = {}) {
    if (isDestroyed || !idPasien) {
      riwayatKlinis = [];
      riwayatLoading = false;
      return;
    }

    if (!force && riwayatCache.has(idPasien)) {
      const cached = riwayatCache.get(idPasien);
      if (!hasSameRiwayatPayload(riwayatKlinis, cached)) {
        riwayatKlinis = cached;
      }
    } else if (!silent && !riwayatCache.has(idPasien)) {
      riwayatKlinis = [];
      riwayatLoading = true;
    }

    if (riwayatController) {
      riwayatController.abort();
    }

    const controller = new AbortController();
    riwayatController = controller;
    const reqId = ++riwayatReqSeq;

    try {
      const res = await api.get(`/rekam-medis/riwayat/${idPasien}`, {
        signal: controller.signal,
      });

      if (isDestroyed || controller.signal.aborted || reqId !== riwayatReqSeq) return;

      const list = Array.isArray(res.data) ? res.data : [];
      riwayatCache.set(idPasien, list);

      if (selectedPasien?.id_pasien === idPasien && !hasSameRiwayatPayload(riwayatKlinis, list)) {
        riwayatKlinis = list;
      }
    } catch (err) {
      if (isDestroyed || controller.signal.aborted || isAbortError(err)) return;
      if (!riwayatCache.has(idPasien) && selectedPasien?.id_pasien === idPasien) {
        riwayatKlinis = [];
      }
    } finally {
      if (riwayatController === controller) {
        riwayatController = null;
        if (!isDestroyed && reqId === riwayatReqSeq) {
          riwayatLoading = false;
        }
      }
    }
  }

  async function loadWorkspaceData(
    preserveSelection = true,
    silent = false,
    isManualRefresh = false,
    externalSignal = null
  ) {
    if (isDestroyed) return;

    if (silent && (refreshing || (activeController && !activeIsSilent))) {
      return;
    }
    if (isManualRefresh && refreshing) return;

    if (activeController) {
      activeController.abort();
    }

    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    activeController = controller;
    activeIsSilent = silent;
    const startedAt = Date.now();

    if (isManualRefresh) {
      refreshing = true;
      justRefreshed = false;
      if (syncedBadgeTimer) {
        clearTimeout(syncedBadgeTimer);
        syncedBadgeTimer = null;
      }
    }

    if (!silent) {
      loading = true;
      apiError = '';
    }

    try {
      const [antreanRes, obatRes] = await Promise.all([
        api.get('/rekam-medis/antrean-poli', { signal: controller.signal }),
        api.get('/resep/stok-obat', { signal: controller.signal }),
      ]);

      if (isDestroyed || controller.signal.aborted) return;

      if (isManualRefresh) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 340) {
          await new Promise((resolve) => setTimeout(resolve, 340 - elapsed));
        }
        if (isDestroyed || controller.signal.aborted) return;
      }

      const listAntrean = Array.isArray(antreanRes.data) ? antreanRes.data : [];
      const listObat = Array.isArray(obatRes.data) ? obatRes.data : [];

      if (!hasInitialFetch || !hasSameAntreanPayload(antreanPoli, listAntrean)) {
        antreanPoli = listAntrean;
      }
      if (!hasInitialFetch || !hasSameObatPayload(obatList, listObat)) {
        obatList = listObat;
      }
      hasInitialFetch = true;

      if (apiError) apiError = '';

      const currentSelected = selectedPasien;
      if (listAntrean.length > 0) {
        if (!preserveSelection || !currentSelected) {
          const aktif =
            listAntrean.find((p) => ['Diperiksa', 'Dipanggil', 'Menunggu'].includes(p.status_antrean)) ||
            listAntrean[0];
          selectPatient(aktif, false);
        } else {
          const refreshed = listAntrean.find((p) => p.id_pendaftaran === currentSelected.id_pendaftaran);
          if (refreshed) {
            selectedPasien = refreshed;
            if (refreshed.id_rekam_medis && (!savedRekamMedisId || savedRekamMedisId === true)) {
              savedRekamMedisId = refreshed.id_rekam_medis;
              if (!savedRmSnapshot) {
                savedRmSnapshot = buildRmSnapshot(pemeriksaan);
              }
            }
            if (refreshed.id_pasien) {
              fetchRiwayatKlinis(refreshed.id_pasien, { force: true, silent: true });
            }
          } else {
            selectPatient(listAntrean[0], false);
          }
        }
      } else {
        selectedPasien = null;
      }

      if (isManualRefresh) {
        justRefreshed = true;
        syncedBadgeTimer = setTimeout(() => {
          justRefreshed = false;
          syncedBadgeTimer = null;
        }, 1400);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;
      if (!silent) {
        apiError = err.response?.data?.message || 'Gagal memuat data poliklinik.';
      }
    } finally {
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      if (activeController === controller) {
        activeController = null;
        activeIsSilent = false;
        if (!isDestroyed) {
          if (!silent) loading = false;
          if (isManualRefresh) refreshing = false;
        }
      }
    }
  }

  $effect(() => {
    isDestroyed = false;
    untrack(() => loadWorkspaceData(false, false, false));

    let stopPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        stopPolling = mulaiPolling(
          (signal) => loadWorkspaceData(true, true, false, signal),
          POLL_INTERVAL_MS
        );
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (stopPolling) stopPolling();
      if (switchTimer) clearTimeout(switchTimer);
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (activeController) activeController.abort();
      if (riwayatController) riwayatController.abort();
    };
  });

  const idPasienTerpilih = $derived(selectedPasien?.id_pasien);

  $effect(() => {
    const idPasien = idPasienTerpilih;
    untrack(() => {
      if (!idPasien) {
        riwayatKlinis = [];
        riwayatLoading = false;
        return;
      }
      fetchRiwayatKlinis(idPasien, { force: true, silent: false });
    });
  });

  // TAHAP 1 (MOD-03): Simpan Catatan Pemeriksaan & Rekam Medis
  async function handleSimpanRekamMedis(e) {
    e.preventDefault();
    if (!selectedPasien || savingRm || saveRmLock) return;
    rmFeedback = '';

    if (sudahKirimResep) {
      toast.warning(
        'Catatan rekam medis terkunci karena resep digital untuk kunjungan ini sudah dikirim.',
        'Kunjungan Sudah Selesai'
      );
      return;
    }

    if (savedRekamMedisId && !hasRmChanges) {
      toast.warning(
        'Catatan rekam medis untuk pasien ini sudah tersimpan dan tidak ada perubahan baru.',
        'Rekam Medis Sudah Tersimpan'
      );
      return;
    }

    if (!pemeriksaan.hasil_pemeriksaan.trim() || !pemeriksaan.diagnosis.trim()) {
      toast.warning(
        'Hasil pemeriksaan dan diagnosis dokter wajib diisi sebelum disimpan.',
        'Data Pemeriksaan Belum Lengkap'
      );
      return;
    }

    const vitalPrefix = `[TD: ${pemeriksaan.tekanan_darah.trim() || '-'} mmHg | Suhu: ${
      pemeriksaan.suhu_tubuh.trim() || '-'
    } °C | BB: ${pemeriksaan.berat_badan.trim() || '-'} kg]`;
    const rawHasil = pemeriksaan.hasil_pemeriksaan.trim();
    const hasilFinal = rawHasil.startsWith('[TD:') ? rawHasil : `${vitalPrefix}\n${rawHasil}`;

    saveRmLock = true;
    savingRm = true;
    try {
      const pasienId = selectedPasien.id_pasien;
      const res = await api.post('/rekam-medis/simpan', {
        id_pendaftaran: selectedPasien.id_pendaftaran,
        keluhan_utama: selectedPasien.keluhan_awal || '-',
        hasil_pemeriksaan: hasilFinal,
        diagnosis: pemeriksaan.diagnosis.trim(),
      });

      const idRm =
        res.data?.id_rekam_medis ??
        res.data?.data?.id_rekam_medis ??
        selectedPasien.id_rekam_medis ??
        true;
      const msg =
        res.data?.message ||
        'Catatan pemeriksaan klinis berhasil disimpan. Lanjutkan menyusun resep digital di bawah.';
      savedRekamMedisId = idRm;
      savedRmSnapshot = buildRmSnapshot(pemeriksaan);
      rmFeedback = msg;

      if (pasienId) {
        riwayatCache.delete(pasienId);
      }

      toast.success(msg, 'Rekam Medis Tersimpan');
      await Promise.all([
        loadWorkspaceData(true, true, false),
        pasienId ? fetchRiwayatKlinis(pasienId, { force: true, silent: true }) : Promise.resolve(),
      ]);
      if (selectedPasien?.id_rekam_medis) {
        savedRekamMedisId = selectedPasien.id_rekam_medis;
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan catatan rekam medis.');
    } finally {
      saveRmLock = false;
      savingRm = false;
    }
  }

  // TAHAP 2 (MOD-04): Tambah Item Obat
  function handleAddObatItem() {
    if (obatList.length === 0) {
      toast.warning(
        'Daftar obat apotek belum tersedia. Segarkan halaman terlebih dahulu.',
        'Data Obat Kosong'
      );
      return;
    }

    const defaultObat = obatList.find((o) => Number(o.stok_tersedia) > 0) || obatList[0];
    stokAlert = null;
    resepFeedback = '';

    resepItems = [
      ...resepItems,
      {
        _uid: ++resepItemSeq,
        id_obat: defaultObat ? String(defaultObat.id_obat) : '',
        nama_obat: defaultObat ? defaultObat.nama_obat : '',
        jumlah: 10,
        aturan_pakai: '3 x 1 sesudah makan',
        is_resep_luar: false,
      },
    ];
  }

  function handleChangeObatItem(index, field, value) {
    stokAlert = null;
    resepFeedback = '';

    const nextItems = resepItems.map((item, idx) => {
      if (idx !== index) return item;
      if (field === 'id_obat') {
        const found = obatMap.get(String(value));
        return {
          ...item,
          id_obat: String(value),
          nama_obat: found ? found.nama_obat : item.nama_obat,
        };
      }
      if (field === 'is_resep_luar') {
        return { ...item, is_resep_luar: toBool(value) };
      }
      return { ...item, [field]: value };
    });

    resepItems = nextItems;

    if (field === 'is_resep_luar') {
      pemeriksaan.catatan_resep_luar = syncCatatanResepLuar(nextItems, pemeriksaan.catatan_resep_luar);
    }
  }

  function handleRemoveObatItem(index) {
    stokAlert = null;
    const nextItems = resepItems.filter((_, idx) => idx !== index);
    resepItems = nextItems;
    pemeriksaan.catatan_resep_luar = syncCatatanResepLuar(nextItems, pemeriksaan.catatan_resep_luar);
  }

  async function handleKirimResepDigital(e) {
    e.preventDefault();
    if (!selectedPasien || sendingResep || sendResepLock) return;
    stokAlert = null;
    resepFeedback = '';

    if (!savedRekamMedisId) {
      toast.warning(
        'Simpan catatan pemeriksaan dan diagnosis terlebih dahulu pada Tahap 1.',
        'Tahap 1 Belum Selesai'
      );
      return;
    }
    if (resepItems.length === 0) {
      toast.warning('Tambahkan minimal satu jenis obat ke dalam resep digital.', 'Resep Masih Kosong');
      return;
    }

    const isSemuaResepLuar = resepItems.every((it) => toBool(it.is_resep_luar));
    const adaResepLuar = resepItems.some((it) => toBool(it.is_resep_luar));
    const catatanFinal = adaResepLuar
      ? pemeriksaan.catatan_resep_luar.trim() || DEFAULT_CATATAN_RESEP_LUAR
      : pemeriksaan.catatan_resep_luar.trim() || null;

    const prevPasienId = selectedPasien.id_pasien;
    const prevPendaftaranId = selectedPasien.id_pendaftaran;

    sendResepLock = true;
    sendingResep = true;
    try {
      const res = await api.post('/resep/kirim', {
        id_rekam_medis: savedRekamMedisId,
        id_pendaftaran: prevPendaftaranId,
        catatan_resep_luar: catatanFinal,
        items: resepItems.map((it) => ({
          id_obat: Number(it.id_obat),
          jumlah: Number(it.jumlah),
          aturan_pakai: it.aturan_pakai.trim() || '3 x 1 sesudah makan',
          is_resep_luar: toBool(it.is_resep_luar),
        })),
      });

      const updatedMeta = {
        ...sentResepMap,
        [prevPendaftaranId]: {
          isSemuaResepLuar,
          adaResepLuar,
          catatan_resep_luar: catatanFinal || '',
        },
      };
      sentResepMap = updatedMeta;
      try {
        sessionStorage.setItem(SENT_RESEP_STORAGE_KEY, JSON.stringify(updatedMeta));
      } catch {
        // Abaikan jika storage penuh
      }

      const msg = isSemuaResepLuar
        ? 'Resep luar berhasil dicatat dan salinan resep diteruskan ke Apotek.'
        : adaResepLuar
          ? 'Resep dikirim: obat tersedia diproses Unit Farmasi dan item Resep Luar dicatat.'
          : res.data?.message ||
            'Resep digital berhasil dikirim ke Apotek dan status pasien diperbarui menjadi Selesai.';

      resepFeedback = msg;
      resepItems = [];
      if (prevPasienId) {
        riwayatCache.delete(prevPasienId);
      }

      toast.success(msg, isSemuaResepLuar ? 'Resep Luar Tercatat' : 'Resep Digital Terkirim');
      await loadWorkspaceData(false, true, false);

      const activePasienId = selectedPasien?.id_pasien || prevPasienId;
      if (activePasienId) {
        riwayatCache.delete(activePasienId);
        await fetchRiwayatKlinis(activePasienId, { force: true, silent: true });
      }
    } catch (err) {
      const errData = err.response?.data;
      if (errData?.code === 'STOK_TIDAK_MENCUKUPI') {
        stokAlert = {
          message: errData.message,
          details: Array.isArray(errData.details) ? errData.details : [],
        };
        toast.warning(errData.message, 'Stok Obat Apotek Tidak Mencukupi');
      } else {
        toast.error(errData?.message || 'Gagal mengirim resep digital ke apotek.');
      }
    } finally {
      sendResepLock = false;
      sendingResep = false;
    }
  }

  const safeAntreanPoli = $derived(Array.isArray(antreanPoli) ? antreanPoli : []);

  const antreanSummary = $derived.by(() => {
    const aktif = [];
    const selesai = [];
    let menungguCount = 0;
    let diperiksaCount = 0;

    for (let i = 0; i < safeAntreanPoli.length; i++) {
      const p = safeAntreanPoli[i];
      if (p.status_antrean === 'Selesai') {
        selesai.push(p);
      } else {
        aktif.push(p);
        if (p.status_antrean === 'Menunggu') {
          menungguCount++;
        } else if (p.status_antrean === 'Dipanggil' || p.status_antrean === 'Diperiksa') {
          diperiksaCount++;
        }
      }
    }

    return {
      aktif,
      selesai,
      menungguCount,
      diperiksaCount,
      selesaiCount: selesai.length,
    };
  });

  const antreanAktif = $derived(antreanSummary.aktif);
  const antreanSelesai = $derived(antreanSummary.selesai);
  const obatMap = $derived(new Map(obatList.map((o) => [String(o.id_obat), o])));

  const sudahKirimResep = $derived(Boolean(selectedPasien?.id_resep));
  const resepMeta = $derived(selectedPasien ? sentResepMap[selectedPasien.id_pendaftaran] || {} : {});

  const hasRmChanges = $derived.by(() => {
    if (!savedRekamMedisId || !savedRmSnapshot) return true;
    const current = buildRmSnapshot(pemeriksaan);
    return (
      current.tekanan_darah !== savedRmSnapshot.tekanan_darah ||
      current.suhu_tubuh !== savedRmSnapshot.suhu_tubuh ||
      current.berat_badan !== savedRmSnapshot.berat_badan ||
      current.hasil_pemeriksaan !== savedRmSnapshot.hasil_pemeriksaan ||
      current.diagnosis !== savedRmSnapshot.diagnosis
    );
  });

  const isResepTerkirimSemuaLuar = $derived(
    selectedPasien?.is_semua_resep_luar !== undefined && selectedPasien?.is_semua_resep_luar !== null
      ? toBool(selectedPasien.is_semua_resep_luar)
      : toBool(resepMeta.isSemuaResepLuar)
  );

  const isResepTerkirimAdaLuar = $derived(
    selectedPasien?.ada_resep_luar !== undefined && selectedPasien?.ada_resep_luar !== null
      ? toBool(selectedPasien.ada_resep_luar)
      : toBool(resepMeta.adaResepLuar)
  );

  const catatanResepTersimpan = $derived(
    selectedPasien?.catatan_resep_luar || resepMeta.catatan_resep_luar || ''
  );

  function pasienSelesaiSemuaLuar(pasien) {
    const meta = sentResepMap[pasien.id_pendaftaran] || {};
    return pasien.is_semua_resep_luar !== undefined && pasien.is_semua_resep_luar !== null
      ? toBool(pasien.is_semua_resep_luar)
      : toBool(meta.isSemuaResepLuar);
  }

  function formatTanggal(val) {
    if (!val) return '-';
    const dt = new Date(val);
    return Number.isNaN(dt.getTime()) ? String(val) : tanggalFormatter.format(dt);
  }
</script>

<div class="min-h-screen lg:min-h-0 lg:h-[calc(100dvh-var(--topbar-h,4rem))] lg:overflow-hidden bg-clinical-grid flex flex-col">
  <main
    id="konten-utama"
    tabindex="-1"
    class="flex-1 lg:min-h-0 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-5 pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:pb-5 flex flex-col gap-4"
  >
    <!-- Header Atas Workspace Dokter -->
    <div
      class="shrink-0 bg-white border border-slate-200/90 rounded-2xl px-4 sm:px-5 py-3.5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span class="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-tealMed">
            <Activity class="w-3.5 h-3.5 heartbeat-icon shrink-0" aria-hidden="true" />
            <span>Ruang Pemeriksaan • {user?.poli || 'Poli Umum'}</span>
          </span>
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-[11px] font-semibold text-muted">
            <span class="live-dot shrink-0"></span>
            <span>Real Time</span>
          </span>
        </div>
        <h1 class="font-heading text-lg sm:text-xl font-bold text-ink mt-1">
          Workspace Pemeriksaan & Resep Digital
        </h1>
      </div>

      <button
        type="button"
        onclick={() => loadWorkspaceData(true, false, true)}
        disabled={refreshing}
        aria-busy={refreshing}
        class="min-h-[44px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.98] shadow-2xs shrink-0 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:opacity-75 disabled:cursor-wait {justRefreshed
          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
          : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 hover:border-tealMed/50 hover:-translate-y-0.5'}"
      >
        {#if justRefreshed && !refreshing}
          <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>Real Time</span>
        {:else}
          <RefreshCw
            aria-hidden="true"
            class="w-4 h-4 text-tealMed shrink-0 {refreshing ? 'animate-spin motion-reduce:animate-none' : ''}"
          />
          <span>{refreshing ? 'Menyegarkan...' : 'Perbarui Antrean Poli'}</span>
        {/if}
      </button>
    </div>

    {#if apiError}
      <div
        role="alert"
        class="shrink-0 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-center gap-2.5"
      >
        <AlertCircle class="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
        <span>{apiError}</span>
      </div>
    {/if}

    {#if loading && safeAntreanPoli.length === 0}
      <div class="flex-1 grid grid-cols-1 lg:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] gap-4 lg:gap-5">
        <div
          class="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 space-y-3 animate-pulse motion-reduce:animate-none"
        >
          <div class="h-5 w-40 bg-slate-200 rounded-lg"></div>
          <div class="h-20 bg-slate-100 rounded-2xl"></div>
          <div class="h-20 bg-slate-100 rounded-2xl"></div>
        </div>
        <div
          class="bg-white border border-slate-200/90 rounded-3xl p-5 sm:p-6 space-y-4 animate-pulse motion-reduce:animate-none"
        >
          <div class="h-28 bg-slate-200 rounded-2xl"></div>
          <div class="h-44 bg-slate-100 rounded-2xl"></div>
          <div class="h-36 bg-slate-100 rounded-2xl"></div>
        </div>
      </div>
    {:else}
      <div class="flex-1 lg:min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(320px,360px)_minmax(0,1fr)] gap-4 lg:gap-5 items-stretch">
        <!-- SIDEBAR KIRI: Daftar Antrean & Navigasi Desktop -->
        <aside
          aria-label="Daftar Antrean & Navigasi Pemeriksaan"
          class="min-w-0 lg:h-full lg:overflow-y-auto lg:pr-1.5 scroll-smooth space-y-4 lg:pb-10"
        >
          <!-- Kartu Ringkasan Status Antrean Poli -->
          <div class="bg-white border border-slate-200/90 rounded-3xl p-3 shadow-card grid grid-cols-3 gap-2">
            <div class="min-w-0 transition-transform duration-200 hover:-translate-y-0.5">
              <StatCard
                compact
                tone="amber"
                label="Menunggu"
                value={antreanSummary.menungguCount}
              />
            </div>
            <div class="min-w-0 transition-transform duration-200 hover:-translate-y-0.5">
              <StatCard
                compact
                tone="aqua"
                label="Diperiksa"
                value={antreanSummary.diperiksaCount}
              />
            </div>
            <div class="min-w-0 transition-transform duration-200 hover:-translate-y-0.5">
              <StatCard compact tone="emerald" label="Selesai" value={antreanSummary.selesaiCount} />
            </div>
          </div>

          <!-- Daftar Pasien Menunggu / Diperiksa -->
          <div class="bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden">
            <div class="px-4 sm:px-5 py-3.5 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/60">
              <div class="flex items-center gap-2 min-w-0">
                <Stethoscope class="w-4 h-4 text-tealMed shrink-0" aria-hidden="true" />
                <h2 class="font-heading font-bold text-sm sm:text-base text-ink truncate">
                  Menunggu / Diperiksa
                </h2>
              </div>
              <span
                class="px-2.5 py-0.5 rounded-full bg-tealMed-light border border-teal-200 text-tealMed font-mono text-xs font-bold shrink-0"
              >
                {antreanAktif.length}
              </span>
            </div>

            {#if antreanAktif.length === 0}
              <div class="p-3">
                <EmptyState
                  compact
                  icon={Clock}
                  title="Antrean aktif kosong"
                  desc="Belum ada pasien menunggu di {user?.poli || 'Poli Umum'}."
                />
              </div>
            {:else}
              <div class="p-2.5 space-y-2 max-h-[20rem] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible">
                {#each antreanAktif as pasien (pasien.id_pendaftaran)}
                  {@const isSelected = selectedPasien?.id_pendaftaran === pasien.id_pendaftaran}
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onclick={() => selectPatient(pasien)}
                    class="group w-full text-left p-3.5 rounded-2xl border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] {isSelected
                      ? 'bg-tealMed-light/90 border-tealMed shadow-xs ring-2 ring-tealMed/15'
                      : 'bg-white border-slate-200/80 hover:border-teal-300 hover:bg-slate-50/80 hover:-translate-y-0.5'}"
                  >
                    <div class="flex items-center justify-between gap-2 mb-1.5">
                      <span
                        class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border font-mono font-bold text-xs shrink-0 whitespace-nowrap transition-colors {isSelected
                          ? 'bg-tealMed text-white border-tealMed shadow-2xs'
                          : 'bg-teal-50/80 border-teal-200 text-tealMed group-hover:bg-tealMed group-hover:text-white group-hover:border-tealMed'}"
                      >
                        {#if isSelected}
                          <span class="w-1.5 h-1.5 rounded-full bg-amber-300"></span>
                        {/if}
                        <span>{pasien.no_antrean}</span>
                      </span>
                      <StatusBadge status={pasien.status_antrean} />
                    </div>

                    <p class="font-heading font-bold text-sm text-ink leading-snug break-words">
                      {pasien.nama_lengkap}
                    </p>
                    <p class="text-xs text-slate-600 line-clamp-2 mt-1 leading-relaxed break-words">
                      {pasien.keluhan_awal}
                    </p>
                  </button>
                {/each}
              </div>
            {/if}
          </div>

          <!-- Daftar Pasien Selesai Diperiksa -->
          {#if antreanSelesai.length > 0}
            <div class="bg-white border border-slate-200/90 rounded-3xl shadow-card overflow-hidden">
              <div
                class="px-4 sm:px-5 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-emerald-50/50"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <CheckCircle2 class="w-3.5 h-3.5 text-emeraldMed shrink-0" aria-hidden="true" />
                  <h2 class="font-heading font-bold text-xs uppercase tracking-wider text-emerald-900 truncate">
                    Selesai Diperiksa
                  </h2>
                </div>
                <span
                  class="px-2 py-0.5 rounded-full bg-emerald-100/80 text-emerald-800 font-mono text-xs font-bold shrink-0"
                >
                  {antreanSelesai.length}
                </span>
              </div>

              <div class="p-2.5 space-y-1.5 max-h-[15rem] overflow-y-auto overscroll-contain lg:max-h-none lg:overflow-visible">
                {#each antreanSelesai as pasien (pasien.id_pendaftaran)}
                  {@const isSelected = selectedPasien?.id_pendaftaran === pasien.id_pendaftaran}
                  {@const pasienSemuaLuar = pasienSelesaiSemuaLuar(pasien)}
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onclick={() => selectPatient(pasien)}
                    class="cv-auto w-full text-left p-3 rounded-2xl border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.985] {isSelected
                      ? 'bg-emerald-50/90 border-emeraldMed shadow-2xs ring-2 ring-emerald-500/15'
                      : 'bg-white border-slate-200/70 hover:bg-slate-50 hover:border-slate-300 hover:-translate-y-0.5'}"
                  >
                    <div class="flex items-center justify-between gap-2 mb-1">
                      <span
                        class="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-mono font-bold text-[11px] text-slate-700 shrink-0 whitespace-nowrap"
                      >
                        {pasien.no_antrean}
                      </span>
                      <StatusBadge status="Selesai" />
                    </div>
                    <p class="font-semibold text-xs text-ink leading-snug break-words">
                      {pasien.nama_lengkap}
                    </p>
                    <p class="text-[11px] text-muted truncate mt-0.5">
                      {pasien.id_resep
                        ? pasienSemuaLuar
                          ? 'Resep Luar (Salinan)'
                          : `Resep: ${pasien.status_penyiapan || 'Sedang Disiapkan'}`
                        : 'Selesai diperiksa'}
                    </p>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <!-- Navigasi Cepat Tahap Pemeriksaan (Khusus Desktop Sidebar) -->
          {#if selectedPasien}
            <div class="hidden lg:block bg-white border border-slate-200/90 rounded-3xl p-4 shadow-card space-y-2">
              <p class="px-1 text-[11px] font-bold uppercase tracking-wider text-muted">
                Navigasi Panel Pemeriksaan
              </p>

              <button
                type="button"
                onclick={() => scrollToSection(tahap1El)}
                class="group w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl bg-tealMed-light/60 hover:bg-tealMed-light border border-teal-200/80 text-left transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    class="w-7 h-7 rounded-xl bg-tealMed text-white flex items-center justify-center shrink-0 shadow-2xs"
                  >
                    <FileText class="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-ink truncate">1. Pemeriksaan & Rekam Medis</p>
                    <p class="text-[10px] text-tealMed font-semibold">
                      {savedRekamMedisId ? 'Sudah tersimpan ✓' : 'Perlu diisi'}
                    </p>
                  </div>
                </div>
                <ChevronRight class="w-4 h-4 text-tealMed shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onclick={() => scrollToSection(tahap2El)}
                class="group w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl bg-sky-50/70 hover:bg-sky-100/70 border border-sky-200/80 text-left transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    class="w-7 h-7 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-2xs"
                  >
                    <Pill class="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-ink truncate">2. Resep Digital & Stok</p>
                    <p class="text-[10px] text-sky-700 font-semibold">
                      {sudahKirimResep ? 'Resep terkirim ✓' : savedRekamMedisId ? 'Siap disusun' : 'Menunggu Tahap 1'}
                    </p>
                  </div>
                </div>
                <ChevronRight class="w-4 h-4 text-sky-600 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onclick={() => scrollToSection(riwayatEl)}
                class="group w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-2xl bg-amber-50/70 hover:bg-amber-100/70 border border-amber-200/80 text-left transition-all duration-200 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98]"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <span
                    class="w-7 h-7 rounded-xl bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-2xs"
                  >
                    <History class="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <div class="min-w-0">
                    <p class="text-xs font-bold text-ink truncate">3. Riwayat Klinis ({riwayatKlinis.length})</p>
                    <p class="text-[10px] text-amber-800 font-semibold">Kunjungan sebelumnya</p>
                  </div>
                </div>
                <ChevronRight class="w-4 h-4 text-amber-700 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              </button>
            </div>
          {/if}
        </aside>

        <!-- PANEL KANAN: Formulir Pemeriksaan Medis & Resep Digital -->
        <section
          bind:this={rightPaneEl}
          aria-label="Formulir Pemeriksaan Medis & Resep Digital"
          class="relative min-w-0 lg:h-full lg:overflow-y-auto lg:pr-1.5 scroll-smooth space-y-4 sm:space-y-5 lg:pb-12 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] {patientSwitching
            ? 'opacity-65 translate-y-1.5 scale-[0.995]'
            : 'opacity-100 translate-y-0 scale-100'}"
        >
          {#if !selectedPasien}
            <div class="lg:h-full flex">
              <div class="flex-1 flex">
                <EmptyState
                  title="Belum ada pasien dipilih"
                  desc="Pilih pasien dari daftar antrean poliklinik untuk mulai mencatat pemeriksaan medis dan menyusun resep digital."
                  icon={Stethoscope}
                />
              </div>
            </div>
          {:else}
            <!-- Bilah Lompat Cepat Sticky (Khusus Mobile / Tablet < lg) -->
            <nav
              aria-label="Lompat ke bagian pemeriksaan"
              class="lg:hidden sticky top-2 z-20 grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-white border border-slate-200/90 shadow-card"
            >
              <button
                type="button"
                onclick={() => scrollToSection(tahap1El)}
                class="min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl bg-tealMed-light/80 hover:bg-tealMed-light text-tealMed text-[11px] font-bold transition-colors active:scale-[0.98]"
              >
                <FileText class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">1. Medis{savedRekamMedisId ? ' ✓' : ''}</span>
              </button>
              <button
                type="button"
                onclick={() => scrollToSection(tahap2El)}
                class="min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100/80 text-sky-700 text-[11px] font-bold transition-colors active:scale-[0.98]"
              >
                <Pill class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">2. Resep{sudahKirimResep ? ' ✓' : ''}</span>
              </button>
              <button
                type="button"
                onclick={() => scrollToSection(riwayatEl)}
                class="min-h-[38px] min-w-0 inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100/80 text-amber-800 text-[11px] font-bold transition-colors active:scale-[0.98]"
              >
                <History class="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">3. Riwayat ({riwayatKlinis.length})</span>
              </button>
            </nav>

            <!-- Header Identitas Pasien dengan Efek Denyut Jantung (ECG) -->
            <div
              class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white p-5 sm:p-6 shadow-card border border-sky-400/20"
            >
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.18),transparent_55%)]"
              ></div>
              <div
                aria-hidden="true"
                class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_bottom_left,rgba(103,232,249,0.12),transparent_50%)]"
              ></div>

              <!-- Gelombang ECG ditempatkan di ruang tengah-kanan agar tidak menabrak lencana Selesai maupun kotak Keluhan Awal -->
              <svg
                aria-hidden="true"
                viewBox="0 0 720 100"
                preserveAspectRatio="none"
                class="pointer-events-none absolute top-2 left-16 right-4 sm:left-20 sm:right-36 h-16 sm:h-[72px] opacity-80"
              >
                <defs>
                  <linearGradient id="dokter-ecg-pulse-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stop-color="#38BDF8" stop-opacity="0" />
                    <stop offset="25%" stop-color="#7DD3FC" stop-opacity="0.65" />
                    <stop offset="65%" stop-color="#34D399" stop-opacity="0.9" />
                    <stop offset="88%" stop-color="#A7F3D0" stop-opacity="0.55" />
                    <stop offset="100%" stop-color="#A7F3D0" stop-opacity="0" />
                  </linearGradient>
                </defs>

                <path
                  d="M0 58 L210 58 L226 58 L236 44 L246 70 L256 18 L268 84 L280 38 L290 58 L440 58 L456 58 L466 42 L476 72 L486 14 L498 86 L510 36 L520 58 L720 58"
                  fill="none"
                  stroke="rgba(186, 230, 253, 0.14)"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />

                <path
                  class="ecg-trace-line"
                  d="M0 58 L210 58 L226 58 L236 44 L246 70 L256 18 L268 84 L280 38 L290 58 L440 58 L456 58 L466 42 L476 72 L486 14 L498 86 L510 36 L520 58 L720 58"
                  fill="none"
                  stroke="url(#dokter-ecg-pulse-grad)"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>

              <div class="relative z-10 flex flex-col gap-3.5 sm:gap-4">
                <div class="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div class="flex items-start gap-3 sm:gap-3.5 min-w-0 flex-1">
                    <div class="relative shrink-0">
                      <div
                        class="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white/15 border border-white/30 flex items-center justify-center shadow-inner"
                      >
                        <User class="w-5 h-5 sm:w-6 sm:h-6 text-sky-100" aria-hidden="true" />
                      </div>
                      <span
                        aria-hidden="true"
                        class="absolute -bottom-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-lg bg-emerald-500 border-2 border-[#0B4382] flex items-center justify-center shadow-xs"
                      >
                        <Activity class="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white heartbeat-icon" />
                      </span>
                    </div>

                    <div class="min-w-0 flex-1">
                      <div class="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span
                          class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-400/20 border border-sky-300/30 font-mono text-xs font-extrabold tracking-wide text-sky-100 shrink-0 whitespace-nowrap"
                        >
                          <Activity class="w-3.5 h-3.5 text-emerald-300 heartbeat-icon" aria-hidden="true" />
                          <span>{selectedPasien.no_antrean}</span>
                        </span>
                        <span class="text-[11px] font-mono text-sky-100/90 bg-white/10 border border-white/15 px-2.5 py-0.5 rounded-full break-all">
                          NIK: {selectedPasien.nik || '-'}
                        </span>
                      </div>
                      <h2 class="font-heading text-base sm:text-xl font-extrabold text-white mt-1.5 leading-snug break-words">
                        {selectedPasien.nama_lengkap}
                      </h2>
                    </div>
                  </div>

                  <div class="self-start shrink-0">
                    <StatusBadge status={selectedPasien.status_antrean} />
                  </div>
                </div>

                <!-- Kotak Keluhan Awal Pasien (Transparan dengan Kontras Teks Jelas) -->
                <div
                  class="rounded-2xl bg-white/10 border border-white/25 px-3.5 sm:px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3"
                >
                  <p class="min-w-0 flex-1 text-xs sm:text-[13px] text-white leading-relaxed break-words">
                    <span class="font-semibold text-sky-200">Keluhan Awal:</span>
                    <strong class="font-bold text-white ml-1">{selectedPasien.keluhan_awal}</strong>
                  </p>
                  <span class="text-xs font-bold text-emerald-200 tracking-wide shrink-0">
                    {user?.poli || 'Poliklinik'}
                  </span>
                </div>
              </div>
            </div>

            <!-- TAHAP 1: MOD-03 PEMERIKSAAN KLINIS & REKAM MEDIS -->
            <form
              bind:this={tahap1El}
              onsubmit={handleSimpanRekamMedis}
              class="scroll-mt-16 lg:scroll-mt-4 bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-6 shadow-card space-y-4 sm:space-y-5 transition-shadow duration-200 hover:shadow-md"
            >
              <div
                class="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-slate-100"
              >
                <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-tealMed min-w-0">
                  <span class="w-6 h-6 rounded-lg bg-tealMed-light border border-teal-200 flex items-center justify-center shrink-0">
                    <FileText class="w-3.5 h-3.5 text-tealMed" aria-hidden="true" />
                  </span>
                  <span class="leading-snug">Tahap 1 • Catatan Pemeriksaan & Rekam Medis (MOD-03)</span>
                </div>
                {#if savedRekamMedisId}
                  <span
                    class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emeraldMed text-[11px] font-bold shrink-0"
                  >
                    <CheckCircle2 class="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rekam Medis Tersimpan</span>
                  </span>
                {/if}
              </div>

              {#if rmFeedback}
                <div
                  class="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start sm:items-center gap-2"
                >
                  <CheckCircle2 class="w-4 h-4 text-emeraldMed shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                  <span>{rmFeedback}</span>
                </div>
              {/if}

              <div class="space-y-2.5">
                <div class="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <Activity class="w-3.5 h-3.5 text-tealMed shrink-0" aria-hidden="true" />
                  <span>Tanda Vital Pasien (Opsional)</span>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                  <div
                    class="min-w-0 p-3 sm:p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/90 transition-all duration-200 hover:border-teal-300 focus-within:-translate-y-0.5 focus-within:bg-white focus-within:border-tealMed focus-within:ring-2 focus-within:ring-tealMed/15"
                  >
                    <div class="flex items-center justify-between gap-1.5 mb-1.5">
                      <label for="vital-td" class="text-xs sm:text-[11px] font-bold text-slate-700 truncate">
                        Tekanan Darah
                      </label>
                      <span class="text-[10px] font-mono font-semibold text-tealMed bg-teal-50 px-1.5 py-0.5 rounded shrink-0">
                        mmHg
                      </span>
                    </div>
                    <input
                      id="vital-td"
                      type="text"
                      placeholder="120/80"
                      disabled={sudahKirimResep}
                      bind:value={pemeriksaan.tekanan_darah}
                      class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-base sm:text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-tealMed disabled:bg-slate-100 disabled:text-slate-500 transition-all"
                    />
                  </div>

                  <div
                    class="min-w-0 p-3 sm:p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/90 transition-all duration-200 hover:border-teal-300 focus-within:-translate-y-0.5 focus-within:bg-white focus-within:border-tealMed focus-within:ring-2 focus-within:ring-tealMed/15"
                  >
                    <div class="flex items-center justify-between gap-1.5 mb-1.5">
                      <label for="vital-suhu" class="text-xs sm:text-[11px] font-bold text-slate-700 truncate">
                        Suhu Tubuh
                      </label>
                      <span class="text-[10px] font-mono font-semibold text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded shrink-0">
                        °C
                      </span>
                    </div>
                    <input
                      id="vital-suhu"
                      type="text"
                      inputmode="decimal"
                      placeholder="36.5"
                      disabled={sudahKirimResep}
                      bind:value={pemeriksaan.suhu_tubuh}
                      class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-base sm:text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-tealMed disabled:bg-slate-100 disabled:text-slate-500 transition-all"
                    />
                  </div>

                  <div
                    class="min-w-0 p-3 sm:p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/90 transition-all duration-200 hover:border-teal-300 focus-within:-translate-y-0.5 focus-within:bg-white focus-within:border-tealMed focus-within:ring-2 focus-within:ring-tealMed/15"
                  >
                    <div class="flex items-center justify-between gap-1.5 mb-1.5">
                      <label for="vital-bb" class="text-xs sm:text-[11px] font-bold text-slate-700 truncate">
                        Berat Badan
                      </label>
                      <span class="text-[10px] font-mono font-semibold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded shrink-0">
                        kg
                      </span>
                    </div>
                    <input
                      id="vital-bb"
                      type="text"
                      inputmode="decimal"
                      placeholder="60"
                      disabled={sudahKirimResep}
                      bind:value={pemeriksaan.berat_badan}
                      class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-base sm:text-sm text-ink placeholder:text-slate-400 focus:outline-none focus:border-tealMed disabled:bg-slate-100 disabled:text-slate-500 transition-all"
                    />
                  </div>
                </div>
              </div>

              <div class="space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <label for="hasil-pemeriksaan" class="block text-sm font-semibold text-ink">
                    Hasil Pemeriksaan Fisik & Anamnesis <span class="text-rose-600">*</span>
                  </label>
                  <span class="text-[11px] font-mono text-muted">
                    {pemeriksaan.hasil_pemeriksaan.length} karakter
                  </span>
                </div>
                <textarea
                  id="hasil-pemeriksaan"
                  rows="4"
                  required
                  disabled={sudahKirimResep}
                  use:autoResize={pemeriksaan.hasil_pemeriksaan}
                  bind:value={pemeriksaan.hasil_pemeriksaan}
                  placeholder="Tuliskan hasil pemeriksaan fisik, kondisi umum, dan tindakan medis secara lengkap..."
                  class="w-full min-h-[120px] sm:min-h-[140px] max-h-[340px] sm:max-h-[440px] overflow-y-auto resize-y px-3.5 py-3 sm:px-4 sm:py-3.5 rounded-2xl border border-slate-300 bg-white text-base sm:text-sm text-ink leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-tealMed/25 focus:border-tealMed disabled:bg-slate-100 disabled:text-slate-500 transition-colors"
                ></textarea>

                {#if !sudahKirimResep}
                  <div class="flex flex-wrap items-center gap-1.5">
                    {#each quickPemeriksaanChips as chip (chip)}
                      <button
                        type="button"
                        onclick={() => handleAppendHasilChip(chip)}
                        class="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-tealMed-light text-slate-700 hover:text-tealMed border border-slate-200/90 hover:border-teal-200 text-left text-[11px] font-medium leading-snug active:scale-[0.98] transition-all duration-150"
                      >
                        <Sparkles class="w-3 h-3 text-tealMed shrink-0" aria-hidden="true" />
                        <span>{chip}</span>
                      </button>
                    {/each}
                  </div>
                {/if}
              </div>

              <div>
                <label for="diagnosis" class="block text-sm font-semibold text-ink mb-1.5">
                  Diagnosis Dokter <span class="text-rose-600">*</span>
                </label>
                <input
                  id="diagnosis"
                  type="text"
                  required
                  disabled={sudahKirimResep}
                  bind:value={pemeriksaan.diagnosis}
                  placeholder="Contoh: ISPA Akut / Pulpitis / Hipertensi Derajat 1"
                  class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-tealMed/25 focus:border-tealMed disabled:bg-slate-100 disabled:text-slate-500 transition-all"
                />
              </div>

              <div class="pt-1">
                <button
                  type="submit"
                  disabled={savingRm || sudahKirimResep || (Boolean(savedRekamMedisId) && !hasRmChanges)}
                  aria-busy={savingRm}
                  class="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm shadow-xs transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] {sudahKirimResep
                    ? 'bg-slate-200 text-slate-600 cursor-not-allowed'
                    : savedRekamMedisId && !hasRmChanges
                      ? 'bg-emerald-600/90 text-white cursor-default opacity-95'
                      : 'bg-tealMed hover:bg-tealMed-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white hover:shadow disabled:opacity-60'}"
                >
                  {#if sudahKirimResep}
                    <Lock class="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Rekam Medis Terkunci</span>
                  {:else if savedRekamMedisId && !hasRmChanges}
                    <CheckCircle2 class="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Catatan Rekam Medis Tersimpan</span>
                  {:else}
                    <Save class="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {savingRm
                        ? 'Menyimpan...'
                        : savedRekamMedisId
                          ? 'Perbarui Catatan Rekam Medis'
                          : 'Simpan Catatan Rekam Medis'}
                    </span>
                  {/if}
                </button>
              </div>
            </form>

            <!-- TAHAP 2: MOD-04 RESEP DIGITAL & INTEGRASI STOK OBAT -->
            <form
              bind:this={tahap2El}
              onsubmit={handleKirimResepDigital}
              class="scroll-mt-16 lg:scroll-mt-4 bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-6 shadow-card space-y-4 transition-shadow duration-200 hover:shadow-md"
            >
              <div
                class="flex flex-wrap items-center justify-between gap-2.5 pb-3.5 border-b border-slate-100"
              >
                <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700 min-w-0">
                  <span class="w-6 h-6 rounded-lg bg-sky-50 border border-sky-200 flex items-center justify-center shrink-0">
                    <Pill class="w-3.5 h-3.5 text-sky-600" aria-hidden="true" />
                  </span>
                  <span class="leading-snug">Tahap 2 • Resep Digital & Cek Stok Apotek (MOD-04)</span>
                </div>

                {#if savedRekamMedisId && !sudahKirimResep}
                  <button
                    type="button"
                    onclick={handleAddObatItem}
                    class="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-700 text-xs font-bold hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] shrink-0 transition-all duration-200"
                  >
                    <Plus class="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tambah Obat</span>
                  </button>
                {/if}
              </div>

              {#if resepFeedback}
                <div
                  class="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-start sm:items-center gap-2"
                >
                  <CheckCircle2 class="w-4 h-4 text-emeraldMed shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                  <span>{resepFeedback}</span>
                </div>
              {/if}

              {#if !savedRekamMedisId}
                <div
                  class="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-dashed border-slate-300 text-xs text-muted flex items-start sm:items-center gap-2.5 leading-relaxed"
                >
                  <Lock class="w-4 h-4 text-slate-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                  <span>
                    Simpan catatan pemeriksaan dan diagnosis pada <strong>Tahap 1</strong> terlebih dahulu untuk
                    membuka formulir resep digital.
                  </span>
                </div>
              {:else if sudahKirimResep}
                <div
                  class="p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 {isResepTerkirimSemuaLuar
                    ? 'bg-amber-50/80 border-amber-200 text-amber-950'
                    : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'}"
                >
                  <div class="flex items-start gap-2.5 min-w-0">
                    <CheckCircle2
                      aria-hidden="true"
                      class="w-4 h-4 shrink-0 mt-0.5 {isResepTerkirimSemuaLuar
                        ? 'text-amber-600'
                        : 'text-emeraldMed'}"
                    />
                    <div class="space-y-1 leading-relaxed min-w-0">
                      {#if isResepTerkirimSemuaLuar}
                        <p>
                          Resep dicatat sebagai <strong>Resep Luar</strong>
                          (Status:
                          <strong>
                            {selectedPasien.status_penyiapan === 'Diserahkan'
                              ? 'Salinan Diserahkan'
                              : 'Salinan Resep Luar'}
                          </strong>
                          ) — Tidak perlu penyiapan fisik di Unit Farmasi, pasien menebus di apotek luar.
                        </p>
                      {:else if isResepTerkirimAdaLuar}
                        <p>
                          Obat tersedia telah dikirim ke Unit Farmasi (Status:
                          <strong>{selectedPasien.status_penyiapan || 'Sedang Disiapkan'}</strong>
                          ), sedangkan item <strong>Resep Luar</strong>
                          dicatat untuk ditebus di apotek luar.
                        </p>
                      {:else}
                        <p>
                          Resep digital untuk kunjungan ini sudah dikirim ke Unit Farmasi (Status:
                          <strong>{selectedPasien.status_penyiapan || 'Sedang Disiapkan'}</strong>
                          ).
                        </p>
                      {/if}

                      {#if catatanResepTersimpan}
                        <p class="text-[11px] opacity-85 break-words">
                          <strong>Catatan Dokter:</strong>
                          {catatanResepTersimpan}
                        </p>
                      {/if}
                    </div>
                  </div>

                  {#if isResepTerkirimSemuaLuar}
                    <span
                      class="self-start sm:self-center shrink-0 px-2.5 py-1 rounded-full bg-white border border-amber-300 text-amber-800 text-[11px] font-bold"
                    >
                      Resep Luar
                    </span>
                  {:else}
                    <StatusBadge status="Selesai" />
                  {/if}
                </div>
              {:else}
                {#if stokAlert}
                  <div
                    class="p-4 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1.5"
                  >
                    <div class="flex items-start sm:items-center gap-2 font-bold text-amber-900">
                      <AlertTriangle class="w-4 h-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                      <span>{stokAlert.message}</span>
                    </div>
                    {#each stokAlert.details as d, i (i)}
                      <p class="pl-6">• {d}</p>
                    {/each}
                    <p class="pl-6 text-amber-800 pt-1">
                      Sesuaikan jumlah atau centang <strong>Tandai sebagai resep luar</strong> sesuai keputusan
                      medis.
                    </p>
                  </div>
                {/if}

                {#if resepItems.length === 0}
                  <button
                    type="button"
                    onclick={handleAddObatItem}
                    class="w-full min-h-[76px] text-xs text-muted hover:text-sky-700 bg-slate-50 hover:bg-sky-50/60 border border-dashed border-slate-300 hover:border-sky-300 rounded-2xl p-5 text-center leading-relaxed transition-all duration-200 active:scale-[0.99]"
                  >
                    Klik <strong>+ Tambah Obat</strong> untuk menyusun resep digital dan memeriksa stok apotek
                    secara real-time.
                  </button>
                {:else}
                  <div class="space-y-3">
                    {#each resepItems as item, idx (item._uid)}
                      {@const obatInfo = obatMap.get(String(item.id_obat))}
                      {@const stokKurang = obatInfo && Number(item.jumlah) > Number(obatInfo.stok_tersedia)}
                      {@const isResepLuarItem = toBool(item.is_resep_luar)}
                      <div
                        class="p-3.5 sm:p-4 rounded-2xl border space-y-3 transition-all duration-200 {isResepLuarItem
                          ? 'bg-amber-50/75 border-amber-300'
                          : stokKurang
                            ? 'bg-rose-50/60 border-rose-300'
                            : 'bg-slate-50/85 border-slate-200 hover:border-slate-300'}"
                      >
                        <!-- Baris 1: Pilihan Obat (lebar penuh) + Tombol Hapus -->
                        <div class="grid grid-cols-12 gap-2.5 items-end">
                          <div class="col-span-10 sm:col-span-11 min-w-0">
                            <label
                              for="resep-obat-{idx}"
                              class="block text-[11px] font-bold text-slate-600 mb-1"
                            >
                              Nama Obat{resepItems.length > 1 ? ` #${idx + 1}` : ''}
                            </label>
                            <select
                              id="resep-obat-{idx}"
                              aria-label="Pilih obat"
                              value={item.id_obat}
                              onchange={(e) => handleChangeObatItem(idx, 'id_obat', e.target.value)}
                              class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                            >
                              {#each obatList as obat (obat.id_obat)}
                                <option value={String(obat.id_obat)}>
                                  {obat.nama_obat} (Stok: {obat.stok_tersedia}
                                  {obat.satuan || ''})
                                </option>
                              {/each}
                            </select>
                          </div>

                          <div class="col-span-2 sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              onclick={() => handleRemoveObatItem(idx)}
                              title="Hapus obat"
                              aria-label="Hapus obat {item.nama_obat || `#${idx + 1}`}"
                              class="w-[44px] h-[44px] inline-flex items-center justify-center rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white active:scale-90 transition-all duration-150 shrink-0"
                            >
                              <Trash2 class="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>

                          <!-- Baris 2: Jumlah & Aturan Pakai -->
                          <div class="col-span-4 sm:col-span-3 min-w-0">
                            <label
                              for="resep-jumlah-{idx}"
                              class="block text-[11px] font-bold text-slate-600 mb-1"
                            >
                              Jumlah
                            </label>
                            <input
                              id="resep-jumlah-{idx}"
                              type="number"
                              inputmode="numeric"
                              min="1"
                              required
                              aria-label="Jumlah obat"
                              value={item.jumlah}
                              oninput={(e) => handleChangeObatItem(idx, 'jumlah', e.target.value)}
                              placeholder="Jml"
                              class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white font-mono text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                            />
                          </div>

                          <div class="col-span-8 sm:col-span-9 min-w-0">
                            <label
                              for="resep-aturan-{idx}"
                              class="block text-[11px] font-bold text-slate-600 mb-1"
                            >
                              Aturan Pakai
                            </label>
                            <input
                              id="resep-aturan-{idx}"
                              type="text"
                              required
                              aria-label="Aturan pakai"
                              value={item.aturan_pakai}
                              oninput={(e) => handleChangeObatItem(idx, 'aturan_pakai', e.target.value)}
                              placeholder="3 x 1 sesudah makan"
                              class="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                            />
                          </div>
                        </div>

                        <!-- Pintasan Aturan Pakai Cepat -->
                        <div class="flex flex-wrap items-center gap-1.5">
                          {#each quickAturanPakaiChips as aturan (aturan)}
                            <button
                              type="button"
                              onclick={() => handleChangeObatItem(idx, 'aturan_pakai', aturan)}
                              class="min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all active:scale-95 {item.aturan_pakai === aturan
                                ? 'bg-sky-600 text-white border-sky-600'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300 hover:text-sky-700'}"
                            >
                              {aturan}
                            </button>
                          {/each}
                        </div>

                        <div
                          class="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-200/70"
                        >
                          <label class="inline-flex items-start sm:items-center gap-2 text-xs text-slate-700 cursor-pointer min-h-[32px]">
                            <input
                              type="checkbox"
                              checked={isResepLuarItem}
                              onchange={(e) => handleChangeObatItem(idx, 'is_resep_luar', e.target.checked)}
                              class="mt-0.5 sm:mt-0 w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500 shrink-0"
                            />
                            <span class="inline-flex items-center gap-1 font-medium leading-snug">
                              <ExternalLink class="w-3.5 h-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                              <span>Tandai sebagai resep luar (tebus di luar puskesmas)</span>
                            </span>
                          </label>

                          {#if obatInfo}
                            <span
                              class="self-start sm:self-center px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold shrink-0 {stokKurang && !isResepLuarItem
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-white border border-slate-200 text-slate-700'}"
                            >
                              Stok Apotek: {obatInfo.stok_tersedia}
                              {obatInfo.satuan || ''}
                            </span>
                          {/if}
                        </div>
                      </div>
                    {/each}

                    <div class="pt-1">
                      <label for="catatan-resep" class="block text-xs font-semibold text-ink mb-1.5">
                        Catatan Tambahan Resep / Instruksi Obat Luar (Opsional)
                      </label>
                      <input
                        id="catatan-resep"
                        type="text"
                        bind:value={pemeriksaan.catatan_resep_luar}
                        placeholder="Tuliskan catatan khusus untuk apoteker atau instruksi resep luar..."
                        class="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-base sm:text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-600"
                      />
                    </div>

                    <div class="pt-2">
                      <button
                        type="submit"
                        disabled={sendingResep}
                        aria-busy={sendingResep}
                        class="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-tealMed hover:bg-tealMed-hover hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white font-semibold text-sm shadow-xs hover:shadow disabled:opacity-60 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
                      >
                        <Send class="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{sendingResep ? 'Mengirim Resep...' : 'Kirim Resep Digital ke Apotek'}</span>
                      </button>
                    </div>
                  </div>
                {/if}
              {/if}
            </form>

            <!-- RIWAYAT KUNJUNGAN & REKAM MEDIS PASIEN -->
            <div
              bind:this={riwayatEl}
              class="scroll-mt-16 lg:scroll-mt-4 bg-white border border-slate-200/90 rounded-3xl p-4 sm:p-6 shadow-card space-y-4"
            >
              <div
                class="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-amber-700 pb-3 border-b border-slate-100"
              >
                <div class="flex items-center gap-2 min-w-0">
                  <span class="w-6 h-6 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                    <History class="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  </span>
                  <span>Riwayat Pemeriksaan Klinis Pasien</span>
                </div>
                <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-[10px] font-semibold text-amber-800 shrink-0">
                  <span class="live-dot shrink-0"></span>
                  <span>Real Time</span>
                </span>
              </div>

              {#if riwayatLoading && riwayatKlinis.length === 0}
                <div class="space-y-3 animate-pulse motion-reduce:animate-none">
                  <div class="h-24 bg-slate-100 rounded-2xl"></div>
                  <div class="h-24 bg-slate-100 rounded-2xl"></div>
                </div>
              {:else if riwayatKlinis.length === 0}
                <p class="text-xs text-muted bg-slate-50 border border-dashed border-slate-200 rounded-2xl p-4 text-center">
                  Belum ada riwayat pemeriksaan sebelumnya untuk pasien ini.
                </p>
              {:else}
                <div class="space-y-3">
                  {#each riwayatKlinis as rw (rw.id_rekam_medis)}
                    <div
                      class="cv-auto p-3.5 sm:p-4 rounded-2xl bg-slate-50/90 border border-slate-200/80 hover:border-amber-300/80 hover:bg-white transition-all duration-200 space-y-1.5 text-xs"
                    >
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-bold text-ink">{rw.poli_tujuan} • Antrean {rw.no_antrean}</span>
                        <span class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-muted font-mono text-[11px] shrink-0">
                          {formatTanggal(rw.tanggal_periksa)}
                        </span>
                      </div>
                      <p class="text-slate-800 [overflow-wrap:anywhere]">
                        <strong>Diagnosis:</strong> {rw.diagnosis}
                      </p>
                      <p class="text-slate-600 whitespace-pre-line leading-relaxed [overflow-wrap:anywhere]">
                        <strong>Hasil Pemeriksaan:</strong>
                        {rw.hasil_pemeriksaan}
                      </p>
                      <p class="text-[11px] text-muted pt-0.5">Dokter: {rw.nama_dokter}</p>
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}
        </section>
      </div>
    {/if}
  </main>
</div>

<style>
  .cv-auto {
    content-visibility: auto;
    contain-intrinsic-size: auto 120px;
  }

  :global(.heartbeat-icon) {
    animation: heartbeatPulse 1.8s ease-in-out infinite;
  }

  @keyframes heartbeatPulse {
    0%,
    100% {
      transform: scale(1);
    }
    18% {
      transform: scale(1.22);
    }
    32% {
      transform: scale(0.96);
    }
    48% {
      transform: scale(1.14);
    }
    65% {
      transform: scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ecg-trace-line,
    :global(.heartbeat-icon) {
      animation: none;
    }
  }
</style>