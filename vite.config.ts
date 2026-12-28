import { defineConfig } from "vite";

// Vercel serves at the root, GitHub Pages project sites at /<repo>/. The Pages workflow
// passes PAGES_BASE (actions/configure-pages base_path) and PUBLIC_SITE_ORIGIN (the
// published origin) so absolute asset URLs, the canonical link and the Open Graph tags
// all point at the host the build is deployed to.
const withSlash = (value: string): string => (value.endsWith("/") ? value : `${value}/`);
const vercelOrigin = "https://nightshift-port-meridian.vercel.app/";
const pagesBase = process.env.PAGES_BASE;
const siteOrigin = withSlash(process.env.PUBLIC_SITE_ORIGIN || vercelOrigin);

// Assets under /assets are revalidated (GLB manifests change with each asset build);
// Vite's hashed bundles land in /static and can be cached immutably.
export default defineConfig({
  base: withSlash(pagesBase && pagesBase.trim() ? pagesBase : "/"),
  plugins: [
    {
      name: "nightshift-site-origin",
      transformIndexHtml(html: string): string {
        return siteOrigin === vercelOrigin ? html : html.split(vercelOrigin).join(siteOrigin);
      },
    },
  ],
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
