import ts from 'typescript';
import { readFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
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
  ts.transpileModule(readFileSync(resolve(root, 'worker.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText,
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
