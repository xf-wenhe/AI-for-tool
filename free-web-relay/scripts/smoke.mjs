import assert from 'node:assert/strict';
import https from 'node:https';

const origin = 'https://127.0.0.1:8787';
let passed = 0;
function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(origin + path, { ...options, rejectUnauthorized: false, timeout: 30000 }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString() }));
    });
    req.on('timeout', () => req.destroy(new Error('Local relay request timed out')));
    req.on('error', reject);
    req.end(options.body);
  });
}
function check(label, condition) { assert.ok(condition, label); passed++; console.log('PASS ' + label); }
const login = (body = '{}', headers = {}) => request('/api/login', { method: 'POST', headers: { origin, 'content-type': 'application/json', ...headers }, body });
const target = '/proxy?u=' + encodeURIComponent('https://example.com');
check('homepage served', (await request('/')).status === 200);
const statusResponse = await request('/api/status');
check('Worker API routed correctly', statusResponse.status === 200 && /application\/json/.test(statusResponse.headers['content-type'] || ''));
const initialStatus = JSON.parse(statusResponse.text);
check('local proxy transport status available', initialStatus.transport?.mode === 'auto-proxy');
check('unauthenticated proxy denied', (await request(target)).status === 401);
check('foreign login origin denied', (await login('{}', { origin: 'https://example.net' })).status === 403);
check('local login rejects a nonempty payload', (await login('{"accessKey":"ignored"}')).status === 400);
check('local login rejects an alternate host', (await request('/api/login', { method: 'POST', headers: { origin: 'https://example.net', 'content-type': 'application/json' }, body: '{}' })).status === 403);
check('null login rejected', (await login('null')).status === 400);
check('malformed JSON rejected', (await login('{')).status === 400);
check('oversized login rejected', (await login('x'.repeat(3000))).status === 413);
const authenticated = await login();
check('passwordless local session accepted', authenticated.status === 200);
const cookie = authenticated.headers['set-cookie']?.[0].split(';')[0];
check('secure HttpOnly session issued', Boolean(cookie) && /HttpOnly/.test(authenticated.headers['set-cookie'][0]) && /Secure/.test(authenticated.headers['set-cookie'][0]));
const headers = { cookie };
check('session survives next request', JSON.parse((await request('/api/status', { headers })).text).authenticated);
const preSelection = JSON.parse((await request('/api/status', { headers })).text).transport;
const selectedId = preSelection.exits?.[0]?.id || 'auto';
const controlHeaders = { ...headers, origin, 'content-type': 'application/json' };
const deniedSelection = await request('/api/select-proxy', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ id: selectedId }) });
check('proxy selection requires an authenticated session', deniedSelection.status === 401);
const appliedSelection = await request('/api/select-proxy', { method: 'POST', headers: controlHeaders, body: JSON.stringify({ id: selectedId }) });
check('local proxy selection applies through its service binding', appliedSelection.status === 200 && JSON.parse(appliedSelection.text).transport.selection === selectedId);
const refresh = await request('/api/refresh-proxies', { method: 'POST', headers: controlHeaders, body: '{}' });
check('manual public proxy discovery starts', refresh.status === 202);
if (preSelection.selection !== selectedId) {
  const restoredSelection = await request('/api/select-proxy', { method: 'POST', headers: controlHeaders, body: JSON.stringify({ id: preSelection.selection || 'auto' }) });
  check('proxy selection restores previous setting', restoredSelection.status === 200 && JSON.parse(restoredSelection.text).transport.selection === (preSelection.selection || 'auto'));
}
for (const value of ['http://127.0.0.1', 'http://localhost', 'https://192.168.1.1', 'file:///etc/passwd', 'https://example.com:8080']) {
  check('blocked target ' + value, (await request('/proxy?u=' + encodeURIComponent(value), { headers })).status === 400);
}
check('local mode blocks plaintext HTTP', (await request('/proxy?u=' + encodeURIComponent('http://example.com'), { headers })).status === 400);
let transport;
for (let attempt = 0; attempt < 60; attempt += 1) {
  transport = JSON.parse((await request('/api/status', { headers })).text).transport;
  if (transport?.checking !== true) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
check('proxy scan completed', transport?.checking !== true);
if (transport.state === 'ready') {
  const started = Date.now();
  const page = await request(target, { headers });
  check('real external page fetched', page.status === 200 && page.text.includes('Example Domain'));
  const resources = [...page.text.matchAll(/(?:href|src)="(https?:[^"]+)"/gi)].map((match) => match[1]);
  check('external resource URLs rewritten', resources.length > 0 && resources.every((href) => href.startsWith(origin + '/proxy?u=')));
  check('opaque-origin sandbox enforced', page.headers['content-security-policy'] === 'sandbox allow-scripts allow-forms allow-downloads');
  console.log('External fetch took ' + (Date.now() - started) + ' ms in this local environment.');
  const head = await request(target, { method: 'HEAD', headers });
  check('HEAD has no body', head.status === 200 && head.text === '');
} else {
  check('no verified proxy is reported unavailable', transport.state === 'unavailable');
  const page = await request(target, { headers });
  check('missing proxy blocks forwarding', page.status === 502 && page.text.includes('暂无通过检测的代理'));
  console.log('NOT RUN: external page fetch; no verified proxy exit is available.');
}
check('logout clears browser session', /Max-Age=0/.test((await request('/api/logout', { method: 'POST', headers })).headers['set-cookie']?.[0] || ''));
console.log(passed + ' live smoke checks passed.');

