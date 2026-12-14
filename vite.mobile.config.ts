// The phone app's web build. `npm run dev:mobile` serves it on :5198 with synthetic
// Lectio pages from ./fixtures-demo (as dev:app does); `npm run build:mobile` writes dist-mobile
// for Capacitor (capacitor.config.ts). The mode is always "mobile": src/lib/platform.ts
// reads it, so nothing here ends up in the extension.
//
// Inside the native shell the dev server still shows the fixtures; run it with
// VITE_LECTIO=live to talk to the real Lectio through native HTTP instead (src/mobile).
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixtures, previewFs } from './vite.app.config';

const __dirname = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string };

export default defineConfig({
  mode: 'mobile',
  // Not under src/entrypoints: WXT builds every folder there into the extension.
  root: resolve(__dirname, 'src/mobile/entry'),
  publicDir: resolve(__dirname, 'public'),
  base: './',
  // .env lives at the repo root, and the keys the extension builds in are named WXT_… there.
  envDir: __dirname,
  envPrefix: ['VITE_', 'WXT_'],
  // What the extension reads from its manifest (src/lib/mobile-ext.ts).
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(version) },
  resolve: { alias: { '@': resolve(__dirname, 'src') } },
  plugins: [react(), tailwindcss(), fixtures()],
  build: { outDir: resolve(__dirname, 'dist-mobile'), emptyOutDir: true },
  server: { port: 5198, strictPort: true, host: '127.0.0.1', cors: false, fs: previewFs },
});
