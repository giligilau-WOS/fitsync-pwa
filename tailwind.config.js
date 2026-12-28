/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0B0F17',
        surface: '#131A26',
        elevated: '#1C2536',
        borderSubtle: '#263246',
        fat: '#10B981',
        strength: '#38BDF8',
        cardio: '#F97316',
        alert: '#F43F5E',
      },
      fontFamily: {
        sans: ['Inter', 'Noto Sans TC', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
