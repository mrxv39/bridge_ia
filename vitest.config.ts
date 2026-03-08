import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Configuración Vitest + coverage con provider v8 (opciones válidas)
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/main.tsx", "src/vite-env.d.ts"]
    },
  },
});
