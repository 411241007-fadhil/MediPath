import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte()],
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
