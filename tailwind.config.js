/** Colours come from the CSS variables in src/index.css, so every page follows light and dark. */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: token('canvas'),
        surface: token('surface'),
        elevated: token('elevated'),
        borderSubtle: token('line'),
        ink: token('ink'),
        mute: token('mute'),
        warn: token('warn'),
        onWarn: token('on-warn'),
        fat: token('fat'),
        strength: token('strength'),
        cardio: token('cardio'),
        alert: token('alert'),
        // Supersets and the rest between sets.
        pair: token('pair'),
        pairOn: token('pair-on'),
        onPair: token('on-pair'),
        rest: token('rest'),
        // Within the goal.
        good: token('good'),
        chartBody: token('chart-body'),
        chartMove: token('chart-move'),
        // One colour per kind of record. White icons and text sit on these in both themes.
        weight: '#17733f',
        meal: '#b4480a',
        water: '#0b69b7',
        move: '#6a3bc0',
        onFill: '#ffffff',
        // Pages not redesigned yet still use these names.
        white: token('ink'),
        slate: {
          100: token('ink'),
          200: token('ink'),
          300: token('ink-2'),
          400: token('mute'),
          500: token('mute'),
          600: token('mute'),
        },
        amber: { 300: token('amber'), 400: token('amber'), 500: '#f59e0b' },
        cyan: { 200: token('cyan'), 300: token('cyan'), 400: token('cyan'), 500: '#06b6d4' },
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          'PingFang TC',
          'Noto Sans TC',
          'Microsoft JhengHei',
          'system-ui',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};
