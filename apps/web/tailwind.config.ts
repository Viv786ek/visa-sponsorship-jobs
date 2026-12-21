import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['class'],
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '1rem', screens: { '2xl': '1280px' } },
    extend: {
      colors: {
        border: 'hsl(var(--border) / <alpha-value>)',
        input: 'hsl(var(--input) / <alpha-value>)',
        ring: 'hsl(var(--ring) / <alpha-value>)',
        background: 'hsl(var(--background) / <alpha-value>)',
        foreground: 'hsl(var(--foreground) / <alpha-value>)',
        primary: { DEFAULT: 'hsl(var(--primary) / <alpha-value>)', foreground: 'hsl(var(--primary-foreground))' },
        secondary: { DEFAULT: 'hsl(var(--secondary) / <alpha-value>)', foreground: 'hsl(var(--secondary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted) / <alpha-value>)', foreground: 'hsl(var(--muted-foreground))' },
        accent: { DEFAULT: 'hsl(var(--accent) / <alpha-value>)', foreground: 'hsl(var(--accent-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive) / <alpha-value>)', foreground: 'hsl(var(--destructive-foreground))' },
        ink: { DEFAULT: 'hsl(var(--ink) / <alpha-value>)', raised: 'hsl(var(--ink-raised))', line: 'hsl(var(--ink-line))', foreground: 'hsl(var(--ink-foreground))', muted: 'hsl(var(--ink-muted))' },
        stamp: 'hsl(var(--stamp) / <alpha-value>)',
        success: 'hsl(var(--success) / <alpha-value>)',
        warning: 'hsl(var(--warning) / <alpha-value>)',
        card: { DEFAULT: 'hsl(var(--card) / <alpha-value>)', foreground: 'hsl(var(--card-foreground))' },
      },
      borderRadius: { lg: 'var(--radius)', md: 'calc(var(--radius) - 2px)', sm: 'calc(var(--radius) - 4px)' },
      fontFamily: { sans: ['var(--font-sans)', 'system-ui', 'sans-serif'], display: ['var(--font-display)', 'var(--font-sans)', 'sans-serif'] },
      boxShadow: { lift: 'var(--shadow-lift)' },
      transitionTimingFunction: { out: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      keyframes: {
        shimmer: { to: { transform: 'translateX(100%)' } },
        rise: { from: { opacity: '0', transform: 'translateY(10px)' }, to: { opacity: '1', transform: 'none' } },
        flap: { '0%': { transform: 'rotateX(-90deg)', opacity: '0' }, '60%': { transform: 'rotateX(12deg)', opacity: '1' }, '100%': { transform: 'none', opacity: '1' } },
        stamp: { '0%': { transform: 'scale(1.6) rotate(-14deg)', opacity: '0' }, '70%': { transform: 'scale(0.96) rotate(-6deg)', opacity: '1' }, '100%': { transform: 'scale(1) rotate(-6deg)', opacity: '1' } },
        grow: { from: { transform: 'scaleX(0)' } },
        route: { from: { strokeDashoffset: '1' }, to: { strokeDashoffset: '0' } },
      },
      animation: {
        shimmer: 'shimmer 1.6s ease-in-out infinite',
        rise: 'rise 420ms cubic-bezier(0.22, 1, 0.36, 1) both',
        flap: 'flap 520ms cubic-bezier(0.22, 1, 0.36, 1) both',
        stamp: 'stamp 480ms cubic-bezier(0.22, 1, 0.36, 1) both',
        grow: 'grow 800ms cubic-bezier(0.22, 1, 0.36, 1) both',
        route: 'route 1400ms cubic-bezier(0.22, 1, 0.36, 1) 200ms both',
      },
    },
  },
  plugins: [animate],
};

export default config;
