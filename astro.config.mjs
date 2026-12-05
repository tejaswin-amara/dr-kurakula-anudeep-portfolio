import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://dr-kurakula-anudeep.vercel.app",
  output: "static",
  vite: {
    build: {
      // Astro inlines a stylesheet smaller than this into the page, so the two small sheets that used to
      // be separate render-blocking requests (the at-a-glance figures and the page extras) ride in the
      // HTML. The big shared sheet stays external and cached. Astro hashes inline styles for the CSP.
      assetsInlineLimit: 8192,
    },
  },
  trailingSlash: "ignore",
  // No Markdown code blocks on this site; Shiki's inline styles would conflict with the CSP.
  markdown: { syntaxHighlight: false },
  // Hash-based CSP in a <meta> tag on every page: no 'unsafe-inline' for scripts or styles.
  // vercel.json sends the directives a meta tag cannot carry (frame-ancestors, object-src, ...).
  security: {
    csp: true,
  },
});
