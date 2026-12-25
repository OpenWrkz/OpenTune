import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  clearScreen: false,
  server: {
    port: 1422,
    strictPort: true,
    host: "127.0.0.1",
    // Cargo locks files in here while it builds, which crashes the watcher on Windows
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
