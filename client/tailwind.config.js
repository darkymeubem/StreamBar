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
        bg:          '#F4F1FB',
        surface:     '#FFFFFF',
        'surface-2': '#EDE8F8',
        border:      '#E0D9F5',
        text:        '#1A1020',
        muted:       '#7B6FA0',
        purple: {
          DEFAULT: '#7C3AED',
          light:   '#A78BFA',
          dim:     'rgba(124,58,237,0.08)',
        },
        pink: {
          DEFAULT: '#DB2777',
          dim:     'rgba(219,39,119,0.08)',
        },
        green: {
          DEFAULT: '#16A34A',
          dim:     'rgba(22,163,74,0.1)',
        },
        amber: { DEFAULT: '#D97706' },
        danger:{ DEFAULT: '#DC2626' },
      },
      keyframes: {
        dot_pulse: {
          '0%, 100%': { opacity: '1'   },
          '50%':       { opacity: '0.3' },
        },
        live_ring: {
          '0%':   { boxShadow: '0 0 0 0 rgba(219,39,119,0.4)' },
          '70%':  { boxShadow: '0 0 0 6px rgba(219,39,119,0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(219,39,119,0)'   },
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
