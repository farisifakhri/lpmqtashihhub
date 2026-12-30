import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { scriptPolicyPlugin } from './script-policy.js';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), scriptPolicyPlugin()],
  // Server E2E (Playwright) memakai folder cache sendiri agar tidak bentrok dengan server dev harian.
  cacheDir: process.env.VITE_CACHE_DIR || 'node_modules/.vite',
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src')
    },
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  build: {
    // Tanpa manualChunks: memaksa @tiptap ke chunk sendiri ikut menarik React ke sana,
    // sehingga editor 600 KB terunduh di setiap halaman. Tiptap sudah terpisah lewat lazy import.
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // nginx produksi menyajikan .mjs sebagai application/octet-stream + nosniff, sehingga worker pdf.js ditolak
        // browser ("Berkas PDF tidak dapat dibaca" di Cek Keaslian STT). Ekstensi .js selalu bertipe JavaScript.
        assetFileNames: (asset) => ((asset.names?.[0] ?? asset.name ?? '').endsWith('.mjs')
          ? 'assets/[name]-[hash].js'
          : 'assets/[name]-[hash][extname]'),
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
    testTimeout: 10000,
  },
});
