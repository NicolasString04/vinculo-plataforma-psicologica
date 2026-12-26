import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],

  build: {
    rollupOptions: {
      output: {
        // Bibliotecas grandes em arquivos próprios: ficam em
        // cache do navegador e não são rebaixadas a cada deploy.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;

          if (id.includes("firebase") || id.includes("@firebase")) {
            return "firebase";
          }

          if (
            id.includes("react-dom") ||
            id.includes("react-router") ||
            id.includes("/react/") ||
            id.includes("scheduler")
          ) {
            return "react";
          }
        },
      },
    },
  },

  server: {
    proxy: {
      "/api/triagem": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },

      "/api/feedback": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },

      "/api/profissional": {
  target: "http://127.0.0.1:8787",
  changeOrigin: true,
},

      "/api/admin": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },

    },
  },
});