import assert from 'node:assert/strict';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
const seen = [];
const fixture = '<!doctype html><base href="https://origin.example/assets/"><a href="next.html">Next</a><form action="search?old=1"><input name="u" value="field"></form><form method="post" action="post?old=1"></form><img srcset="small.png 1x, large.png 2x"><style>.a{background:url(bg.png)}</style><iframe src="http://127.0.0.1"></iframe>';
const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, scriptPath: 'src/worker.js', compatibilityDate: '2026-12-15', bindings: { PROXY_ACCESS_KEY: 'test-only-long-secret' }, outboundService: async (request) => {
  seen.push({ url: request.url, method: request.method, cookie: request.headers.get('cookie'), body: request.method === 'POST' ? await request.text() : '' });
  return new Response(fixture, { headers: { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'site=abc; Domain=origin.example; Path=/assets/; HttpOnly', 'access-control-allow-origin': '*' } });
} }));
let passed = 0;
const check = (label, condition) => { assert.ok(condition, label); passed++; console.log('PASS ' + label); };
try {
  const blankCloudLogin = await mf.dispatchFetch('https://relay.example/api/login', { method: 'POST', headers: { origin: 'https://relay.example', 'content-type': 'application/json' }, body: '{}' });
  check('deployed mode still rejects passwordless login', blankCloudLogin.status === 401);
  const login = await mf.dispatchFetch('https://relay.example/api/login', { method: 'POST', headers: { origin: 'https://relay.example', 'content-type': 'application/json' }, body: JSON.stringify({ accessKey: 'test-only-long-secret' }) });
  check('mock runtime authentication', login.status === 200);
  const session = login.headers.get('set-cookie').split(';')[0];
  const headers = { cookie: session };
  const response = await mf.dispatchFetch('https://relay.example/proxy?u=' + encodeURIComponent('https://origin.example/page'), { headers });
  const html = await response.text();
  check('base URL used and removed', !html.includes('<base') && html.includes(encodeURIComponent('https://origin.example/assets/next.html')));
  check('srcset rewritten', html.includes(encodeURIComponent('https://origin.example/assets/small.png')) && html.includes(encodeURIComponent('https://origin.example/assets/large.png')));
  check('inline style rewritten', html.includes(encodeURIComponent('https://origin.example/assets/bg.png')));
  check('private resource replaced', html.includes('src="about:blank"'));
  check('CORS access removed', !response.headers.has('access-control-allow-origin'));
  check('sandbox omits same-origin permission', response.headers.get('content-security-policy') === 'sandbox allow-scripts allow-forms allow-downloads');
  const siteCookie = response.headers.getSetCookie().find((value) => value.startsWith('__relay_'));
  check('upstream cookie namespaced', Boolean(siteCookie) && !/Domain=/i.test(siteCookie) && siteCookie.includes('Path=/'));
  const forms = [...html.matchAll(/<form[^>]*action="([^"]+)"/g)].map((match) => match[1]);
  check('forms encode target in path', forms.length === 2 && forms.every((value) => value.startsWith('https://relay.example/proxy/')));
  await mf.dispatchFetch(forms[0] + '?u=field&q=hello', { headers: { cookie: session + '; ' + siteCookie.split(';')[0] } });
  check('GET form preserves target and field named u', seen.at(-1).url === 'https://origin.example/assets/search?u=field&q=hello');
  check('relay session never forwarded upstream', seen.at(-1).cookie === 'site=abc');
  await mf.dispatchFetch(forms[1], { method: 'POST', headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded' }, body: 'q=hello' });
  check('POST preserves action query and body', seen.at(-1).url === 'https://origin.example/assets/post?old=1' && seen.at(-1).body === 'q=hello');
  console.log(passed + ' runtime regression checks passed.');
} finally { await mf.dispose(); }

const controlCalls = [];
const controlMf = new Miniflare(convertV4MiniflareOptions({
  modules: true,
  scriptPath: 'src/worker.js',
  compatibilityDate: '2026-12-15',
  bindings: { PROXY_ACCESS_KEY: 'test-only-long-secret', LOCAL_PROXY_ONLY: true },
  serviceBindings: { LOCAL_PROXY_STATUS: async (request) => {
    const path = new URL(request.url).pathname;
    let payload = {};
    if (request.method === 'POST') payload = await request.json();
    controlCalls.push({ path, method: request.method, payload });
    if (path === '/select' && payload.id === 'f'.repeat(24)) {
      return Response.json({ error: '该线路已失效，请重新选择。' }, { status: 409 });
    }
    if (path === '/select') return Response.json({ ok: true, transport: { selection: payload.id } });
    if (path === '/refresh') return Response.json({ ok: true, transport: { checking: true } }, { status: 202 });
    return Response.json({ error: 'Not found' }, { status: 404 });
  } },
}));
try {
  const origin = 'https://127.0.0.1';
  const login = await controlMf.dispatchFetch(origin + '/api/login', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(login.status, 200);
  const wrongHostLogin = await controlMf.dispatchFetch('https://attacker.example/api/login', {
    method: 'POST',
    headers: { origin: 'https://attacker.example', 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(wrongHostLogin.status, 403);
  check('passwordless local login only accepts localhost hostnames', wrongHostLogin.status === 403);
  const session = login.headers.get('set-cookie').split(';')[0];
  const controlHeaders = { origin, cookie: session, 'content-type': 'application/json' };
  const selectRequest = (path, payload, headers = controlHeaders) => controlMf.dispatchFetch(origin + path, {
    method: 'POST', headers, body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

  const unauthorized = await selectRequest('/api/select-proxy', { id: 'a'.repeat(24) }, { origin, 'content-type': 'application/json' });
  assert.equal(unauthorized.status, 401);
  assert.equal(controlCalls.length, 0);
  check('proxy selection requires an authenticated session', unauthorized.status === 401 && controlCalls.length === 0);

  const foreignOrigin = await selectRequest('/api/select-proxy', { id: 'a'.repeat(24) }, { ...controlHeaders, origin: 'https://attacker.example' });
  assert.equal(foreignOrigin.status, 403);
  assert.equal(controlCalls.length, 0);
  check('proxy selection enforces same-origin requests', foreignOrigin.status === 403 && controlCalls.length === 0);

  const oversized = await selectRequest('/api/select-proxy', { id: 'a'.repeat(600) });
  assert.equal(oversized.status, 413);
  assert.equal(controlCalls.length, 0);
  check('proxy control body is size limited', oversized.status === 413 && controlCalls.length === 0);

  for (const id of ['a'.repeat(23), 'A'.repeat(24), 'http://1.2.3.4:8080']) {
    const invalid = await selectRequest('/api/select-proxy', { id });
    assert.equal(invalid.status, 400);
  }
  assert.equal(controlCalls.length, 0);
  check('proxy selection rejects malformed and raw URL identifiers', controlCalls.length === 0);

  const validId = '0123456789abcdef01234567';
  const selected = await selectRequest('/api/select-proxy', { id: validId, url: 'http://1.2.3.4:8080', ignored: 'extra' });
  assert.equal(selected.status, 200);
  assert.deepEqual(controlCalls.at(-1), { path: '/select', method: 'POST', payload: { id: validId } });
  check('worker forwards only a validated selection ID', selected.status === 200 && JSON.stringify(controlCalls.at(-1).payload) === JSON.stringify({ id: validId }));

  const stale = await selectRequest('/api/select-proxy', { id: 'f'.repeat(24) });
  assert.equal(stale.status, 409);
  check('stale local selection conflict reaches the client', stale.status === 409);

  const refreshed = await selectRequest('/api/refresh-proxies', {});
  assert.equal(refreshed.status, 202);
  assert.deepEqual(controlCalls.at(-1), { path: '/refresh', method: 'POST', payload: {} });
  check('manual refresh is authenticated and forwarded without client data', refreshed.status === 202 && controlCalls.at(-1).path === '/refresh' && Object.keys(controlCalls.at(-1).payload).length === 0);

  const wrongContentType = await selectRequest('/api/select-proxy', { id: validId }, { ...controlHeaders, 'content-type': 'text/plain' });
  assert.equal(wrongContentType.status, 415);
  check('proxy control requires JSON content type', wrongContentType.status === 415);
  console.log('Proxy control regression checks passed.');
} finally { await controlMf.dispose(); }

