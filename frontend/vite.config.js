import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
  server: {
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  preview: {
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5000',
        changeOrigin: true,
      },
    },
  },
  build: {
    // Pisahkan pustaka pihak ketiga agar di-cache terpisah dari kode aplikasi.
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@lucide')) return 'ikon';
          if (id.includes('node_modules/axios')) return 'http';
        },
      },
    },
  },
});