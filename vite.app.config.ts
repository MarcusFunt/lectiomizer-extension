// Synthetic previews only. No live proxy or private capture routes.
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dir = resolve(root, 'fixtures-demo');

export const previewFs = { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/fixtures/**'] };

export function fixtures(): Plugin {
  return {
    name: 'lectio-synthetic-preview',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        if (['/__capture', '/__ibog', '/__ibogsvc'].includes(url.pathname)) {
          res.statusCode = 404;
          return res.end();
        }
        if (url.pathname !== '/__lectio') return next();
        const raw = url.searchParams.get('url');
        if (!raw) {
          res.statusCode = 400;
          return res.end('A fixture address is required.');
        }
        let target: URL;
        try { target = new URL(raw); }
        catch {
          res.statusCode = 400;
          return res.end('Invalid fixture address.');
        }
        if (!['https://www.lectio.dk', 'https://lectio.dk'].includes(target.origin) ||
            !target.pathname.startsWith('/lectio/123/')) {
          res.statusCode = 404;
          return res.end('The preview contains only synthetic school 123.');
        }
        target.searchParams.sort();
        const key = (target.pathname + target.search).toLowerCase();
        const indexFile = resolve(dir, 'index.json');
        const index: Record<string, string> = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : {};
        // Convenience for preview navigation only. Tests load explicitly named synthetic files.
        // Only the first synthetic thread has a full thread fixture.
        const thread = target.pathname.toLowerCase().endsWith('/beskeder2.aspx') &&
          target.searchParams.get('type')?.toLowerCase() === 'visbesked';
        const file = thread
          ? target.searchParams.get('id') === '0' ? index['/lectio/123/beskeder2.aspx?demo=traad'] : undefined
          : index[key] || Object.entries(index).find(([name]) => name.split('?')[0] === key.split('?')[0])?.[1];
        if (!file || !/^[a-f0-9]{16}\.html$/.test(file)) {
          res.statusCode = 404;
          return res.end('No synthetic fixture for that page.');
        }
        res.setHeader('content-type', 'text/html; charset=utf-8');
        res.setHeader('x-lectio-url', target.href);
        res.setHeader('cache-control', 'no-store');
        return res.end(readFileSync(resolve(dir, file)));
      });
    },
  };
}

export default defineConfig({
  root: resolve(root, 'src/entrypoints/app'),
  publicDir: resolve(root, 'public'),
  resolve: { alias: { '@': resolve(root, 'src') } },
  plugins: [react(), tailwindcss(), fixtures()],
  server: { port: 5199, strictPort: true, host: '127.0.0.1', cors: false, fs: previewFs },
});
