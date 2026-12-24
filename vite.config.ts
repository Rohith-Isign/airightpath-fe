import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [
    react(),
    {
      // Zod 4.6.7 mentions a purity marker in prose. Rollup mistakes that
      // documentation for an annotation; preserve the real call annotations.
      name: "normalize-zod-comment",
      enforce: "pre",
      transform(code, id) {
        if (!id.replace(/\\/g, "/").endsWith("/zod/v4/core/regexes.js")) return;
        const normalized = code.replace(/`@__PURE__`/g, "`PURE`");
        if (normalized !== code) return { code: normalized, map: null };
      },
    },
  ],
  build: {
    // Routes are lazy-loaded. ExcelJS ships an indivisible ~937 kB browser
    // bundle, and face detection is ~589 kB; both load only when requested.
    // Keep a 1 MB ceiling for these optional libraries, not the entry bundle.
    chunkSizeWarningLimit: 1000,
  },
  define: {
    global: "globalThis",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: "0.0.0.0", // allow external devices (mobile) to connect
    port: 5173, // explicit port (default)
    proxy: {
      "/api": {
        target: "http://localhost:8081",
        changeOrigin: true,
        secure: false,
      },
    },
  },
  optimizeDeps: {
    // Pre-bundle lucide-react so its icons load as ONE optimized dependency.
    // Excluding it makes the dev server serve every icon as a separate module
    // request (hundreds/thousands of requests on reload), hurting load time.
    include: ["lucide-react"],
  },
});
