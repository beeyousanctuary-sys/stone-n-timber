/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        serif: ['"Cormorant Garamond"', 'Georgia', 'serif'],
      },
      // Named sizes were 12–24px. Body and helpers need to stay readable
      // for homeowners on a phone, so the whole scale steps up together.
      fontSize: {
        xs: ['1rem', { lineHeight: '1.5' }],
        sm: ['1.0625rem', { lineHeight: '1.55' }],
        base: ['1.125rem', { lineHeight: '1.6' }],
        lg: ['1.375rem', { lineHeight: '1.4' }],
        xl: ['1.625rem', { lineHeight: '1.3' }],
        '2xl': ['2rem', { lineHeight: '1.2' }],
        '3xl': ['2.375rem', { lineHeight: '1.15' }],
        '4xl': ['2.75rem', { lineHeight: '1.1' }],
      },
      minHeight: {
        11: '3rem',
      },
    },
  },
  plugins: [],
};
