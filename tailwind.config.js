/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,jsx,ts,tsx}",
    "./components/**/*.{js,jsx,ts,tsx}",
    "./hooks/**/*.{js,jsx,ts,tsx}",
  ],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      // The app's colour tokens (text-ink, bg-surface, border-line…): one list, shared with components/ui/theme.ts.
      colors: require("./components/ui/colors.json"),
    },
  },
  plugins: [],
}
