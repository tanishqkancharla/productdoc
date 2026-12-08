import { fileURLToPath } from "node:url";
import { defineConfig, mergeConfig } from "vite";
// Starts from the app's own config, so aliases, CSS, and plugins match the app's.
import app from "../../previews-app/vite.config";

const here = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default mergeConfig(
  app,
  defineConfig({
    root: here("."),
    base: "./",
    build: {
      outDir: process.env.PRODUCT_DOC_OUT,
      emptyOutDir: true,
      rollupOptions: { input: here("previews.html") },
    },
  }),
);
