import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        lax: {
          black: '#000000',
          dock: 'rgba(26, 26, 26, 0.8)',
          orangeStart: '#FF8C69',
          orangeEnd: '#FF6B4A',
          purpleStart: '#A78BFA',
          purpleEnd: '#C4B5FD',
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
