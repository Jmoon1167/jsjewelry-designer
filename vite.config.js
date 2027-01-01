import { defineConfig } from "vite";
export default defineConfig(({ mode }) => {
  // "vite build --mode preview" builds the pendant page alone, for a private look.
  const preview = mode === "preview";
  return {
    base: preview ? "./" : "/",
    worker: { format: "iife" },
    build: {
      target: "es2022",
      chunkSizeWarningLimit: 800,
      outDir: preview ? "dist-preview" : "dist",
      copyPublicDir: !preview,
      assetsInlineLimit: 0,
      rollupOptions: {
        input: preview
          ? { pendant: "pendant.html" }
          : { index: "index.html", pendant: "pendant.html" },
      },
    },
  };
});
