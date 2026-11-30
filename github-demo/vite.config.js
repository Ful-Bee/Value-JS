import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  root: __dirname,
  plugins: [vue()],
  server: {
    host: "127.0.0.1",
    port: 5190,
    strictPort: true,
  },
});
