/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        display: ['Syne', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        bg: '#090C12',
        surface: '#0F1318',
        'surface-2': '#161C24',
        border: '#1E2530',
        green: { DEFAULT: '#22C55E', dim: '#14532D' },
        amber: { DEFAULT: '#F59E0B', dim: '#451A03' },
        red: { DEFAULT: '#EF4444', dim: '#450A0A' },
      },
      keyframes: {
        pulse_dot: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.3' },
        },
        glow: {
          '0%, 100%': { boxShadow: '0 0 8px 1px rgba(34,197,94,0.25)' },
          '50%': { boxShadow: '0 0 16px 3px rgba(34,197,94,0.45)' },
        },
      },
      animation: {
        pulse_dot: 'pulse_dot 2s ease-in-out infinite',
        glow: 'glow 2.5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}

