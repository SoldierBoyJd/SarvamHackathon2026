export default {
  workers: {
    default: {
      name: 'apnaa',
      compatibilityDate: '2026-12-27',
      entrypoint: './worker.ts',
      assets: {
        directory: './dist',
        notFoundHandling: 'single-page-application',
        runWorkerFirst: ['/api/v1/*'],
      },
      vars: {
        BACKEND_URL: 'https://sarvamhackathon2026.onrender.com',
      },
    },
  },
};
