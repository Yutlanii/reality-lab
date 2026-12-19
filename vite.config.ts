/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, strictPort: false },
  preview: { port: 4173 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    // Vendor libraries in their own chunks (cached separately from the app code).
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: 'katex', test: /node_modules[\\/]katex/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/unit/**/*.test.ts', 'tests/numerical/**/*.test.ts', 'tests/integration/**/*.test.{ts,tsx}'],
  },
});
