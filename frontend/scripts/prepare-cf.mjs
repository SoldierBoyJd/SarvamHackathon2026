import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const outV1 = resolve(root, '.cloudflare/output/v1');
const workerDir = resolve(outV1, 'workers/default');
const bundleDir = resolve(workerDir, 'bundle');
const assetsDir = resolve(workerDir, 'assets');

rmSync(outV1, { recursive: true, force: true });
mkdirSync(bundleDir, { recursive: true });
mkdirSync(assetsDir, { recursive: true });
cpSync(resolve(root, 'dist'), assetsDir, { recursive: true });

writeFileSync(
  resolve(bundleDir, 'worker.mjs'),
  `export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1/')) {
      const backend = (env.BACKEND_URL || 'https://sarvamhackathon2026.onrender.com').replace(/\\/+$/, '');
      const target = new URL(url.pathname + url.search, backend);
      const headers = new Headers(request.headers);
      headers.set('X-Forwarded-Host', url.host);
      headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));
      const proxied = new Request(target.toString(), {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
        redirect: 'manual',
      });
      return fetch(proxied);
    }
    return env.ASSETS.fetch(request);
  },
};
`,
);

writeFileSync(
  resolve(outV1, 'config.json'),
  JSON.stringify({ producer: { name: 'cf', version: '1.4.0' }, buildContext: { isPreview: false } }),
);

writeFileSync(
  resolve(workerDir, 'worker.config.json'),
  JSON.stringify({
    name: 'apnaa',
    compatibilityDate: '2026-12-27',
    manifest: {
      type: 'complete',
      mainModule: 'worker.mjs',
      modules: {
        'worker.mjs': { type: 'esm' },
      },
    },
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/v1/*'],
    },
    env: {
      ASSETS: { type: 'assets' },
      BACKEND_URL: { type: 'text', value: 'https://sarvamhackathon2026.onrender.com' },
    },
    observability: { enabled: true, traces: { enabled: true } },
  }),
);
