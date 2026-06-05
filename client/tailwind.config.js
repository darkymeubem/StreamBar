/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
      colors: {
        bg:          '#09070F',
        surface:     '#110E1C',
        'surface-2': '#1A1630',
        border:      '#261F3B',
        purple: {
          DEFAULT: '#8B5CF6',
          bright:  '#A78BFA',
          dim:     'rgba(139,92,246,0.15)',
        },
        pink: {
          DEFAULT: '#EC4899',
          dim:     'rgba(236,72,153,0.15)',
        },
        green: {
          DEFAULT: '#4ADE80',
          dim:     'rgba(74,222,128,0.12)',
        },
        amber:  { DEFAULT: '#F59E0B' },
        danger: { DEFAULT: '#F87171' },
      },
      keyframes: {
        dot_pulse: {
          '0%, 100%': { opacity: '1'   },
          '50%':       { opacity: '0.2' },
        },
        live_ring: {
          '0%':   { boxShadow: '0 0 0 0 rgba(236,72,153,0.5)' },
          '70%':  { boxShadow: '0 0 0 6px rgba(236,72,153,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(236,72,153,0)'   },
        },
      },
      animation: {
        dot_pulse: 'dot_pulse 1.8s ease-in-out infinite',
        live_ring: 'live_ring 1.8s ease-out infinite',
      },
    },
  },
  plugins: [],
}
