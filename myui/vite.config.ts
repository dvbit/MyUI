import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  root: "src/web",
  // Relative URLs: under Home Assistant ingress the app lives at a per-install path.
  base: "./",
  plugins: [solid(), tailwindcss()],
  build: { outDir: "../../dist/web", emptyOutDir: true, target: "es2022" },
  server: {
    proxy: { "/api": { target: "http://localhost:8099", ws: true }, "/theme.css": "http://localhost:8099" },
  },
});
