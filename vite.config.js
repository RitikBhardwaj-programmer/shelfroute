import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Relative base so the build works under any path (e.g. GitHub Pages).
export default defineConfig({ base: "./", plugins: [react()], server: { port: 5181 } });
