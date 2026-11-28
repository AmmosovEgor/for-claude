import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  // Release builds (npm run build:single) turn the network duel off: a friend
  // opening the file has no game server to connect to.
  define: { __NET_ENABLED__: 'true' },
  server: { host: true, port: 5173 },
  build: { target: 'es2022', outDir: 'dist', sourcemap: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
} as any);
