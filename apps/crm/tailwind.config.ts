import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        lcw: {
          navy: '#1A2C43',
          blue: '#1E95D0',
          white: '#FFFFFF',
          bg: '#F5F7FA',
        },
      },
    },
  },
  plugins: [],
};

export default config;
