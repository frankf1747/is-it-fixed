import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./", // GitHub Pages serves the site from a sub-folder
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 1500 },
  test: { include: ["tests/**/*.test.ts"] },
});
