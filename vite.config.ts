import { defineConfig } from 'vite';
import { resolve } from 'path';
import { createVersusApi } from './scripts/versus-server.mjs';

const connectVersus = () => ({
  name: 'local-friend-versus-api',
  configureServer(server) { const api=createVersusApi();server.middlewares.use(api.handle);server.httpServer?.once('close',api.close); },
  configurePreviewServer(server) { const api=createVersusApi();server.middlewares.use(api.handle);server.httpServer.once('close',api.close); },
});

// GIE demo app + Fat Otaku Fighter game. Multi-page build.
export default defineConfig({
  plugins: [connectVersus()],
  server: {
    host: true,
    port: 5173
  },
  worker: {format:'es'},
  build: {
    target: 'es2021',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        'fat-fighter': resolve(__dirname, 'src/games/fat-fighter/index.html'),
        'fat-fighter-versus': resolve(__dirname, 'src/games/fat-fighter/versus.html'),
        'fat-fighter-pose-lab': resolve(__dirname, 'src/games/fat-fighter/pose-lab.html')
      }
    }
  }
});
