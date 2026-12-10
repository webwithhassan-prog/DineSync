/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      // Staff screens use the website palette: "zinc" is a warm, green-tinted neutral ending in the
      // brand's deep green, and "emerald" is the softer leaf green used for "ready" states.
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
      },
      colors: {
        zinc: {
          50: '#faf8f1', 100: '#f2f0e8', 200: '#e3e4da', 300: '#cfd4c8', 400: '#98a399', 500: '#627066',
          600: '#53665d', 700: '#3d5148', 800: '#24453a', 900: '#193b32', 950: '#0f2a22',
        },
        emerald: {
          50: '#eef6ef', 100: '#d9ecdb', 200: '#b7dcbc', 300: '#8fc79a', 400: '#7cc08e', 500: '#3d8456',
          600: '#357249', 700: '#2f6742', 800: '#285537', 900: '#21452e', 950: '#11271a',
        },
        brand: {
          50: '#fff7ed',
          100: '#ffedd5',
          200: '#fed7aa',
          300: '#fdba74',
          400: '#fb923c',
          500: '#f97316',
          600: '#ea580c',
          700: '#c2410c',
          800: '#9a3412',
          900: '#7c2d12',
        }
      },
      animation: {
        'pulse-fast': 'pulse 1s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      }
    },
  },
  plugins: [],
}

