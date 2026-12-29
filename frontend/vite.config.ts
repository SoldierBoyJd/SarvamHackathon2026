import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: { '/api/v1': { target: 'http://127.0.0.1:8000', ws: true } },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
  build: {
    rollupOptions: {
      input: { main: 'index.html', offline: 'offline.html' },
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-data': ['@tanstack/react-query', 'zustand'],
          'vendor-storage': ['dexie'],
          'vendor-icons': ['lucide-react'],
        },
      },
    },
  },
});
