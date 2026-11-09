// Cloudflare Worker in front of the web app's static files (wrangler.jsonc). Only /api/* reaches it; everything else
// is served straight from the assets. It does one job: finish Google sign-in for the web app. Google only hands out
// refresh tokens to a web client together with its client secret, and a secret can't be kept in a web page, so the
// page sends the one-time code (or its refresh token) here and the Worker adds the secret. Nothing is stored here,
// and the books never pass through it: the app talks to Google Drive directly.
//
// Setup: GOOGLE_CLIENT_ID is in wrangler.jsonc (public); the secret is set once with
//   npx wrangler secret put GOOGLE_CLIENT_SECRET

import { REDIRECT_PATH } from '../domain/googleOAuth';

export interface Env {
  ASSETS?: { fetch(request: Request): Promise<Response> };
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const MAX_FIELD = 4096;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

/** POST a form to Google and pass its answer back as is (tokens or an OAuth error). */
async function forward(fetchImpl: Fetch, url: string, form: Record<string, string>): Promise<Response> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(form).toString(),
    });
  } catch {
    return json(502, { error: 'google_unreachable' });
  }
  const text = await res.text();
  return new Response(text || '{}', { status: res.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

export async function handle(request: Request, env: Env, fetchImpl: Fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/')) {
    return env.ASSETS ? env.ASSETS.fetch(request) : json(404, { error: 'not_found' });
  }
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  // Only Ledger's own pages may use this (browsers always send Origin with a POST).
  if (request.headers.get('Origin') !== url.origin) return json(403, { error: 'forbidden' });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json(400, { error: 'invalid_request' });
  }
  const field = (k: string): string | null => {
    const v = body?.[k];
    return typeof v === 'string' && v.length > 0 && v.length <= MAX_FIELD ? v : null;
  };

  const id = env.GOOGLE_CLIENT_ID;
  const secret = env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) return json(503, { error: 'not_configured' });

  switch (url.pathname) {
    case '/api/google/token': {
      const code = field('code');
      const verifier = field('codeVerifier');
      if (!code || !verifier) return json(400, { error: 'invalid_request' });
      return forward(fetchImpl, TOKEN_URL, {
        client_id: id,
        client_secret: secret,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        // Always this site's own page: a code can't be redeemed for another address.
        redirect_uri: url.origin + REDIRECT_PATH,
      });
    }
    case '/api/google/refresh': {
      const refreshToken = field('refreshToken');
      if (!refreshToken) return json(400, { error: 'invalid_request' });
      return forward(fetchImpl, TOKEN_URL, { client_id: id, client_secret: secret, refresh_token: refreshToken, grant_type: 'refresh_token' });
    }
    case '/api/google/revoke': {
      const token = field('token');
      if (!token) return json(400, { error: 'invalid_request' });
      return forward(fetchImpl, REVOKE_URL, { token });
    }
    default:
      return json(404, { error: 'not_found' });
  }
}

export default {
  fetch: (request: Request, env: Env): Promise<Response> => handle(request, env),
};
