import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './modules/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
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
