/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        urgency: {
          1: '#22c55e',
          2: '#86efac',
          3: '#facc15',
          4: '#f97316',
          5: '#ef4444',
        },
      },
    },
  },
  plugins: [],
};
