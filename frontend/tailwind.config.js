/** @type {import('tailwindcss').Config} */

// Sistem warna MediPath "Azure".
// Satu warna utama (biru azure), satu warna pendamping (cyan segar, dipakai untuk status "dipanggil"),
// satu warna sorot hangat (sun, hanya untuk penanda "sekarang") dan tiga warna status.
// Nama kelas lama (tealMed, teal, cyan, sky, indigo, emerald, ...) dipertahankan agar seluruh halaman
// ikut berubah dari satu tempat ini.

const azure = {
  50: '#EEF5FF',
  100: '#DBEAFF',
  200: '#BCD6FF',
  300: '#8DB9FB',
  400: '#5A93F2',
  500: '#2F72E4',
  600: '#1558C9',
  700: '#1546A3',
  800: '#173B82',
  900: '#182F63',
  950: '#0E1D40',
};

const aqua = {
  50: '#E8FAFC',
  100: '#C9F3F8',
  200: '#98E7F0',
  300: '#5DD4E4',
  400: '#22BBD2',
  500: '#0AA0BA',
  600: '#0A829A',
  700: '#0C6A7D',
  800: '#115665',
  900: '#134855',
  950: '#082F3A',
};

export default {
  content: ['./index.html', './src/**/*.{js,ts,svelte}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F4F7FB',
        surface: '#FFFFFF',
        ink: '#0B1B33',
        muted: '#55657D',
        line: '#E3EAF3',
        signal: '#FFC857',
        slate: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
          300: '#CBD5E1',
          400: '#94A3B8',
          500: '#64748B',
          600: '#475569',
          700: '#334155',
          800: '#1E293B',
          900: '#0F172A',
          950: '#080F1E',
        },
        teal: azure,
        cyan: azure,
        indigo: azure,
        azure,
        sky: aqua,
        aqua,
        amber: {
          50: '#FFFAEB',
          100: '#FEF0C7',
          200: '#FEDF89',
          300: '#FEC84B',
          400: '#FDB022',
          500: '#F79009',
          600: '#DC6803',
          700: '#B54708',
          800: '#93370D',
          900: '#7A2E0E',
          950: '#4E1D09',
        },
        // Hijau sejati: khusus status "selesai"
        emerald: {
          50: '#ECFDF3',
          100: '#D1FADF',
          200: '#A6F4C5',
          300: '#6CE9A6',
          400: '#32D583',
          500: '#12B76A',
          600: '#079455',
          700: '#067647',
          800: '#085D3A',
          900: '#074D31',
          950: '#053321',
        },
        rose: {
          50: '#FFF1F3',
          100: '#FFE4E8',
          200: '#FECDD6',
          300: '#FEA3B4',
          400: '#FD6F8E',
          500: '#F63D68',
          600: '#E31B54',
          700: '#C01048',
          800: '#A11043',
          900: '#89123E',
          950: '#510B24',
        },
        tealMed: {
          DEFAULT: '#1558C9',
          hover: '#1546A3',
          light: '#EEF5FF',
          border: '#BCD6FF',
        },
        emeraldMed: {
          DEFAULT: '#067647',
          light: '#ECFDF3',
        },
      },
      fontFamily: {
        sans: ['"DM Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        heading: ['"Plus Jakarta Sans"', '"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Skala sudut: kontrol 12-16, kartu 22, panel besar 30.
      borderRadius: {
        md: '8px',
        lg: '12px',
        xl: '16px',
        '2xl': '22px',
        '3xl': '30px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(11, 27, 51, 0.04), 0 12px 32px -16px rgba(21, 88, 201, 0.18)',
        'card-hover': '0 2px 4px rgba(11, 27, 51, 0.05), 0 28px 56px -24px rgba(21, 88, 201, 0.38)',
        header: '0 1px 0 rgba(11, 27, 51, 0.06)',
        dock: '0 20px 48px -14px rgba(11, 27, 51, 0.34), 0 2px 6px rgba(11, 27, 51, 0.08)',
        glow: '0 12px 30px -10px rgba(21, 88, 201, 0.6)',
        xs: '0 1px 2px rgba(11, 27, 51, 0.06)',
        '2xs': '0 1px 2px rgba(11, 27, 51, 0.05)',
      },
      opacity: {
        15: '0.15',
        35: '0.35',
        45: '0.45',
        55: '0.55',
        65: '0.65',
        85: '0.85',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
        spring: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
      },
    },
  },
  plugins: [],
};
