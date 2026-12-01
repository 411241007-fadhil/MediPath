import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

function inlineBuildCss() {
  return {
    name: 'inline-build-css',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      if (!ctx.bundle) return html;
      let out = html;
      for (const [fileName, asset] of Object.entries(ctx.bundle)) {
        if (asset.type === 'asset' && fileName.endsWith('.css')) {
          const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`<link[^>]+href=["'][^"']*${escaped}["'][^>]*>`, 'i');
          if (re.test(out)) {
            out = out.replace(re, () => `<style>${asset.source}</style>`);
            delete ctx.bundle[fileName];
          }
        }
      }
      return out;
    },
  };
}

export default defineConfig({
  plugins: [svelte(), inlineBuildCss()],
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