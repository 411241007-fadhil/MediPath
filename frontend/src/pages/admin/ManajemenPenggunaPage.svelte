<!-- frontend/src/pages/admin/ManajemenPenggunaPage.svelte -->
<script>
  import { untrack } from 'svelte';
  import { kunciGulir } from '../../lib/modal.js';
  import { mulaiPolling } from '../../lib/polling.js';
  import StatCard from '../../components/StatCard.svelte';
  import EmptyState from '../../components/EmptyState.svelte';
  import {
    Users,
    AlertTriangle,
    Stethoscope,
    Pill,
    UserPlus,
    Search,
    RefreshCw,
    ShieldCheck,
    ShieldAlert,
    CheckCircle2,
    X,
    Eye,
    EyeOff,
    Save,
    Plus,
    ClipboardList,
    UserCog,
    AlertCircle,
    BadgeCheck,
    Layers,
    Loader2,
    ArrowRight,
    Sparkles,
    ChevronDown,
  } from '@lucide/svelte';
  import api from '../../lib/api.js';
  import { inisialDari } from '../../lib/format.js';
  import { ROLE_OPTIONS, ROLE_OPTION_MAP, POLI_OPTIONS } from '../../lib/role-options.js';
  import RiwayatAkunPanel from '../../components/RiwayatAkunPanel.svelte';
  import { toast, confirm } from '../../lib/toast.svelte.js';

  const POLL_INTERVAL_MS = 3000;
  const POLL_INITIAL_DELAY_MS = 5000;
  const PAGE_STEP = 15;

  const DEFAULT_ROLE_META = {
    label: 'Pasien',
    icon: Users,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    avatarClass: 'bg-sky-50/80 text-[#0D4A8C] border-sky-200/70',
  };

  const ROLE_META_MAP = new Map(
    ROLE_OPTIONS.map((opt) => [
      opt.value.toLowerCase(),
      {
        label: opt.label,
        icon: opt.icon,
        badgeClass: opt.badgeClass,
        avatarClass: opt.avatarClass,
      },
    ])
  );

  function getRoleMeta(role) {
    return ROLE_META_MAP.get((role || '').toLowerCase()) || DEFAULT_ROLE_META;
  }

  function portal(node) {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode) {
          node.parentNode.removeChild(node);
        }
      },
    };
  }

  function isAbortError(err) {
    return (
      err?.name === 'AbortError' ||
      err?.name === 'CanceledError' ||
      err?.code === 'ERR_CANCELED'
    );
  }

  function hasSamePayload(prev, next) {
    if (prev === next) return true;
    if (!Array.isArray(prev) || !Array.isArray(next) || prev.length !== next.length) {
      return false;
    }
    for (let i = 0; i < prev.length; i++) {
      const a = prev[i];
      const b = next[i];
      if (
        a.id_pengguna !== b.id_pengguna ||
        a.role !== b.role ||
        a.is_verified !== b.is_verified ||
        (a.poli || '') !== (b.poli || '') ||
        (a.nip || '') !== (b.nip || '') ||
        (a.nomor_str || '') !== (b.nomor_str || '') ||
        (a.nomor_sika || '') !== (b.nomor_sika || '')
      ) {
        return false;
      }
    }
    return true;
  }

  const initialsOf = (nama) => inisialDari(nama, 'U');

  function getRoleOption(role) {
    return ROLE_OPTION_MAP.get((role || '').toLowerCase()) || null;
  }

  let users = $state([]);
  let loading = $state(true);
  let refreshing = $state(false);
  let justRefreshed = $state(false);
  let tablePulse = $state(false);
  let apiError = $state('');
  let roleFilter = $state('Semua');
  let searchQuery = $state('');
  let visibleLimit = $state(PAGE_STEP);
  let logRefreshKey = $state(0);
  let isDesktop = $state(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 768px)').matches
      : false
  );

  // State Modal Tambah Akun Petugas Baru
  let showAddModal = $state(false);
  let addModalVisible = $state(false);
  let submitting = $state(false);
  let createLock = false;
  let showPassword = $state(false);
  let form = $state({
    role: '',
    nama_lengkap: '',
    username: '',
    email: '',
    password: '',
    poli: '',
    nomor_str: '',
    nomor_sika: '',
    nip: '',
  });

  // State Modal Atur Role Petugas
  let roleModalUser = $state(null);
  let roleModalVisible = $state(false);
  let editForm = $state({
    role: 'dokter',
    poli: 'Poli Umum',
    nip: '',
    nomor_str: '',
    nomor_sika: '',
  });
  let savingRole = $state(false);
  let saveRoleLock = false;

  // State Verifikasi Akun Pasien
  let verifyingUserId = $state(null);
  let verifyLock = false;

  let activeController = null;
  let activeIsSilent = false;
  let hasInitialFetch = false;
  let isDestroyed = false;
  let addModalTimer = null;
  let roleModalTimer = null;
  let syncedBadgeTimer = null;
  let tablePulseTimer = null;

  function clearAddTimers() {
    if (addModalTimer) {
      clearTimeout(addModalTimer);
      addModalTimer = null;
    }
  }

  function clearRoleTimers() {
    if (roleModalTimer) {
      clearTimeout(roleModalTimer);
      roleModalTimer = null;
    }
  }

  function resetForm() {
    form = {
      role: '',
      nama_lengkap: '',
      username: '',
      email: '',
      password: '',
      poli: '',
      nomor_str: '',
      nomor_sika: '',
      nip: '',
    };
    showPassword = false;
  }

  function unlockAutofillGuard(e) {
    if (e.currentTarget?.hasAttribute('readonly')) {
      e.currentTarget.removeAttribute('readonly');
    }
  }

  function openAddModal() {
    clearAddTimers();
    resetForm();
    showAddModal = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        addModalVisible = true;
      });
    });
  }

  function closeAddModal(force = false) {
    if (!force && (submitting || createLock)) return;
    clearAddTimers();
    addModalVisible = false;
    addModalTimer = setTimeout(() => {
      addModalTimer = null;
      showAddModal = false;
      resetForm();
    }, 240);
  }

  function openRoleModal(user) {
    clearRoleTimers();
    roleModalUser = user;
    editForm = {
      role: (user.role || 'dokter').toLowerCase(),
      poli: user.poli || 'Poli Umum',
      nip: user.nip || '',
      nomor_str: user.nomor_str || '',
      nomor_sika: user.nomor_sika || '',
    };
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        roleModalVisible = true;
      });
    });
  }

  function closeRoleModal(force = false) {
    if (!force && (savingRole || saveRoleLock)) return;
    clearRoleTimers();
    roleModalVisible = false;
    roleModalTimer = setTimeout(() => {
      roleModalTimer = null;
      roleModalUser = null;
    }, 240);
  }

  $effect(() => {
    const anyModalOpen = showAddModal || Boolean(roleModalUser);
    if (!anyModalOpen) return;

    const bukaKunci = kunciGulir();

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (showAddModal && !submitting && !createLock) closeAddModal();
        if (roleModalUser && !savingRole && !saveRoleLock) closeRoleModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      bukaKunci();
    };
  });

  async function loadUsers(silent = false, isManualRefresh = false, externalSignal = null) {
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
      const usersRes = await api.get('/auth/users', { signal: controller.signal });
      if (isDestroyed || controller.signal.aborted) return;

      if (isManualRefresh) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < 340) {
          await new Promise((resolve) => setTimeout(resolve, 340 - elapsed));
        }
        if (isDestroyed || controller.signal.aborted) return;
      }

      const nextData = Array.isArray(usersRes.data) ? usersRes.data : [];
      const hasChanges = !hasInitialFetch || !hasSamePayload(users, nextData);

      if (hasChanges) {
        hasInitialFetch = true;
        users = nextData;
      }

      if (hasChanges || isManualRefresh || !silent) {
        logRefreshKey += 1;
      }

      if (apiError) apiError = '';

      if (isManualRefresh) {
        justRefreshed = true;
        tablePulse = true;
        toast.success('Daftar pengguna & status verifikasi berhasil diperbarui.');

        if (tablePulseTimer) clearTimeout(tablePulseTimer);
        tablePulseTimer = setTimeout(() => {
          tablePulse = false;
          tablePulseTimer = null;
        }, 280);

        syncedBadgeTimer = setTimeout(() => {
          justRefreshed = false;
          syncedBadgeTimer = null;
        }, 1400);
      }
    } catch (err) {
      if (isDestroyed || isAbortError(err)) return;
      const msg = err.response?.data?.message || 'Gagal memuat daftar pengguna sistem.';
      if (!silent) {
        apiError = msg;
        toast.error(msg);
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
    untrack(() => loadUsers(false, false));

    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(min-width: 768px)')
        : null;
    if (mq) isDesktop = mq.matches;
    const onMqChange = (e) => {
      isDesktop = e.matches;
    };
    mq?.addEventListener('change', onMqChange);

    let stopPolling = null;
    const delayTimer = setTimeout(() => {
      if (!isDestroyed) {
        stopPolling = mulaiPolling(async (signal) => {
          if (showAddModal || roleModalUser || verifyingUserId !== null) return;
          await loadUsers(true, false, signal);
        }, POLL_INTERVAL_MS);
      }
    }, POLL_INITIAL_DELAY_MS);

    return () => {
      isDestroyed = true;
      clearTimeout(delayTimer);
      if (stopPolling) stopPolling();
      mq?.removeEventListener('change', onMqChange);
      clearAddTimers();
      clearRoleTimers();
      if (syncedBadgeTimer) clearTimeout(syncedBadgeTimer);
      if (tablePulseTimer) clearTimeout(tablePulseTimer);
      if (activeController) activeController.abort();
    };
  });

  function handleSelectFilter(nextFilter) {
    if (nextFilter === roleFilter) return;
    roleFilter = nextFilter;
    visibleLimit = PAGE_STEP;
  }

  const safeUsers = $derived(Array.isArray(users) ? users : []);

  const userSummary = $derived.by(() => {
    const all = [];
    const buckets = {
      'belum-verifikasi': [],
      pasien: [],
      dokter: [],
      apoteker: [],
      admin_loket: [],
    };

    for (let i = 0; i < safeUsers.length; i++) {
      const u = safeUsers[i];
      const roleLower = (u.role || '').toLowerCase();
      const verified = Number(u.is_verified) === 1;
      const isPasien = roleLower === 'pasien';
      const searchHaystack = [u.nama_lengkap, u.username, u.email, u.nik, u.nip, u.poli]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      const entry = {
        raw: u,
        roleLower,
        verified,
        isPasien,
        searchHaystack,
      };

      all.push(entry);
      if (isPasien) {
        buckets.pasien.push(entry);
        if (!verified) buckets['belum-verifikasi'].push(entry);
      } else if (buckets[roleLower]) {
        buckets[roleLower].push(entry);
      }
    }

    return {
      all,
      buckets,
      stats: {
        total: all.length,
        totalPasien: buckets.pasien.length,
        pasienUnverified: buckets['belum-verifikasi'].length,
        totalDokter: buckets.dokter.length,
        totalApoteker: buckets.apoteker.length,
        totalAdmin: buckets.admin_loket.length,
      },
    };
  });

  const stats = $derived(userSummary.stats);

  const filterTabs = $derived([
    {
      key: 'Semua',
      label: 'Semua Akun',
      count: stats.total,
      icon: Layers,
      activeClass: 'bg-[#072448] text-white border-[#072448] shadow-xs',
      idleIconClass: 'text-slate-500',
    },
    {
      key: 'belum-verifikasi',
      label: 'Belum Verifikasi',
      count: stats.pasienUnverified,
      icon: AlertTriangle,
      activeClass: 'bg-amber-600 text-white border-amber-600 shadow-xs',
      idleIconClass: 'text-amber-600',
    },
    {
      key: 'pasien',
      label: 'Pasien',
      count: stats.totalPasien,
      icon: Users,
      activeClass: 'bg-[#0D4A8C] text-white border-[#0D4A8C] shadow-xs',
      idleIconClass: 'text-[#0D4A8C]',
    },
    {
      key: 'dokter',
      label: 'Dokter',
      count: stats.totalDokter,
      icon: Stethoscope,
      activeClass: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
      idleIconClass: 'text-indigo-600',
    },
    {
      key: 'apoteker',
      label: 'Apoteker',
      count: stats.totalApoteker,
      icon: Pill,
      activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
      idleIconClass: 'text-emerald-600',
    },
    {
      key: 'admin_loket',
      label: 'Admin Loket',
      count: stats.totalAdmin,
      icon: ClipboardList,
      activeClass: 'bg-[#0284C7] text-white border-[#0284C7] shadow-xs',
      idleIconClass: 'text-[#0284C7]',
    },
  ]);

  const filteredUsers = $derived.by(() => {
    const baseList =
      roleFilter === 'Semua' ? userSummary.all : userSummary.buckets[roleFilter] || [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return baseList;

    const result = [];
    for (let i = 0; i < baseList.length; i++) {
      if (baseList[i].searchHaystack.includes(q)) {
        result.push(baseList[i]);
      }
    }
    return result;
  });

  const visibleUsers = $derived(filteredUsers.slice(0, visibleLimit));
  const hasMore = $derived(filteredUsers.length > visibleLimit);

  const activeAddRoleOption = $derived(form.role ? getRoleOption(form.role) : null);
  const ActiveAddRoleIcon = $derived(activeAddRoleOption?.icon || UserCog);

  async function handleCreateStaff(e) {
    e.preventDefault();
    if (createLock || submitting) return;

    if (!form.role) {
      toast.error('Silakan pilih role petugas terlebih dahulu.');
      return;
    }
    if (form.role === 'dokter' && !form.poli) {
      toast.error('Silakan pilih poliklinik tugas dokter terlebih dahulu.');
      return;
    }
    if (!form.nama_lengkap.trim() || !form.username.trim() || !form.email.trim()) {
      toast.error('Nama lengkap, username, dan email wajib diisi.');
      return;
    }
    if (!form.password || form.password.length < 6) {
      toast.error('Kata sandi awal minimal 6 karakter.');
      return;
    }

    createLock = true;
    submitting = true;
    try {
      const payload = {
        role: form.role,
        nama_lengkap: form.nama_lengkap.trim(),
        username: form.username.trim().toLowerCase(),
        email: form.email.trim(),
        password: form.password,
        nip: form.nip.trim() || null,
        poli: form.role === 'dokter' ? form.poli : null,
        nomor_str: form.role === 'dokter' ? form.nomor_str.trim() || null : null,
        nomor_sika: form.role === 'apoteker' ? form.nomor_sika.trim() || null : null,
      };

      const res = await api.post('/auth/users/petugas', payload);
      toast.success(
        res.data?.message || 'Akun petugas baru berhasil ditambahkan.',
        'Akun Petugas Aktif'
      );
      closeAddModal(true);
      await loadUsers(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menambahkan akun petugas baru.');
    } finally {
      createLock = false;
      submitting = false;
    }
  }

  async function handleSaveRole(e) {
    e.preventDefault();
    if (!roleModalUser || saveRoleLock || savingRole) return;

    saveRoleLock = true;
    savingRole = true;
    try {
      const res = await api.patch(`/auth/users/${roleModalUser.id_pengguna}/role`, {
        role: editForm.role,
        nip: editForm.nip.trim() || null,
        poli: editForm.role === 'dokter' ? editForm.poli : null,
        nomor_str: editForm.role === 'dokter' ? editForm.nomor_str.trim() || null : null,
        nomor_sika: editForm.role === 'apoteker' ? editForm.nomor_sika.trim() || null : null,
      });
      toast.success(
        res.data?.message || 'Role dan data petugas berhasil diperbarui.',
        'Perubahan Tersimpan'
      );
      closeRoleModal(true);
      await loadUsers(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui role pengguna.');
    } finally {
      saveRoleLock = false;
      savingRole = false;
    }
  }

  async function handleVerifyPasien(user) {
    if (!user || verifyLock || verifyingUserId !== null) return;

    const ok = await confirm({
      title: 'Verifikasi Akun Pasien',
      message: `Setujui dan aktifkan akun pasien atas nama ${user.nama_lengkap}${user.nik ? ` (NIK: ${user.nik})` : ''}?`,
      confirmText: 'Ya, Verifikasi',
      cancelText: 'Batal',
      variant: 'default',
    });

    if (!ok) return;

    verifyLock = true;
    verifyingUserId = user.id_pengguna;
    try {
      const res = await api.patch(`/auth/users/${user.id_pengguna}/verify`);
      toast.success(
        res.data?.message || `Akun ${user.nama_lengkap} berhasil diverifikasi.`,
        'Akun Terverifikasi'
      );
      await loadUsers(true, false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memverifikasi akun pasien.');
    } finally {
      verifyLock = false;
      verifyingUserId = null;
    }
  }
</script>

<div class="bg-clinical-grid flex flex-col">
  <div
    class="flex-1 flex flex-col lg:flex-row max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-4 lg:pb-8 gap-6 lg:gap-8"
  >
    <main id="konten-utama" tabindex="-1" class="flex-1 min-w-0 space-y-5 sm:space-y-6">
      <!-- Header Halaman Manajemen Pengguna -->
      <div class="page-head flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
        <div class="space-y-1 min-w-0">
          <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span class="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0D4A8C]">
              Administrasi Akses • Puskesmas Jatirangga
            </span>
            <span class="inline-flex items-center gap-1.5 text-[11px] font-semibold text-muted">
              <span class="live-dot shrink-0"></span>
              <span>Real Time</span>
            </span>
          </div>
          <h1 class="font-heading text-xl sm:text-2xl font-bold text-[#072448]">
            Manajemen Role & Verifikasi Akun
          </h1>
          <p class="text-xs sm:text-sm text-muted">
            Kelola akun tenaga medis, admin loket, dan verifikasi pendaftaran mandiri pasien
          </p>
        </div>

        <div class="flex flex-col min-[380px]:flex-row sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onclick={() => loadUsers(false, true)}
            disabled={refreshing}
            aria-busy={refreshing}
            class="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl border text-xs sm:text-sm font-semibold active:scale-[0.97] shadow-2xs transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer disabled:opacity-75 disabled:cursor-wait shrink-0 {justRefreshed
              ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
              : 'border-sky-200/90 bg-sky-50/80 text-[#0D4A8C] hover:bg-sky-100/90 hover:border-sky-300 hover:-translate-y-0.5'}"
          >
            {#if justRefreshed && !refreshing}
              <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>Real Time</span>
            {:else}
              <RefreshCw
                aria-hidden="true"
                class="w-4 h-4 text-[#0D4A8C] shrink-0 transition-transform duration-300 {refreshing
                  ? 'animate-spin motion-reduce:animate-none'
                  : ''}"
              />
              <span>{refreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
            {/if}
          </button>

          <button
            type="button"
            onclick={openAddModal}
            class="min-h-[42px] flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer whitespace-nowrap"
          >
            <UserPlus class="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Tambah Akun Petugas</span>
          </button>
        </div>
      </div>

      {#if apiError}
        <div
          role="alert"
          class="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm flex items-center gap-2.5"
        >
          <AlertCircle class="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
          <span>{apiError}</span>
        </div>
      {/if}

      <!-- Banner Peringatan Verifikasi Pasien -->
      {#if stats.pasienUnverified > 0 && roleFilter !== 'belum-verifikasi'}
        <div
          class="banner-enter bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white rounded-2xl p-4 sm:p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div class="flex items-center gap-3.5 min-w-0">
            <div
              class="w-11 h-11 rounded-2xl bg-amber-400/20 border border-amber-300/40 flex items-center justify-center shrink-0"
            >
              <ShieldAlert class="w-5 h-5 text-amber-300" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <p class="text-[11px] font-bold uppercase tracking-wider text-sky-200">
                Antrean Verifikasi Loket
              </p>
              <p class="text-sm sm:text-base font-bold mt-0.5">
                Terdapat <span class="font-mono text-amber-300">{stats.pasienUnverified}</span> akun pasien baru yang menunggu verifikasi identitas
              </p>
            </div>
          </div>

          <button
            type="button"
            onclick={() => handleSelectFilter('belum-verifikasi')}
            class="min-h-[42px] w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-white text-[#0D4A8C] hover:bg-sky-50 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] text-xs font-bold shadow-2xs transition-all duration-200 shrink-0"
          >
            <CheckCircle2 class="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
            <span>Tinjau & Verifikasi</span>
          </button>
        </div>
      {/if}

      <!-- 4 Kartu Ringkasan Pengguna -->
      <div class="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          label="Total Akun Sistem"
          value={stats.total}
          unit="akun"
          sub="Termasuk {stats.totalAdmin} Admin Loket"
          badge="Aktif"
          icon={Users}
          tone="azure"
          loading={loading && safeUsers.length === 0}
          ratio={stats.total > 0 ? 100 : 0}
        />
        <StatCard
          label="Pasien Belum Verifikasi"
          value={stats.pasienUnverified}
          unit="akun"
          sub={stats.pasienUnverified > 0 ? 'Perlu persetujuan loket' : 'Semua pasien terverifikasi'}
          badge={stats.pasienUnverified > 0 ? 'Perlu Aksi' : 'Beres'}
          icon={AlertTriangle}
          tone="amber"
          loading={loading && safeUsers.length === 0}
          ratio={stats.totalPasien > 0 ? Math.round((stats.pasienUnverified / stats.totalPasien) * 100) : 0}
        />
        <StatCard
          label="Dokter Aktif"
          value={stats.totalDokter}
          unit="dokter"
          sub="Poli Umum, Gigi & KIA"
          badge="Poliklinik"
          icon={Stethoscope}
          tone="indigo"
          loading={loading && safeUsers.length === 0}
          ratio={stats.total > 0 ? Math.round((stats.totalDokter / stats.total) * 100) : 0}
        />
        <StatCard
          label="Apoteker Farmasi"
          value={stats.totalApoteker}
          unit="apoteker"
          sub="Unit Pelayanan Obat"
          badge="Farmasi"
          icon={Pill}
          tone="emerald"
          loading={loading && safeUsers.length === 0}
          ratio={stats.total > 0 ? Math.round((stats.totalApoteker / stats.total) * 100) : 0}
        />
      </div>

      <!-- Baris Filter Role Berikon + Pencarian -->
      <div class="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div class="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          {#each filterTabs as tab (tab.key)}
            {@const Icon = tab.icon}
            {@const isActive = roleFilter === tab.key}
            <button
              type="button"
              aria-pressed={isActive}
              onclick={() => handleSelectFilter(tab.key)}
              class="min-h-[40px] inline-flex items-center justify-center sm:justify-start gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] {isActive
                ? tab.activeClass
                : 'bg-white text-slate-700 border-slate-200 hover:border-sky-300 hover:bg-sky-50/40'}"
            >
              <Icon
                aria-hidden="true"
                class="w-3.5 h-3.5 shrink-0 transition-colors duration-200 {isActive ? 'text-white' : tab.idleIconClass}"
              />
              <span class="truncate">{tab.label}</span>
              <span
                class="px-1.5 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 transition-colors duration-200 {isActive
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'}"
              >
                {tab.count}
              </span>
            </button>
          {/each}
        </div>

        <div class="relative w-full xl:w-80 shrink-0">
          <Search
            aria-hidden="true"
            class="w-4 h-4 text-[#0D4A8C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          />
          <input
            type="search"
            name="search_pengguna_sistem"
            aria-label="Cari akun pengguna"
            autocomplete="off"
            bind:value={searchQuery}
            oninput={() => {
              visibleLimit = PAGE_STEP;
            }}
            placeholder="Cari nama, username, email, NIK, NIP..."
            class="w-full min-h-[42px] pl-10 pr-8 py-2 rounded-xl border border-slate-200/95 bg-white text-base sm:text-sm text-[#072448] placeholder:text-slate-400 shadow-2xs transition-all duration-150 focus:border-[#0277BD] focus:outline-none focus:ring-2 focus:ring-[#0277BD]/20"
          />
          {#if searchQuery}
            <button
              type="button"
              onclick={() => {
                searchQuery = '';
                visibleLimit = PAGE_STEP;
              }}
              aria-label="Hapus pencarian"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
            >
              <X class="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          {/if}
        </div>
      </div>

      <!-- Kontainer Daftar Pengguna -->
      <section
        aria-label="Daftar Akun Pengguna"
        class="bg-white border border-slate-200/90 rounded-2xl shadow-card overflow-hidden transition-shadow duration-200 {tablePulse
          ? 'ring-2 ring-emerald-300/70'
          : ''}"
      >
        {#if !isDesktop}
          <!-- TAMPILAN KARTU MOBILE (< md) -->
          <div class="divide-y divide-slate-200/80">
            {#if loading && safeUsers.length === 0}
              {#each [1, 2, 3] as n (n)}
                <div class="p-4 space-y-3 animate-pulse motion-reduce:animate-none">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                      <div class="w-9 h-9 rounded-xl bg-slate-200"></div>
                      <div class="space-y-1.5">
                        <div class="h-4 w-32 bg-slate-200 rounded"></div>
                        <div class="h-3 w-24 bg-slate-100 rounded"></div>
                      </div>
                    </div>
                    <div class="h-6 w-20 bg-slate-200 rounded-full"></div>
                  </div>
                  <div class="h-12 bg-slate-100 rounded-xl"></div>
                </div>
              {/each}
            {:else if visibleUsers.length === 0}
              <div class="p-5">
                <EmptyState
                  title="Tidak ada akun ditemukan"
                  desc="Ubah filter kategori atau kata kunci pencarian untuk melihat daftar akun."
                />
              </div>
            {:else}
              {#each visibleUsers as item (item.raw.id_pengguna)}
                {@const user = item.raw}
                {@const roleMeta = getRoleMeta(user.role)}
                {@const RoleIcon = roleMeta.icon}
                {@const isVerified = item.verified}
                {@const isPasien = item.isPasien}
                <div class="p-4 space-y-3 hover:bg-sky-50/35 transition-colors">
                  <!-- Baris 1: Avatar, Nama, Identitas & Status -->
                  <div class="flex items-start justify-between gap-2.5">
                    <div class="flex items-center gap-2.5 min-w-0">
                      <div
                        class="w-9 h-9 rounded-xl border font-heading font-bold text-xs flex items-center justify-center shrink-0 {roleMeta.avatarClass}"
                      >
                        {initialsOf(user.nama_lengkap)}
                      </div>
                      <div class="min-w-0">
                        <p class="font-semibold text-sm text-ink leading-snug break-words">
                          {user.nama_lengkap || '—'}
                        </p>
                        <p class="text-[11px] text-muted font-mono truncate">
                          {#if isPasien}
                            NIK: {user.nik || '—'}
                          {:else}
                            {user.nip ? `NIP: ${user.nip}` : 'Petugas Puskesmas'}
                          {/if}
                        </p>
                      </div>
                    </div>

                    <div class="shrink-0">
                      {#if isVerified}
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold"
                        >
                          <BadgeCheck class="w-3 h-3" aria-hidden="true" />
                          <span>Terverifikasi</span>
                        </span>
                      {:else}
                        <span
                          class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
                        >
                          <ShieldAlert class="w-3 h-3" aria-hidden="true" />
                          <span>Menunggu</span>
                        </span>
                      {/if}
                    </div>
                  </div>

                  <!-- Baris 2: Username, Email & Lencana Role -->
                  <div class="rounded-xl bg-slate-50/90 border border-slate-200/80 p-3 space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-1 text-xs">
                      <span class="font-mono font-semibold text-[#0D4A8C]">
                        @{user.username || '—'}
                      </span>
                      <span class="text-slate-600 break-all">{user.email || '—'}</span>
                    </div>

                    <div class="flex flex-wrap items-center gap-1.5">
                      <span
                        class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold {roleMeta.badgeClass}"
                      >
                        <RoleIcon class="w-3 h-3" aria-hidden="true" />
                        <span>{roleMeta.label}</span>
                      </span>
                      {#if user.poli}
                        <span
                          class="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 text-[11px] font-medium"
                        >
                          {user.poli}
                        </span>
                      {/if}
                      {#if user.nomor_str}
                        <span
                          class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-mono text-[10px]"
                        >
                          {user.nomor_str}
                        </span>
                      {/if}
                      {#if user.nomor_sika}
                        <span
                          class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-mono text-[10px]"
                        >
                          {user.nomor_sika}
                        </span>
                      {/if}
                    </div>
                  </div>

                  <!-- Baris 3: Tindakan -->
                  {#if isPasien && !isVerified}
                    {@const isVerifyingThis = verifyingUserId === user.id_pengguna}
                    <button
                      type="button"
                      disabled={verifyingUserId !== null}
                      onclick={() => handleVerifyPasien(user)}
                      aria-label="Verifikasi akun pasien {user.nama_lengkap || ''}"
                      class="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-semibold shadow-2xs transition-all duration-150 disabled:opacity-60 disabled:cursor-wait"
                    >
                      {#if isVerifyingThis}
                        <Loader2 class="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        <span>Memverifikasi...</span>
                      {:else}
                        <CheckCircle2 class="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verifikasi Akun Pasien</span>
                      {/if}
                    </button>
                  {:else if !isPasien}
                    <button
                      type="button"
                      onclick={() => openRoleModal(user)}
                      aria-label="Atur role petugas {user.nama_lengkap || ''}"
                      class="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200/90 bg-sky-50/80 text-[#0D4A8C] hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white active:scale-[0.98] text-xs font-semibold shadow-2xs transition-all duration-150"
                    >
                      <UserCog class="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Atur Role Petugas</span>
                    </button>
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        {:else}
          <!-- TAMPILAN TABEL DESKTOP / TABLET (md ke atas) -->
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead
                class="bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-muted border-b border-slate-200"
              >
                <tr>
                  <th class="px-4 sm:px-5 py-3.5">Pengguna</th>
                  <th class="px-4 sm:px-5 py-3.5">Username & Email</th>
                  <th class="px-4 sm:px-5 py-3.5">Role / Unit Tugas</th>
                  <th class="px-4 sm:px-5 py-3.5">Status Akun</th>
                  <th class="px-4 sm:px-5 py-3.5 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-200/80">
                {#if loading && safeUsers.length === 0}
                  {#each [1, 2, 3, 4] as n (n)}
                    <tr class="animate-pulse motion-reduce:animate-none">
                      <td class="px-5 py-4">
                        <div class="flex items-center gap-3">
                          <div class="w-9 h-9 rounded-xl bg-slate-200"></div>
                          <div class="space-y-1.5">
                            <div class="h-4 w-36 bg-slate-200 rounded"></div>
                            <div class="h-3 w-28 bg-slate-100 rounded"></div>
                          </div>
                        </div>
                      </td>
                      <td class="px-5 py-4 space-y-1.5">
                        <div class="h-3.5 w-24 bg-slate-200 rounded"></div>
                        <div class="h-3 w-36 bg-slate-100 rounded"></div>
                      </td>
                      <td class="px-5 py-4"><div class="h-6 w-28 bg-slate-100 rounded-lg"></div></td>
                      <td class="px-5 py-4"><div class="h-6 w-24 bg-slate-200 rounded-full"></div></td>
                      <td class="px-5 py-4">
                        <div class="h-8 w-24 bg-slate-100 rounded-full ml-auto"></div>
                      </td>
                    </tr>
                  {/each}
                {:else if visibleUsers.length === 0}
                  <tr>
                    <td colspan="5" class="px-5 py-8">
                      <EmptyState
                        title="Tidak ada akun ditemukan"
                        desc="Ubah filter kategori atau kata kunci pencarian untuk melihat daftar akun."
                      />
                    </td>
                  </tr>
                {:else}
                  {#each visibleUsers as item (item.raw.id_pengguna)}
                    {@const user = item.raw}
                    {@const roleMeta = getRoleMeta(user.role)}
                    {@const RoleIcon = roleMeta.icon}
                    {@const isVerified = item.verified}
                    {@const isPasien = item.isPasien}
                    <tr class="hover:bg-sky-50/35 transition-colors duration-150">
                      <td class="px-4 sm:px-5 py-3.5">
                        <div class="flex items-center gap-3">
                          <div
                            class="w-9 h-9 rounded-xl border font-heading font-bold text-xs flex items-center justify-center shrink-0 {roleMeta.avatarClass}"
                          >
                            {initialsOf(user.nama_lengkap)}
                          </div>
                          <div class="min-w-0">
                            <p class="font-semibold text-ink truncate">{user.nama_lengkap || '—'}</p>
                            <p class="text-xs text-muted font-mono">
                              {#if isPasien}
                                NIK: {user.nik || '—'}
                              {:else}
                                {user.nip ? `NIP: ${user.nip}` : 'Petugas Puskesmas'}
                              {/if}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td class="px-4 sm:px-5 py-3.5">
                        <p class="font-mono text-xs font-semibold text-[#0D4A8C]">
                          @{user.username || '—'}
                        </p>
                        <p class="text-xs text-slate-600 break-all">{user.email || '—'}</p>
                      </td>
                      <td class="px-4 sm:px-5 py-3.5">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <span
                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold {roleMeta.badgeClass}"
                          >
                            <RoleIcon class="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{roleMeta.label}</span>
                          </span>
                          {#if user.poli}
                            <span
                              class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-medium"
                            >
                              {user.poli}
                            </span>
                          {/if}
                          {#if user.nomor_str}
                            <span
                              class="px-2 py-0.5 rounded-md bg-indigo-50/70 text-indigo-700 font-mono text-[11px]"
                            >
                              {user.nomor_str}
                            </span>
                          {/if}
                          {#if user.nomor_sika}
                            <span
                              class="px-2 py-0.5 rounded-md bg-emerald-50/70 text-emerald-700 font-mono text-[11px]"
                            >
                              {user.nomor_sika}
                            </span>
                          {/if}
                        </div>
                      </td>
                      <td class="px-4 sm:px-5 py-3.5">
                        {#if isVerified}
                          <span
                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold"
                          >
                            <BadgeCheck class="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Terverifikasi</span>
                          </span>
                        {:else}
                          <span
                            class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold"
                          >
                            <ShieldAlert class="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Menunggu Verifikasi</span>
                          </span>
                        {/if}
                      </td>
                      <td class="px-4 sm:px-5 py-3.5 text-right">
                        <div class="inline-flex items-center justify-end gap-2">
                          {#if isPasien && !isVerified}
                            {@const isVerifyingThis = verifyingUserId === user.id_pengguna}
                            <button
                              type="button"
                              disabled={verifyingUserId !== null}
                              onclick={() => handleVerifyPasien(user)}
                              aria-label="Verifikasi akun pasien {user.nama_lengkap || ''}"
                              class="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] text-white text-xs font-semibold shadow-2xs transition-all duration-150 disabled:opacity-60 disabled:cursor-wait"
                            >
                              {#if isVerifyingThis}
                                <Loader2 class="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                <span>Memverifikasi...</span>
                              {:else}
                                <CheckCircle2 class="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Verifikasi</span>
                              {/if}
                            </button>
                          {:else if !isPasien}
                            <button
                              type="button"
                              onclick={() => openRoleModal(user)}
                              aria-label="Atur role petugas {user.nama_lengkap || ''}"
                              class="min-h-[36px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-sky-200/90 bg-sky-50/80 text-[#0D4A8C] hover:bg-[#0D4A8C] hover:border-[#0D4A8C] hover:text-white hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] text-xs font-semibold shadow-2xs transition-all duration-150"
                            >
                              <UserCog class="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Atur Role</span>
                            </button>
                          {:else}
                            <span
                              class="text-xs font-medium text-slate-400"
                              title="Role pasien tidak dapat diubah">—</span
                            >
                          {/if}
                        </div>
                      </td>
                    </tr>
                  {/each}
                {/if}
              </tbody>
            </table>
          </div>
        {/if}

        {#if filteredUsers.length > 0}
          <div
            class="px-4 sm:px-5 py-3 bg-slate-50/75 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-muted"
          >
            <span>
              Menampilkan <strong class="text-ink font-semibold">{visibleUsers.length}</strong> dari
              <strong class="text-ink font-semibold">{filteredUsers.length}</strong> akun terdaftar
            </span>

            {#if hasMore}
              <button
                type="button"
                onclick={() => {
                  visibleLimit += PAGE_STEP;
                }}
                class="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200 bg-white hover:bg-sky-50 font-semibold text-[#0D4A8C] transition-colors"
              >
                <span>Muat Lebih Banyak ({filteredUsers.length - visibleList.length} lagi)</span>
                <ChevronDown class="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            {/if}
          </div>
        {/if}
      </section>

      <RiwayatAkunPanel refreshKey={logRefreshKey} />
    </main>
  </div>
</div>

<!-- MODAL: Tambah Akun Petugas Baru -->
{#if showAddModal}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    use:portal
    onclick={(e) => {
      if (e.target === e.currentTarget) closeAddModal();
    }}
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overscroll-none transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {addModalVisible
      ? 'bg-slate-900/50 opacity-100'
      : 'bg-slate-900/0 opacity-0'}"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-tambah-petugas-title"
      class="bg-white border border-slate-200/95 rounded-t-3xl sm:rounded-3xl max-w-2xl w-full max-h-[92dvh] sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {addModalVisible
        ? 'opacity-100 scale-100 translate-y-0'
        : 'opacity-0 sm:scale-95 translate-y-6 sm:translate-y-4'}"
    >
      <!-- Header Modal Deep Azure -->
      <div
        class="shrink-0 px-5 py-4 sm:px-6 bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white flex items-start justify-between gap-3.5"
      >
        <div class="flex items-start gap-3 sm:gap-3.5 min-w-0">
          <div
            class="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-white/15 border border-white/25 text-white shadow-xs flex items-center justify-center shrink-0"
          >
            <Plus class="w-5 h-5" strokeWidth={2.4} aria-hidden="true" />
          </div>
          <div class="min-w-0">
            <span class="text-[11px] font-bold uppercase tracking-wider text-sky-200 block">
              Administrasi Tenaga Puskesmas
            </span>
            <h2
              id="modal-tambah-petugas-title"
              class="font-heading font-bold text-base sm:text-xl text-white leading-tight mt-0.5"
            >
              Tambah Akun Petugas Baru
            </h2>
            <p class="text-xs text-sky-100/90 mt-0.5">
              Akun petugas langsung terverifikasi dan aktif untuk bertugas
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={submitting}
          onclick={() => closeAddModal()}
          aria-label="Tutup dialog"
          class="p-2 rounded-xl border border-white/15 bg-white/10 text-sky-100 hover:text-white hover:bg-white/20 active:scale-95 transition-all duration-150 shrink-0 disabled:opacity-50"
        >
          <X class="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      <form
        onsubmit={handleCreateStaff}
        autocomplete="off"
        class="flex-1 min-h-0 flex flex-col overflow-hidden"
      >
        <div class="p-4 sm:p-6 space-y-5 flex-1 overflow-y-auto overscroll-contain">
          <!-- 1. Pilih Role Petugas -->
          <div class="space-y-2">
            <span class="block text-xs font-bold uppercase tracking-wider text-ink">
              1. Pilih Role Petugas <span class="text-rose-600">*</span>
            </span>

            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5">
              {#each ROLE_OPTIONS as opt (opt.value)}
                {@const Icon = opt.icon}
                {@const selected = form.role === opt.value}
                <button
                  type="button"
                  aria-pressed={selected}
                  disabled={submitting}
                  onclick={() => {
                    form.role = opt.value;
                    if (opt.value !== 'dokter') {
                      form.poli = '';
                      form.nomor_str = '';
                    }
                    if (opt.value !== 'apoteker') {
                      form.nomor_sika = '';
                    }
                  }}
                  class="text-left p-3 sm:p-3.5 rounded-2xl border transition-all duration-150 flex items-center sm:block justify-between gap-3 disabled:opacity-70 {selected
                    ? opt.activeCard
                    : 'border-slate-200/90 bg-white hover:border-sky-300 hover:bg-sky-50/35'}"
                >
                  <div class="flex items-center sm:justify-between gap-2.5 sm:mb-2 min-w-0">
                    <span
                      class="w-9 h-9 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0 transition-colors {selected
                        ? opt.activeIcon
                        : opt.idleIcon}"
                    >
                      <Icon class="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div class="sm:hidden min-w-0">
                      <p class="text-xs font-bold text-ink truncate">{opt.label}</p>
                      <p class="text-[11px] text-muted truncate">{opt.desc}</p>
                    </div>
                    <span
                      class="hidden sm:inline-block px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold {selected
                        ? opt.activeBadge
                        : 'bg-slate-50 text-slate-600 border-slate-200'}"
                    >
                      {opt.kode}
                    </span>
                  </div>

                  <span
                    class="sm:hidden px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold shrink-0 {selected
                      ? opt.activeBadge
                      : 'bg-slate-50 text-slate-600 border-slate-200'}"
                  >
                    {opt.kode}
                  </span>

                  <p class="hidden sm:block text-xs font-bold text-ink">{opt.label}</p>
                  <p class="hidden sm:block text-[11px] text-muted mt-0.5 leading-tight">{opt.desc}</p>
                </button>
              {/each}
            </div>
          </div>

          <!-- 2. Identitas & Kredensial Login -->
          <div class="space-y-3.5 pt-2 border-t border-slate-100">
            <span class="block text-xs font-bold uppercase tracking-wider text-ink">
              2. Identitas & Kredensial Login
            </span>

            <div class="space-y-1.5">
              <label for="petugas-nama" class="block text-xs font-bold text-[#072448]">
                Nama Lengkap & Gelar <span class="text-rose-600">*</span>
              </label>
              <input
                id="petugas-nama"
                name="medipath_staff_fullname"
                type="text"
                autocomplete="off"
                readonly
                onfocus={unlockAutofillGuard}
                onclick={unlockAutofillGuard}
                required
                disabled={submitting}
                bind:value={form.nama_lengkap}
                placeholder="Contoh: Dr. Rina Melati"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div class="space-y-1.5">
                <label for="petugas-username" class="block text-xs font-bold text-[#072448]">
                  Username Login <span class="text-rose-600">*</span>
                </label>
                <input
                  id="petugas-username"
                  name="medipath_staff_username"
                  type="text"
                  autocomplete="off"
                  readonly
                  onfocus={unlockAutofillGuard}
                  onclick={unlockAutofillGuard}
                  required
                  disabled={submitting}
                  bind:value={form.username}
                  placeholder="Contoh: dr.rina"
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>

              <div class="space-y-1.5">
                <label for="petugas-email" class="block text-xs font-bold text-[#072448]">
                  Email <span class="text-rose-600">*</span>
                </label>
                <input
                  id="petugas-email"
                  name="medipath_staff_email"
                  type="email"
                  autocomplete="off"
                  readonly
                  onfocus={unlockAutofillGuard}
                  onclick={unlockAutofillGuard}
                  required
                  disabled={submitting}
                  bind:value={form.email}
                  placeholder="nama@jatirangga.id"
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
            </div>

            <div class="space-y-1.5">
              <label for="petugas-password" class="block text-xs font-bold text-[#072448]">
                Kata Sandi Awal <span class="text-rose-600">*</span>
              </label>
              <div class="relative">
                <input
                  id="petugas-password"
                  name="medipath_staff_secret"
                  type={showPassword ? 'text' : 'password'}
                  autocomplete="new-password"
                  readonly
                  onfocus={unlockAutofillGuard}
                  onclick={unlockAutofillGuard}
                  required
                  minlength="6"
                  disabled={submitting}
                  bind:value={form.password}
                  placeholder="Minimal 6 karakter"
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white pl-3.5 pr-11 py-2.5 text-base sm:text-sm text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
                <button
                  type="button"
                  onclick={() => (showPassword = !showPassword)}
                  aria-label={showPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                  class="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-[#0D4A8C] transition-colors"
                >
                  {#if showPassword}
                    <EyeOff class="w-4 h-4" aria-hidden="true" />
                  {:else}
                    <Eye class="w-4 h-4" aria-hidden="true" />
                  {/if}
                </button>
              </div>
            </div>
          </div>

          <!-- 3. Data Kepegawaian & Unit Tugas -->
          <div class="space-y-3.5 pt-2 border-t border-slate-100">
            <span class="block text-xs font-bold uppercase tracking-wider text-ink">
              3. Data Kepegawaian & Unit Tugas
            </span>

            {#if !form.role}
              <p class="text-xs text-slate-500 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                Pilih role petugas pada bagian 1 untuk menentukan unit tugas dan atribut profesi.
              </p>
            {/if}

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {#if form.role === 'dokter'}
                <div class="space-y-1.5">
                  <label for="petugas-poli" class="block text-xs font-bold text-[#072448]">
                    Poliklinik Tugas <span class="text-rose-600">*</span>
                  </label>
                  <select
                    id="petugas-poli"
                    disabled={submitting}
                    bind:value={form.poli}
                    class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                  >
                    <option value="" disabled>Pilih poliklinik tugas...</option>
                    {#each POLI_OPTIONS as poli (poli)}
                      <option value={poli}>{poli}</option>
                    {/each}
                  </select>
                </div>

                <div class="space-y-1.5">
                  <label for="petugas-str" class="block text-xs font-bold text-[#072448]">
                    Nomor STR
                  </label>
                  <input
                    id="petugas-str"
                    name="medipath_staff_str"
                    type="text"
                    autocomplete="off"
                    disabled={submitting}
                    bind:value={form.nomor_str}
                    placeholder="Opsional — Contoh: STR-321100..."
                    class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                  />
                </div>
              {:else if form.role === 'apoteker'}
                <div class="space-y-1.5 sm:col-span-2">
                  <label for="petugas-sika" class="block text-xs font-bold text-[#072448]">
                    Nomor SIKA
                  </label>
                  <input
                    id="petugas-sika"
                    name="medipath_staff_sika"
                    type="text"
                    autocomplete="off"
                    disabled={submitting}
                    bind:value={form.nomor_sika}
                    placeholder="Opsional — Contoh: SIKA-327500..."
                    class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                  />
                </div>
              {/if}

              <div class="space-y-1.5 sm:col-span-2">
                <label for="petugas-nip" class="block text-xs font-bold text-[#072448]">
                  NIP / Nomor Pegawai Puskesmas
                </label>
                <input
                  id="petugas-nip"
                  name="medipath_staff_nip"
                  type="text"
                  autocomplete="off"
                  disabled={submitting}
                  bind:value={form.nip}
                  placeholder="Opsional — Nomor Induk Pegawai"
                  class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
                />
              </div>
            </div>
          </div>

          <!-- Ringkasan Akun Baru -->
          <div
            class="p-3.5 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs {activeAddRoleOption
              ? activeAddRoleOption.previewBox
              : 'bg-slate-50 border-slate-200/90 text-slate-600'}"
          >
            <div class="flex items-center gap-2 min-w-0">
              <ActiveAddRoleIcon class="w-4 h-4 shrink-0" aria-hidden="true" />
              <span class="font-semibold truncate">
                {form.nama_lengkap.trim() || 'Nama petugas baru'}
              </span>
              <ArrowRight class="w-3.5 h-3.5 shrink-0 opacity-70" aria-hidden="true" />
              {#if activeAddRoleOption}
                <span class="font-bold">
                  {activeAddRoleOption.label}{form.role === 'dokter' && form.poli ? ` (${form.poli})` : ''}
                </span>
              {:else}
                <span class="font-semibold text-amber-700">Role belum dipilih</span>
              {/if}
            </div>
            <span class="inline-flex items-center gap-1 font-mono text-[11px] font-bold">
              <Sparkles class="w-3 h-3" aria-hidden="true" />
              <span>Langsung Aktif</span>
            </span>
          </div>
        </div>

        <!-- Footer Modal -->
        <div
          class="shrink-0 px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-50/90 border-t border-slate-200/80 grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2.5"
        >
          <button
            type="button"
            onclick={() => closeAddModal()}
            disabled={submitting}
            class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100/80 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-60"
          >
            Batal
          </button>

          <button
            type="submit"
            disabled={submitting}
            aria-busy={submitting}
            class="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl text-white text-xs sm:text-sm font-semibold shadow-sm hover:shadow transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:opacity-60 {activeAddRoleOption
              ? activeAddRoleOption.submitBtn
              : 'bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7]'}"
          >
            {#if submitting}
              <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Simpan Akun Petugas</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<!-- MODAL: Atur Role & Atribut Petugas -->
{#if roleModalUser}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    use:portal
    onclick={(e) => {
      if (e.target === e.currentTarget) closeRoleModal();
    }}
    class="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6 overscroll-none transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {roleModalVisible
      ? 'bg-slate-900/50 opacity-100'
      : 'bg-slate-900/0 opacity-0'}"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-ubah-role-title"
      class="bg-white border border-slate-200/95 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[92dvh] sm:max-h-[90vh] flex flex-col shadow-2xl overflow-hidden transition-all duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] {roleModalVisible
        ? 'opacity-100 scale-100 translate-y-0'
        : 'opacity-0 sm:scale-95 translate-y-6 sm:translate-y-4'}"
    >
      <div
        class="shrink-0 px-5 py-4 sm:px-6 bg-gradient-to-r from-[#072448] via-[#0D4A8C] to-[#0277BD] text-white flex items-start justify-between gap-3"
      >
        <div class="flex items-start gap-3 min-w-0">
          <div
            class="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0"
          >
            <ShieldCheck class="w-5 h-5 text-white" aria-hidden="true" />
          </div>
          <div class="min-w-0">
            <span class="text-[11px] font-bold uppercase tracking-wider text-sky-200 block">
              Penugasan Petugas
            </span>
            <h2 id="modal-ubah-role-title" class="font-heading text-base sm:text-lg font-bold text-white">
              Atur Role Petugas
            </h2>
            <p class="text-xs text-sky-100/90 truncate">{roleModalUser.nama_lengkap}</p>
          </div>
        </div>

        <button
          type="button"
          disabled={savingRole}
          onclick={() => closeRoleModal()}
          aria-label="Tutup dialog"
          class="p-2 rounded-xl border border-white/15 bg-white/10 text-sky-100 hover:text-white hover:bg-white/20 transition-colors shrink-0 disabled:opacity-50"
        >
          <X class="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <form onsubmit={handleSaveRole} class="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div class="p-4 sm:p-6 space-y-4 flex-1 overflow-y-auto overscroll-contain">
          <div class="space-y-1.5">
            <label for="select-next-role" class="block text-xs font-bold text-[#072448]">
              Role Akses Petugas
            </label>
            <select
              id="select-next-role"
              disabled={savingRole}
              bind:value={editForm.role}
              class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
            >
              <option value="dokter">Dokter</option>
              <option value="apoteker">Apoteker</option>
              <option value="admin_loket">Admin Loket</option>
            </select>
          </div>

          {#if editForm.role === 'dokter'}
            <div class="space-y-1.5">
              <label for="select-next-poli" class="block text-xs font-bold text-[#072448]">
                Poliklinik Tugas
              </label>
              <select
                id="select-next-poli"
                disabled={savingRole}
                bind:value={editForm.poli}
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#072448] focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              >
                {#each POLI_OPTIONS as poli (poli)}
                  <option value={poli}>{poli}</option>
                {/each}
              </select>
            </div>

            <div class="space-y-1.5">
              <label for="edit-str" class="block text-xs font-bold text-[#072448]">
                Nomor STR
              </label>
              <input
                id="edit-str"
                type="text"
                disabled={savingRole}
                bind:value={editForm.nomor_str}
                placeholder="Opsional"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              />
            </div>
          {:else if editForm.role === 'apoteker'}
            <div class="space-y-1.5">
              <label for="edit-sika" class="block text-xs font-bold text-[#072448]">
                Nomor SIKA
              </label>
              <input
                id="edit-sika"
                type="text"
                disabled={savingRole}
                bind:value={editForm.nomor_sika}
                placeholder="Opsional"
                class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
              />
            </div>
          {/if}

          <div class="space-y-1.5">
            <label for="edit-nip" class="block text-xs font-bold text-[#072448]">
              NIP / Nomor Pegawai
            </label>
            <input
              id="edit-nip"
              type="text"
              disabled={savingRole}
              bind:value={editForm.nip}
              placeholder="Opsional"
              class="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50/60 focus:bg-white px-3.5 py-2.5 text-base sm:text-sm font-mono text-[#072448] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0D4A8C]/25 focus:border-[#0D4A8C] transition-all duration-200"
            />
          </div>
        </div>

        <div
          class="shrink-0 px-4 py-3.5 sm:px-6 sm:py-4 bg-slate-50/90 border-t border-slate-200/80 grid grid-cols-[auto_1fr] sm:flex sm:items-center sm:justify-end gap-2.5"
        >
          <button
            type="button"
            onclick={() => closeRoleModal()}
            disabled={savingRole}
            class="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100/80 text-xs sm:text-sm font-semibold text-slate-700 transition-colors disabled:opacity-60"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={savingRole}
            aria-busy={savingRole}
            class="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7] text-white text-xs sm:text-sm font-semibold shadow-sm transition-all duration-200 disabled:opacity-60"
          >
            {#if savingRole}
              <Loader2 class="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>Menyimpan...</span>
            {:else}
              <Save class="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Simpan Perubahan</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}

<style>
  @keyframes bannerSlideIn {
    from {
      opacity: 1;
      transform: translateY(-4px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .banner-enter {
    animation: bannerSlideIn 0.28s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
</style>