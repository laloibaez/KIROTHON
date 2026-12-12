/**
 * Tailwind solo lee tokens (src/styles/tokens.css). No hay colores, radios,
 * sombras ni espacios propios aquí: todo es var(--...).
 * @type {import('tailwindcss').Config}
 */
const unit = (n) => (n === 0 ? '0px' : `calc(var(--space-unit) * ${n})`);
const steps = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 72, 80, 96];
const spacing = Object.fromEntries(steps.map((n) => [String(n), unit(n)]));
spacing.px = '1px';

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: ['selector', '[data-theme="dark"]'],
  theme: {
    spacing,
    extend: {
      fontFamily: { sans: ['var(--font-sans)'] },
      fontSize: {
        xs: ['var(--text-xs)', { lineHeight: '1rem' }],
        sm: ['var(--text-sm)', { lineHeight: '1.25rem' }],
        base: ['var(--text-base)', { lineHeight: '1.5rem' }],
        lg: ['var(--text-lg)', { lineHeight: '1.75rem' }],
        xl: ['var(--text-xl)', { lineHeight: '1.75rem' }],
        '2xl': ['var(--text-2xl)', { lineHeight: '2rem' }],
        '3xl': ['var(--text-3xl)', { lineHeight: '2.25rem' }],
      },
      colors: {
        bg: 'var(--color-bg)',
        card: 'var(--color-card)',
        border: 'var(--color-border)',
        text: 'var(--color-text)',
        'text-soft': 'var(--color-text-soft)',
        primary: 'var(--color-primary)',
        'primary-fg': 'var(--color-primary-fg)',
        'primary-hover': 'var(--color-primary-hover)',
        'primary-soft': 'var(--color-primary-soft)',
        high: 'var(--color-high)', 'high-bg': 'var(--color-high-bg)', 'high-fg': 'var(--color-high-fg)',
        amber: 'var(--color-amber)', 'amber-bg': 'var(--color-amber-bg)', 'amber-fg': 'var(--color-amber-fg)',
        neutral: 'var(--color-neutral)', 'neutral-bg': 'var(--color-neutral-bg)', 'neutral-fg': 'var(--color-neutral-fg)',
        verified: 'var(--color-verified)', 'verified-bg': 'var(--color-verified-bg)', 'verified-fg': 'var(--color-verified-fg)',
        'on-high': 'var(--color-on-high)',
        'brand-from': 'var(--color-brand-from)', 'brand-to': 'var(--color-brand-to)',
        'hero-from': 'var(--color-hero-from)', 'hero-to': 'var(--color-hero-to)', 'on-hero': 'var(--color-on-hero)',
        accent: 'var(--color-accent)',
        glass: 'var(--glass-bg)',
        scrim: 'var(--color-scrim)',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        card: 'var(--radius-card)',
        xl2: 'var(--radius-xl)',
        full: 'var(--radius-pill)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        'card-hover': 'var(--shadow-card-hover)',
        soft: 'var(--shadow-soft)',
        glow: 'var(--shadow-glow)',
      },
      backgroundImage: {
        'gradient-brand': 'var(--gradient-brand)',
        'gradient-hero': 'var(--gradient-hero)',
        'gradient-soft': 'var(--gradient-soft)',
      },
      keyframes: {
        'fade-up': { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'translateY(0)' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-up': 'fade-up var(--motion-base) ease both',
        'fade-in': 'fade-in var(--motion-base) ease both',
      },
      minHeight: { touch: 'var(--touch-min)' },
      minWidth: { touch: 'var(--touch-min)' },
      zIndex: { 'map-ui': 'var(--z-map-ui)', nav: 'var(--z-nav)', modal: 'var(--z-modal)', toast: 'var(--z-toast)' },
      transitionDuration: { fast: 'var(--motion-fast)', base: 'var(--motion-base)' },
    },
  },
  plugins: [],
};
