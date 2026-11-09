import { handle, type Env } from '../index';

const ORIGIN = 'https://ledger.example.workers.dev';
const env: Env = { GOOGLE_CLIENT_ID: 'client-id', GOOGLE_CLIENT_SECRET: 'client-secret' };

function post(path: string, body: unknown, origin: string | null = ORIGIN): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (origin) headers.Origin = origin;
  return new Request(ORIGIN + path, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
}

/** A fake Google that records what it was sent. */
function fakeGoogle(status = 200, reply: unknown = { access_token: 'a', expires_in: 3599 }) {
  const calls: { url: string; form: URLSearchParams }[] = [];
  const fetchImpl = async (url: string, init: RequestInit) => {
    calls.push({ url, form: new URLSearchParams(String(init.body)) });
    return new Response(JSON.stringify(reply), { status });
  };
  return { calls, fetchImpl };
}

describe('Google sign-in worker', () => {
  it('exchanges a code with the secret and this site as the redirect address', async () => {
    const g = fakeGoogle(200, { access_token: 'a', refresh_token: 'r', expires_in: 3599 });
    const res = await handle(post('/api/google/token', { code: 'c0de', codeVerifier: 'v3rifier' }), env, g.fetchImpl);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ access_token: 'a', refresh_token: 'r', expires_in: 3599 });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0].url).toBe('https://oauth2.googleapis.com/token');
    expect(Object.fromEntries(g.calls[0].form)).toEqual({
      client_id: 'client-id',
      client_secret: 'client-secret',
      code: 'c0de',
      code_verifier: 'v3rifier',
      grant_type: 'authorization_code',
      redirect_uri: `${ORIGIN}/settings/storage`,
    });
  });

  it('refreshes and revokes tokens', async () => {
    const g = fakeGoogle();
    expect((await handle(post('/api/google/refresh', { refreshToken: 'r' }), env, g.fetchImpl)).status).toBe(200);
    expect(Object.fromEntries(g.calls[0].form)).toEqual({ client_id: 'client-id', client_secret: 'client-secret', refresh_token: 'r', grant_type: 'refresh_token' });
    expect((await handle(post('/api/google/revoke', { token: 'r' }), env, g.fetchImpl)).status).toBe(200);
    expect(g.calls[1].url).toBe('https://oauth2.googleapis.com/revoke');
    expect(Object.fromEntries(g.calls[1].form)).toEqual({ token: 'r' });
  });

  it("passes Google's errors through (e.g. a revoked refresh token)", async () => {
    const g = fakeGoogle(400, { error: 'invalid_grant' });
    const res = await handle(post('/api/google/refresh', { refreshToken: 'old' }), env, g.fetchImpl);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_grant' });
  });

  it('refuses other sites, other methods, bad bodies and unknown paths without calling Google', async () => {
    const g = fakeGoogle();
    expect((await handle(post('/api/google/token', { code: 'c', codeVerifier: 'v' }, 'https://evil.example'), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(post('/api/google/token', { code: 'c', codeVerifier: 'v' }, null), env, g.fetchImpl)).status).toBe(403);
    expect((await handle(new Request(`${ORIGIN}/api/google/token`), env, g.fetchImpl)).status).toBe(405);
    expect((await handle(post('/api/google/token', 'not json'), env, g.fetchImpl)).status).toBe(400);
    expect((await handle(post('/api/google/token', { code: 'c' }), env, g.fetchImpl)).status).toBe(400);
    expect((await handle(post('/api/google/token', { code: 'x'.repeat(5000), codeVerifier: 'v' }), env, g.fetchImpl)).status).toBe(400);
    expect((await handle(post('/api/google/nope', {}), env, g.fetchImpl)).status).toBe(404);
    expect(g.calls).toHaveLength(0);
  });

  it('says when the secret has not been set', async () => {
    const g = fakeGoogle();
    const res = await handle(post('/api/google/token', { code: 'c', codeVerifier: 'v' }), { GOOGLE_CLIENT_ID: 'client-id' }, g.fetchImpl);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: 'not_configured' });
    expect(g.calls).toHaveLength(0);
  });

  it('reports an unreachable Google as 502', async () => {
    const res = await handle(post('/api/google/refresh', { refreshToken: 'r' }), env, async () => {
      throw new TypeError('network down');
    });
    expect(res.status).toBe(502);
  });

  it('hands every other path to the static files', async () => {
    const assets = { fetch: async (r: Request) => new Response(`asset ${new URL(r.url).pathname}`) };
    const res = await handle(new Request(`${ORIGIN}/accounts`), { ...env, ASSETS: assets });
    expect(await res.text()).toBe('asset /accounts');
  });
});
