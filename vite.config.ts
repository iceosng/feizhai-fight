import { defineConfig } from 'vite';
import { resolve } from 'path';

// GIE demo app + Fat Otaku Fighter game. Multi-page build.
export default defineConfig({
  server: {
    host: true,
    port: 5173
  },
  build: {
    target: 'es2021',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        'fat-fighter': resolve(__dirname, 'src/games/fat-fighter/index.html')
      }
    }
  }
});
