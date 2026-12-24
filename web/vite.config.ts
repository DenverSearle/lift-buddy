import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "favicon.svg", "logo.svg", "icon.svg", "apple-touch-icon-180x180.png"],
      manifest: {
        // Always two words: a separate weightlifting app uses "LiftBuddy".
        name: "Lift Buddy",
        short_name: "Lift Buddy",
        description: "Find parents at your school who live nearby and drive at similar times.",
        theme_color: "#0f766e",
        background_color: "#f7f7f5",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "pwa-64x64.png", sizes: "64x64", type: "image/png" },
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallback: "/index.html",
        // Firebase Hosting serves the auth handler under /__/; never intercept it.
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
  test: {
    include: ["src/**/*.test.ts"],
  },
});
