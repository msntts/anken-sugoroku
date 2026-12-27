import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// --mode demo のときは、サーバーなしで開ける HTML 1枚にまとめる
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === "demo" ? [viteSingleFile()] : [])],
  server: { proxy: { "/api": "http://127.0.0.1:3000" } },
}));
