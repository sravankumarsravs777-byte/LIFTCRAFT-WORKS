import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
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
