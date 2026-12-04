/** @type {import('tailwindcss').Config} */
// Token names are kept from v1 so every page inherits the new matte palette.
module.exports = {
  content: ['./src/renderer/**/*.{ts,tsx,html}'],
  theme: {
    extend: {
      colors: {
        abyss: '#070708',
        void: '#0c0c0e',
        obsidian: '#111113',
        surface: '#17171a',
        raised: '#1d1d21',
        rim: '#26262b',
        violet: { DEFAULT: '#9d8cf2', spectral: '#b4a5ff', deep: '#3b3466', pale: '#d9d2ff' },
        pumpkin: { DEFAULT: '#f08a3c', dim: '#8a4a1c' },
        moon: '#ececef',
        muted: '#8b8b94',
        faint: '#5c5c66',
        ok: '#6fcf97',
        warn: '#e8b85c',
        bad: '#ef6b6b',
        blood: '#7a1717',
      },
      fontFamily: {
        sans: ['"Geist Variable"', 'system-ui', 'sans-serif'],
        mono: ['"Geist Mono Variable"', 'ui-monospace', 'monospace'],
        rite: ['"Geist Variable"', 'sans-serif'],
        script: ['"Geist Variable"', 'sans-serif'],
      },
      boxShadow: {
        rim: 'inset 0 0 0 1px #26262b',
        glow: '0 0 0 1px rgba(180,165,255,0.35)',
        inner: 'inset 0 1px 0 rgba(255,255,255,0.03)',
        lift: '0 12px 32px -12px rgba(0,0,0,0.7)',
      },
      keyframes: {
        breathe: { '0%,100%': { opacity: '0.55' }, '50%': { opacity: '1' } },
        pulseRing: { '0%': { transform: 'scale(0.92)', opacity: '0.6' }, '100%': { transform: 'scale(1.5)', opacity: '0' } },
        flicker: { '0%,100%': { opacity: '1' }, '41%': { opacity: '0.92' }, '43%': { opacity: '0.7' }, '45%': { opacity: '0.95' }, '72%': { opacity: '0.85' } },
      },
      animation: {
        breathe: 'breathe 5s ease-in-out infinite',
        pulseRing: 'pulseRing 1.8s ease-out infinite',
        flicker: 'flicker 3.7s infinite',
      },
    },
  },
  plugins: [],
};
