import localFont from "next/font/local";

// One instance, shared by the home greeting and the /eligibility title.
export const sourceSerif = localFont({
  src: "../public/fonts/source-serif-4-semibold.woff2",
  weight: "600",
  style: "normal",
  display: "swap",
  fallback: ["Georgia", "serif"],
});
