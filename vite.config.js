import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],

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