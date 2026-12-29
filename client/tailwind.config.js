/** @type {import('tailwindcss').Config} */
export default {
  // Resolve scans from this config file, even when Vite is launched from the repo root.
  content: {
    relative: true,
    files: ['./index.html', './src/**/*.{js,jsx}'],
  },
  theme: {
    extend: {
      colors: {
        forest: '#126b50',
        mint: '#e8f5ee',
        ink: '#15352a',
        muted: '#718179',
      },
      fontFamily: { sans: ['DM Sans', 'sans-serif'], display: ['Manrope', 'sans-serif'] },
      boxShadow: { soft: '0 18px 55px rgba(24, 65, 47, .09)' },
    },
  },
  plugins: [],
};
