/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#050E1B',
          900: '#0A1A2F',
          800: '#102541',
          700: '#173356',
          600: '#1F4470',
        },
        brand: {
          50: '#EFF5FF',
          100: '#DBE8FE',
          300: '#93B4FD',
          400: '#6090FA',
          500: '#3B76F6',
          600: '#1D4ED8',
          700: '#1A3FAC',
        },
        signal: {
          ok: '#0E9F6E',
          warn: '#D97706',
          danger: '#DC2626',
          info: '#2563EB',
        },
      },
      // Tailwind's default opacity scale jumps 5 → 10 → 20; these are the
      // intermediate steps used across the dashboard's muted text and borders.
      opacity: {
        3: '0.03',
        6: '0.06',
        8: '0.08',
        12: '0.12',
        15: '0.15',
        18: '0.18',
        22: '0.22',
        35: '0.35',
        45: '0.45',
        55: '0.55',
        65: '0.65',
        85: '0.85',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,37,65,0.05), 0 8px 24px -12px rgba(16,37,65,0.18)',
      },
    },
  },
  plugins: [],
}
