import { defineConfig } from "vite";

// Assets under /assets are revalidated (GLB manifests change with each asset build);
// Vite's hashed bundles land in /static and can be cached immutably.
export default defineConfig({
  base: "/",
  define: {
    __BUILD_COMMIT__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || process.env.GITHUB_SHA || process.env.BUILD_COMMIT || ""),
  },
  build: {
    target: "es2022",
    assetsDir: "static",
    assetsInlineLimit: 0,
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
        },
      },
    },
  },
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4317 },
});
