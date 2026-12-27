import { bindings, defineConfig } from 'cf/config';
import * as entrypoint from './worker.ts' with { type: 'cf-worker' };

export default defineConfig({
  worker: {
    name: 'apnaa',
    compatibilityDate: '2026-12-27',
    entrypoint,
    assets: {
      directory: './dist',
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/v1/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      BACKEND_URL: bindings.text('https://sarvamhackathon2026.onrender.com'),
    },
  },
});
