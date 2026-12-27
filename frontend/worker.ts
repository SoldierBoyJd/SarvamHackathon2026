interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  BACKEND_URL?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/v1/')) {
      const backend = (env.BACKEND_URL || 'https://sarvamhackathon2026.onrender.com').replace(/\/+$/, '');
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
