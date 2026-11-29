/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#020818',
          900: '#050f2e',
          800: '#0a1942',
          700: '#0e2156',
          600: '#122d6f',
        },
        gold: {
          300: '#fde68a',
          400: '#fbbf24',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
        },
        bingo: {
          B: '#3b82f6',
          I: '#8b5cf6',
          N: '#10b981',
          G: '#f59e0b',
          O: '#ef4444',
        },
      },
      fontFamily: {
        display: ['Georgia', 'serif'],
        body: ['Inter', 'system-ui', 'sans-serif'],
      },
      animation: {
        'bounce-slow': 'bounce 2s infinite',
        'pulse-gold': 'pulse 1.5s cubic-bezier(0.4,0,0.6,1) infinite',
        'spin-slow': 'spin 3s linear infinite',
        'float': 'float 3s ease-in-out infinite',
        'number-pop': 'numberPop 0.5s ease-out',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        numberPop: {
          '0%': { transform: 'scale(0.5)', opacity: '0' },
          '70%': { transform: 'scale(1.2)' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      backgroundImage: {
        'casino-gradient': 'linear-gradient(135deg, #020818 0%, #050f2e 50%, #0a1942 100%)',
        'gold-gradient': 'linear-gradient(135deg, #fbbf24 0%, #f59e0b 50%, #d97706 100%)',
        'card-gradient': 'linear-gradient(180deg, #0e2156 0%, #0a1942 100%)',
      },
      boxShadow: {
        'gold': '0 0 20px rgba(251, 191, 36, 0.4)',
        'gold-lg': '0 0 40px rgba(251, 191, 36, 0.6)',
        'card': '0 4px 24px rgba(0,0,0,0.5)',
        'bingo-ball': '0 4px 15px rgba(0,0,0,0.5), inset 0 2px 4px rgba(255,255,255,0.3)',
      },
    },
  },
  plugins: [],
};
