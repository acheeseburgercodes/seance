/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        abyss: '#030205',
        void: '#08070B',
        obsidian: '#0E0B14',
        surface: '#15101D',
        rim: '#2D203F',
        violet: { DEFAULT: '#8950E6', spectral: '#A779FF', deep: '#5522A8', pale: '#D5BFFF' },
        moon: '#EEEAF4',
        muted: '#93899F',
        ok: '#7FD1AE',
        warn: '#E6C26E',
        bad: '#E5727F',
      },
      fontFamily: {
        rite: ['Cinzel', 'serif'],
        script: ['"Cormorant Garamond"', 'serif'],
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        rim: 'inset 0 0 0 1px #2D203F',
        glow: '0 0 24px -6px rgba(167,121,255,0.55)',
        inner: 'inset 0 1px 0 rgba(213,191,255,0.04), inset 0 0 24px rgba(85,34,168,0.08)',
      },
      keyframes: {
        breathe: { '0%,100%': { opacity: '0.55' }, '50%': { opacity: '1' } },
        draw: { from: { strokeDashoffset: '1' }, to: { strokeDashoffset: '0' } },
        pulseRing: { '0%': { transform: 'scale(0.9)', opacity: '0.7' }, '100%': { transform: 'scale(1.6)', opacity: '0' } },
      },
      animation: {
        breathe: 'breathe 5s ease-in-out infinite',
        pulseRing: 'pulseRing 1.6s ease-out infinite',
      },
    },
  },
  plugins: [],
};
