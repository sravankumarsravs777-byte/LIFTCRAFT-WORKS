import type { Config } from 'tailwindcss';
import { LCW_BREAKPOINTS } from '@lcw/shared';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      screens: {
        xs: `${LCW_BREAKPOINTS.xs}px`,
        mobile: `${LCW_BREAKPOINTS.mobile}px`,
        'large-mobile': `${LCW_BREAKPOINTS.largeMobile}px`,
        'small-tablet': `${LCW_BREAKPOINTS.smallTablet}px`,
        tablet: `${LCW_BREAKPOINTS.tablet}px`,
        laptop: `${LCW_BREAKPOINTS.laptop}px`,
        desktop: `${LCW_BREAKPOINTS.desktop}px`,
        wide: `${LCW_BREAKPOINTS.wide}px`,
        'ultra-wide': `${LCW_BREAKPOINTS.ultraWide}px`,
        '4k': `${LCW_BREAKPOINTS.fourK}px`,
      },
      spacing: {
        'page-xs': '1rem',
        'page-mobile': '1.25rem',
        'page-tablet': '1.5rem',
        'page-desktop': '2rem',
        'page-wide': '2.5rem',
      },
      maxWidth: {
        'lcw-content': '100rem',
      },
      fontSize: {
        'fluid-h1': 'clamp(2rem, 5vw, 4.75rem)',
        'fluid-h2': 'clamp(1.75rem, 3.5vw, 3.25rem)',
        'fluid-h3': 'clamp(1.25rem, 2vw, 1.75rem)',
      },
      colors: {
        lcw: {
          navy: '#071A32',
          'navy-light': '#102641',
          blue: '#2563EB',
          white: '#FFFFFF',
          bg: '#F5F6F8',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Plus Jakarta Sans',
          'Segoe UI',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'sans-serif',
        ],
      },
      boxShadow: {
        card: '0 10px 30px -10px rgba(7, 26, 50, 0.12)',
        floating: '0 24px 60px -15px rgba(7, 26, 50, 0.42)',
      },
    },
  },
  plugins: [],
};

export default config;
