interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  BACKEND_URL?: string;
}

const RETRY_STATUSES = new Set([502, 503, 504]);
// How long to wait between retries when Render is cold-starting (ms).
const RETRY_DELAYS = [2000, 4000, 6000];

function backendUrl(env: Env): string {
  return (env.BACKEND_URL || 'https://sarvamhackathon2026.onrender.com').replace(/\/+$/, '');
}

async function proxyToBackend(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const backend = backendUrl(env);
  const target = new URL(url.pathname + url.search, backend);

  const headers = new Headers(request.headers);
  headers.set('X-Forwarded-Host', url.host);
  headers.set('X-Forwarded-Proto', url.protocol.replace(':', ''));

  // Read body once so we can replay it on retries.
  const bodyBytes =
    request.method === 'GET' || request.method === 'HEAD'
      ? null
      : await request.arrayBuffer();

  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    const req = new Request(target.toString(), {
      method: request.method,
      headers,
      body: bodyBytes,
      redirect: 'manual',
    });

    let response: Response;
    try {
      response = await fetch(req);
    } catch {
      // Network-level failure — wait and retry if we have attempts left.
      if (attempt < RETRY_DELAYS.length) {
        await sleep(RETRY_DELAYS[attempt]);
        continue;
      }
      return new Response(JSON.stringify({ error: 'backend_unreachable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // On 502/503/504 (Render cold start or deploy), retry after a short wait.
    if (RETRY_STATUSES.has(response.status) && attempt < RETRY_DELAYS.length) {
      await sleep(RETRY_DELAYS[attempt]);
      continue;
    }

    return response;
  }

  // Should never reach here but TypeScript requires a return.
  return new Response(JSON.stringify({ error: 'backend_unreachable' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/v1/')) {
      return proxyToBackend(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
