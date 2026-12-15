import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The design lab (/lab) is built into local and preview builds only, never production.
  define: { __DESIGN_LAB__: JSON.stringify(process.env.VERCEL_ENV !== "production") },
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // Registered by src/app/updates.ts, which also looks for new versions and reloads only when the app is free.
      injectRegister: false,
      // The app shell and fonts work with no signal; data comes from the persisted query cache.
      workbox: {
        // A new version takes over open pages at once; updates.ts reloads them when the driver isn't mid-task.
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ["**/*.{js,css,html,svg,png,webmanifest,ttf}"],
        // The street map needs a signal anyway, so its library loads when a route is shown rather than with the app.
        globIgnores: ["**/routeMapGl-*", "**/maplibre-gl-worker-*"],
        navigateFallback: "/index.html",
        // Head-out alerts: the push and notification-tap handlers.
        importScripts: ["/push-sw.js"],
        navigateFallbackDenylist: [/^\/api\//, /^\/s\//, /^\/r\//, /^\/q$/, /^\/ogimg/, /^\/privacy\.html$/],
      },
      manifest: {
        id: "/",
        name: "FareLookup",
        short_name: "FareLookup",
        description: "Get a fare and track driving jobs, costs, and earnings.",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#f2f2f7",
        theme_color: "#f2f2f7",
        icons: [
          { src: "/icons/farelookup-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "/icons/farelookup-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        ],
      },
    }),
  ],
  test: {
    include: ["src/**/*.test.ts", "tests/unit/**/*.test.ts"],
    environment: "node",
  },
});
