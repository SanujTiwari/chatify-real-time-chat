import daisyui from "daisyui";

const themeColor = (name) => `rgb(var(--chatify-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        slate: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
            .map((shade) => [shade, themeColor(`slate-${shade}`)])
        ),
        cyan: { 300: themeColor("cyan-300"), 400: themeColor("cyan-400") },
        red: { 300: themeColor("red-300"), 400: themeColor("red-400") },
        emerald: { 400: themeColor("emerald-400") },
        pink: { 400: themeColor("pink-400") },
        violet: { 400: themeColor("violet-400") },
        amber: { 300: themeColor("amber-300") },
      },
      animation: {
        border: "border 4s linear infinite",
      },
      keyframes: {
        border: {
          to: { "--border-angle": "360deg" },
        },
      },
    },
  },
  plugins: [daisyui],
};
