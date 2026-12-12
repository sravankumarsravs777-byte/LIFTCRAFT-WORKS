import type { Config } from 'tailwindcss';
import { LCW_BREAKPOINTS } from '@lcw/shared';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './modules/**/*.{js,ts,jsx,tsx,mdx}',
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
      colors: {
        lcw: {
          navy: '#071A32',
          dark: '#102641',
          blue: '#2563EB',
          orange: '#FF8A00',
          white: '#FFFFFF',
          bg: '#F4F7FC',
          text: '#172033',
          success: '#16A36A',
          warning: '#F59E0B',
          error: '#DC2626',
          light: '#EFF6FF',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
