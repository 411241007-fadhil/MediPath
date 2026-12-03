import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

const proxyConfig = {
  '/api': {
    target: 'http://localhost:5000',
    changeOrigin: true,
  },
};

export default defineConfig({
  plugins: [svelte()],
  optimizeDeps: {
    include: ['@lucide/svelte'],
  },
  server: {
    allowedHosts: true,
    proxy: proxyConfig,
  },
  preview: {
    allowedHosts: true,
    proxy: proxyConfig,
  },
  esbuild: {
    legalComments: 'none',
    drop: ['debugger'],
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    sourcemap: false,
    reportCompressedSize: false,
    modulePreload: {
      polyfill: false,
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalizedId = id.replace(/\\/g, '/');
          if (normalizedId.includes('/node_modules/svelte/')) return 'vendor-svelte';
          if (normalizedId.includes('/node_modules/@lucide/svelte/')) return 'vendor-icons';
        },
      },
    },
  },
});