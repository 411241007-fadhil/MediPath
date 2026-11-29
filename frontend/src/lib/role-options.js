// Pilihan peran petugas beserta kelas tampilannya (dipakai halaman Manajemen Role & Verifikasi Akun).
import { Stethoscope, Pill, ClipboardList } from '@lucide/svelte';

export const ROLE_OPTIONS = [
  {
    value: 'dokter',
    label: 'Dokter',
    kode: 'Medis',
    desc: 'Poliklinik & Resep',
    icon: Stethoscope,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    avatarClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    activeCard: 'bg-indigo-50/85 border-indigo-600 ring-2 ring-indigo-500/20 shadow-xs',
    activeIcon: 'bg-indigo-600 text-white',
    idleIcon: 'bg-indigo-50 text-indigo-600',
    activeBadge: 'bg-white text-indigo-700 border-indigo-200',
    filterActive: 'bg-indigo-600 text-white border-indigo-600 shadow-xs',
    idleIconClass: 'text-indigo-600',
    previewBox: 'bg-indigo-50/80 border-indigo-200 text-indigo-800',
    submitBtn: 'bg-gradient-to-r from-indigo-700 to-indigo-600 hover:from-indigo-800 hover:to-indigo-700',
  },
  {
    value: 'apoteker',
    label: 'Apoteker',
    kode: 'Farmasi',
    desc: 'Farmasi & Stok Obat',
    icon: Pill,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    avatarClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    activeCard: 'bg-emerald-50/85 border-emerald-600 ring-2 ring-emerald-500/20 shadow-xs',
    activeIcon: 'bg-emerald-600 text-white',
    idleIcon: 'bg-emerald-50 text-emerald-600',
    activeBadge: 'bg-white text-emerald-700 border-emerald-200',
    filterActive: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
    idleIconClass: 'text-emerald-600',
    previewBox: 'bg-emerald-50/80 border-emerald-200 text-emerald-800',
    submitBtn: 'bg-gradient-to-r from-emerald-700 to-emerald-600 hover:from-emerald-800 hover:to-emerald-700',
  },
  {
    value: 'admin_loket',
    label: 'Admin Loket',
    kode: 'Loket',
    desc: 'Antrean & Verifikasi',
    icon: ClipboardList,
    badgeClass: 'bg-sky-50 text-[#0D4A8C] border-sky-200',
    avatarClass: 'bg-sky-50 text-[#0D4A8C] border-sky-200/80',
    activeCard: 'bg-sky-50/90 border-[#0D4A8C] ring-2 ring-[#0D4A8C]/20 shadow-xs',
    activeIcon: 'bg-[#0D4A8C] text-white',
    idleIcon: 'bg-sky-50 text-[#0D4A8C]',
    activeBadge: 'bg-white text-[#0D4A8C] border-sky-200',
    filterActive: 'bg-[#0284C7] text-white border-[#0284C7] shadow-xs',
    idleIconClass: 'text-[#0284C7]',
    previewBox: 'bg-sky-50/85 border-sky-200 text-[#0D4A8C]',
    submitBtn: 'bg-gradient-to-r from-[#072448] via-[#0B4382] to-[#0277BD] hover:from-[#072448] hover:to-[#0284C7]',
  },
];

export const ROLE_OPTION_MAP = new Map(ROLE_OPTIONS.map((item) => [item.value, item]));
export const POLI_OPTIONS = ['Poli Umum', 'Poli Gigi', 'Poli KIA'];
