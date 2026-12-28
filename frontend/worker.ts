interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  BACKEND_URL?: string;
  REMINDER_SECRET?: string;
  REMINDER_ORIGIN?: string;
}

const backendUrl = (env: Env) =>
  (env.BACKEND_URL || 'https://sarvamhackathon2026.onrender.com').replace(/\/+$/, '');

export default {
  async scheduled(_controller: unknown, env: Env) {
    if (!env.REMINDER_SECRET) return;
    const response = await fetch(backendUrl(env) + '/api/v1/push/reminders/dispatch', {
      method: 'POST', redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + env.REMINDER_SECRET,
        Origin: env.REMINDER_ORIGIN || 'https://apnaa.doshic21.workers.dev',
        'X-Apnaa': '1', 'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (!response.ok) throw new Error('Reminder dispatch failed (' + response.status + ')');
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1/')) {
      const backend = backendUrl(env);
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
