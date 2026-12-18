const SESSION_COOKIE = '__Host-relay';
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_FORM_BODY = 2 * 1024 * 1024;
const MAX_HTML_BODY = 4 * 1024 * 1024;
const MAX_CSS_BODY = 2 * 1024 * 1024;
const HOP_HEADERS = ['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer', 'transfer-encoding', 'upgrade'];
const FORWARD_HEADERS = ['accept', 'accept-language', 'content-type', 'if-modified-since', 'if-none-match', 'range', 'user-agent'];
const URL_ATTRIBUTES = [
  'a[href]', 'area[href]', 'link[href]', 'script[src]', 'img[src]', 'iframe[src]', 'frame[src]',
  'source[src]', 'video[src]', 'video[poster]', 'audio[src]', 'track[src]', 'input[src]',
  'object[data]', 'embed[src]',
];

async function readBounded(request, limit) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('BODY_TOO_LARGE');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.byteLength; }
  return data;
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

function cookieValue(request, name) {
  const cookie = request.headers.get('Cookie') || '';
  for (const part of cookie.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function safeEqual(left, right) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) difference |= (a[i] || 0) ^ (b[i] || 0);
  return difference === 0;
}

function toBase64Url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function signSession(secret, expiry) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('relay-session:' + expiry));
  return expiry + '.' + toBase64Url(new Uint8Array(signature));
}

async function hasValidSession(request, secret) {
  if (!secret) return false;
  const token = cookieValue(request, SESSION_COOKIE);
  const dot = token.indexOf('.');
  if (dot < 1) return false;
  const expiry = Number(token.slice(0, dot));
  if (!Number.isSafeInteger(expiry) || expiry <= Math.floor(Date.now() / 1000)) return false;
  return safeEqual(token, await signSession(secret, expiry));
}

function blockedHostname(hostname) {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host.startsWith('[') || /^[0-9.]+$/.test(host) || !host.includes('.')) return true;
  return /(?:^|\.)(?:localhost|local|internal|lan|home|home\.arpa|test|invalid|onion)$/.test(host);
}

function validateTarget(value) {
  let target;
  try { target = new URL(value); } catch { throw new Error('目标网址无效。'); }
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('只允许 HTTP 或 HTTPS 网址。');
  if (target.username || target.password) throw new Error('网址不能包含用户名或密码。');
  if (target.port && !((target.protocol === 'http:' && target.port === '80') || (target.protocol === 'https:' && target.port === '443'))) {
    throw new Error('只允许标准网页端口 80 和 443。');
  }
  if (blockedHostname(target.hostname)) throw new Error('目标地址属于本机、内网或保留域名，已拒绝访问。');
  return target;
}

function htmlError(message, status = 400) {
  const escaped = message.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  return new Response('<!doctype html><meta charset="utf-8"><title>远线中继</title><style>body{margin:0;padding:8vh 8vw;background:#f2f0e8;color:#20251f;font:16px system-ui}a{color:#9a432a}</style><p>FIELD RELAY / 请求未完成</p><h1>' + escaped + '</h1><a href="/">返回中继首页</a>', {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
}

function shouldKeepRaw(value) {
  const trimmed = value.trim();
  return !trimmed || trimmed.startsWith('#') || /^(?:data:|blob:|javascript:|mailto:|tel:|sms:|about:)/i.test(trimmed);
}

function proxyUrl(raw, base, relayOrigin) {
  if (shouldKeepRaw(raw)) return raw;
  try { return relayOrigin + '/proxy?u=' + encodeURIComponent(validateTarget(new URL(raw, base).href).href); }
  catch { return 'about:blank'; }
}

function rewriteCss(css, base, relayOrigin) {
  const withUrls = css.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (whole, quote, value) => 'url(' + quote + proxyUrl(value, base, relayOrigin) + quote + ')');
  return withUrls.replace(/(@import\s+)(['"])([^'"]+)\2/gi, (whole, prefix, quote, value) => prefix + quote + proxyUrl(value, base, relayOrigin) + quote);
}

function rewriteSrcset(value, base, relayOrigin) {
  if (/\bdata:/i.test(value)) return value;
  return value.split(',').map((candidate) => {
    const match = candidate.match(/^(\s*)(\S+)([\s\S]*)$/);
    return match ? match[1] + proxyUrl(match[2], base, relayOrigin) + match[3] : candidate;
  }).join(',');
}

function proxyFormUrl(raw, base, relayOrigin) {
  try {
    const target = validateTarget(new URL(raw || base, base).href);
    return relayOrigin + '/proxy/' + toBase64Url(new TextEncoder().encode(target.href));
  } catch { return 'about:blank'; }
}

function proxyQueryTarget(requestUrl, method) {
  if (requestUrl.pathname.startsWith('/proxy/')) {
    let decoded;
    try {
      const value = requestUrl.pathname.slice('/proxy/'.length).replace(/-/g, '+').replace(/_/g, '/');
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(value), (character) => character.charCodeAt(0)));
    } catch { throw new Error('目标网址编码无效。'); }
    const target = validateTarget(decoded);
    if (method === 'GET' || method === 'HEAD') target.search = requestUrl.search;
    return target;
  }
  const encoded = requestUrl.searchParams.get('u');
  if (!encoded) throw new Error('缺少目标网址。');
  const target = validateTarget(encoded);
  for (const [key, value] of requestUrl.searchParams) if (key !== 'u') target.searchParams.append(key, value);
  return target;
}

async function cookiePrefix(hostname) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(hostname));
  return '__relay_' + Array.from(new Uint8Array(digest).slice(0, 9), (value) => value.toString(16).padStart(2, '0')).join('') + '_';
}

async function upstreamCookies(request, prefix) {
  const result = [];
  for (const pair of (request.headers.get('Cookie') || '').split(';')) {
    const index = pair.indexOf('=');
    if (index < 1) continue;
    const name = pair.slice(0, index).trim();
    if (name.startsWith(prefix)) result.push(name.slice(prefix.length) + '=' + pair.slice(index + 1).trim());
  }
  return result.join('; ');
}

function getSetCookies(headers) {
  if (typeof headers.getSetCookie === 'function') return headers.getSetCookie();
  if (typeof headers.getAll === 'function') {
    try { return headers.getAll('Set-Cookie'); } catch { /* use single-header fallback */ }
  }
  const single = headers.get('Set-Cookie');
  return single ? [single] : [];
}

function namespacedCookie(setCookie, prefix) {
  const segments = setCookie.split(';');
  const separator = segments[0].indexOf('=');
  if (separator < 1) return '';
  const name = segments[0].slice(0, separator).trim();
  const value = segments[0].slice(separator + 1).trim();
  if (!/^[!#$%&'*+.^_|~0-9A-Za-z-]+$/.test(name)) return '';
  const attributes = segments.slice(1).map((part) => part.trim()).filter((part) => {
    const attribute = part.split('=', 1)[0].toLowerCase();
    return attribute && attribute !== 'domain' && attribute !== 'path' && attribute !== 'samesite';
  });
  attributes.push('Path=/', 'SameSite=None', 'Secure');
  return prefix + name + '=' + value + '; ' + attributes.join('; ');
}

async function makeUpstreamHeaders(request, prefix) {
  const headers = new Headers();
  for (const name of FORWARD_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const cookie = await upstreamCookies(request, prefix);
  if (cookie) headers.set('cookie', cookie);
  return headers;
}

function copyResponseHeaders(upstream, prefix, targetUrl, relayOrigin) {
  const headers = new Headers(upstream.headers);
  for (const name of HOP_HEADERS) headers.delete(name);
  for (const name of ['content-encoding', 'content-length', 'content-security-policy', 'content-security-policy-report-only', 'x-frame-options', 'cross-origin-resource-policy']) headers.delete(name);
  headers.delete('set-cookie');
  headers.delete('set-cookie2');
  for (const name of [...headers.keys()]) {
    if (name.startsWith('access-control-')) headers.delete(name);
  }
  for (const name of ['refresh', 'link', 'content-location', 'service-worker-allowed']) headers.delete(name);
  headers.set('cache-control', 'no-store');
  headers.set('x-content-type-options', 'nosniff');
  headers.set('referrer-policy', 'no-referrer');
  headers.set('content-security-policy', 'sandbox allow-scripts allow-forms allow-downloads');
  for (const cookie of getSetCookies(upstream.headers)) {
    const rewritten = namespacedCookie(cookie, prefix);
    if (rewritten) headers.append('set-cookie', rewritten);
  }
  const location = upstream.headers.get('location');
  if (location) {
    try { headers.set('location', relayOrigin + '/proxy?u=' + encodeURIComponent(validateTarget(new URL(location, targetUrl).href).href)); }
    catch { headers.delete('location'); }
  }
  return headers;
}

async function rewriteHtml(response, targetUrl, relayOrigin) {
  let bytes;
  try { bytes = await readBounded(response, MAX_HTML_BODY); }
  catch { return htmlError('网页超过 4 MB 重写限制。', 413); }
  let baseUrl = targetUrl;
  let foundBase = false;
  await new HTMLRewriter().on('base[href]', {
    element(element) {
      if (foundBase) return;
      try {
        baseUrl = validateTarget(new URL(element.getAttribute('href'), targetUrl).href).href;
        foundBase = true;
      } catch { /* Ignore unusable base URLs. */ }
    },
  }).transform(new Response(bytes, response)).arrayBuffer();
  const rewriter = new HTMLRewriter();
  rewriter.on('base', { element(element) { element.remove(); } });
  for (const selector of URL_ATTRIBUTES) {
    rewriter.on(selector, {
      element(element) {
        const attribute = selector.slice(selector.indexOf('[') + 1, -1);
        const value = element.getAttribute(attribute);
        if (value) element.setAttribute(attribute, proxyUrl(value, baseUrl, relayOrigin));
      },
    });
  }
  rewriter.on('form', {
    element(element) {
      const action = element.getAttribute('action');
      element.setAttribute('action', proxyFormUrl(action, action ? baseUrl : targetUrl, relayOrigin));
    },
  });
  for (const selector of ['button[formaction]', 'input[formaction]']) {
    rewriter.on(selector, {
      element(element) { element.setAttribute('formaction', proxyFormUrl(element.getAttribute('formaction'), baseUrl, relayOrigin)); },
    });
  }
  rewriter.on('[target]', {
    element(element) { element.setAttribute('target', '_self'); },
  });
  rewriter.on('[srcset]', {
    element(element) {
      const value = element.getAttribute('srcset');
      if (value) element.setAttribute('srcset', rewriteSrcset(value, baseUrl, relayOrigin));
    },
  });
  rewriter.on('[style]', {
    element(element) {
      const style = element.getAttribute('style');
      if (style) element.setAttribute('style', rewriteCss(style, baseUrl, relayOrigin));
    },
  });
  rewriter.on('meta[http-equiv]', {
    element(element) {
      if ((element.getAttribute('http-equiv') || '').toLowerCase() !== 'refresh') return;
      const content = element.getAttribute('content') || '';
      const match = content.match(/^(\s*\d+\s*;\s*url\s*=\s*)(.*)$/i);
      if (match) element.setAttribute('content', match[1] + proxyUrl(match[2].replace(/^['"]|['"]$/g, ''), baseUrl, relayOrigin));
    },
  });
  let styleText = '';
  rewriter.on('style', {
    element() { styleText = ''; },
    text(text) {
      styleText += text.text;
      if (text.lastInTextNode) {
        text.replace(rewriteCss(styleText, baseUrl, relayOrigin));
        styleText = '';
      } else text.remove();
    },
  });
  return rewriter.transform(new Response(bytes, response));
}

async function handleProxy(request, env) {
  if (!(await hasValidSession(request, env.PROXY_ACCESS_KEY || ''))) return htmlError('请返回中继首页建立会话后再访问。', 401);
  if (!['GET', 'HEAD', 'POST'].includes(request.method)) return htmlError('该网页使用了不支持的请求方式。', 405);
  let target;
  try { target = proxyQueryTarget(new URL(request.url), request.method); }
  catch (error) { return htmlError(error.message, 400); }
  if (env.LOCAL_PROXY_ONLY && target.protocol !== 'https:') return htmlError('本地公开代理线路只允许 HTTPS 网址。', 400);

  let body;
  if (request.method === 'POST') {
    const contentType = request.headers.get('content-type') || '';
    if (!/^(application\/x-www-form-urlencoded|multipart\/form-data|text\/plain|application\/json)(?:\s*;|$)/i.test(contentType)) return htmlError('该表单内容类型暂不支持。', 415);
    const declaredLength = Number(request.headers.get('content-length') || 0);
    if (declaredLength > MAX_FORM_BODY) return htmlError('表单内容超过 2 MB 限制。', 413);
    try { body = await readBounded(request, MAX_FORM_BODY); }
    catch { return htmlError('表单内容超过 2 MB 限制。', 413); }
  }

  const prefix = await cookiePrefix(target.hostname);
  const headers = await makeUpstreamHeaders(request, prefix);
  const init = { method: request.method, headers, redirect: 'manual' };
  if (body) init.body = body;
  let upstream;
  try { upstream = await fetch(target.href, init); }
  catch { return htmlError('中继无法连接目标网站。请检查网址、目标网站状态或出口线路。', 502); }

  const responseHeaders = copyResponseHeaders(upstream, prefix, target.href, new URL(request.url).origin);
  if (upstream.status >= 300 && upstream.status < 400 && upstream.headers.get('location')) return new Response(null, { status: upstream.status, headers: responseHeaders });

  const contentType = upstream.headers.get('content-type') || '';
  let response = new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
  if (/^(text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(contentType) && request.method !== 'HEAD') {
    response = await rewriteHtml(response, target.href, new URL(request.url).origin);
  } else if (/^text\/css(?:\s*;|$)/i.test(contentType) && request.method !== 'HEAD') {
    let css;
    try { css = new TextDecoder().decode(await readBounded(response, MAX_CSS_BODY)); }
    catch { return htmlError('样式表超过 2 MB 重写限制。', 413); }
    response = new Response(rewriteCss(css, target.href, new URL(request.url).origin), { status: response.status, statusText: response.statusText, headers: response.headers });
  }
  return response;
}

async function handleApi(request, env, path) {
  const configured = Boolean(env.PROXY_ACCESS_KEY);
  if (path === '/api/status' && request.method === 'GET') {
    let transport;
    if (env.LOCAL_PROXY_ONLY) {
      try {
        const response = await env.LOCAL_PROXY_STATUS.fetch('https://relay-status.local/status');
        if (response.ok) transport = await response.json();
      } catch { /* The local status binding is optional for Cloudflare deployments. */ }
    }
    return json({ configured, authenticated: configured && await hasValidSession(request, env.PROXY_ACCESS_KEY), ...(transport ? { transport } : {}) });
  }
  if (['/api/select-proxy', '/api/refresh-proxies'].includes(path) && request.method === 'POST') {
    if (request.headers.get('origin') !== new URL(request.url).origin) return json({ error: '线路操作必须来自中继首页。' }, 403);
    if (!configured || !(await hasValidSession(request, env.PROXY_ACCESS_KEY))) return json({ error: '请先打开中继首页建立会话。' }, 401);
    if (!env.LOCAL_PROXY_ONLY || !env.LOCAL_PROXY_STATUS) return json({ error: '当前部署不支持本地代理池。' }, 501);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json({ error: '请使用 JSON 请求。' }, 415);
    if (Number(request.headers.get('content-length') || 0) > 512) return json({ error: '请求过大。' }, 413);
    let payload;
    try { payload = JSON.parse(new TextDecoder().decode(await readBounded(request, 512))); }
    catch (error) { return json({ error: '请求格式无效。' }, error.message === 'BODY_TOO_LARGE' ? 413 : 400); }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return json({ error: '请求格式无效。' }, 400);
    const selecting = path === '/api/select-proxy';
    if (selecting && (typeof payload.id !== 'string' || !/^(?:auto|[a-f0-9]{24})$/.test(payload.id))) return json({ error: '线路 ID 无效，请从可用线路中选择。' }, 400);
    try {
      const response = await env.LOCAL_PROXY_STATUS.fetch('https://relay-status.local/' + (selecting ? 'select' : 'refresh'), {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(selecting ? { id: payload.id } : {}),
      });
      return json(await response.json(), response.status);
    } catch { return json({ error: '本地代理池暂时不可用，请稍后重试。' }, 503); }
  }
  if (path === '/api/login' && request.method === 'POST') {
    const requestUrl = new URL(request.url);
    if (request.headers.get('origin') !== requestUrl.origin) return json({ error: '认证请求必须来自中继首页。' }, 403);
    if (env.LOCAL_PROXY_ONLY && (!['localhost', '127.0.0.1'].includes(requestUrl.hostname) || requestUrl.protocol !== 'https:')) {
      return json({ error: '本地免口令会话只允许通过 HTTPS localhost 打开。' }, 403);
    }
    if (!configured) return json({ error: '中继尚未设置访问口令。请先部署 Worker secret。' }, 503);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return json({ error: '请使用 JSON 请求。' }, 415);
    if (Number(request.headers.get('content-length') || 0) > 2048) return json({ error: '请求无效。' }, 413);
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(await readBounded(request, 2048)));
    } catch (error) { return json({ error: '请求格式无效。' }, error.message === 'BODY_TOO_LARGE' ? 413 : 400); }
    if (env.LOCAL_PROXY_ONLY) {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload) || Object.keys(payload).length !== 0) return json({ error: '本地登录请求格式无效。' }, 400);
    } else if (!payload || typeof payload.accessKey !== 'string' || !safeEqual(payload.accessKey, env.PROXY_ACCESS_KEY)) {
      return json({ error: '口令不正确。' }, 401);
    }
    const expiry = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
    const token = await signSession(env.PROXY_ACCESS_KEY, expiry);
    return json({ ok: true }, 200, { 'set-cookie': SESSION_COOKIE + '=' + token + '; Path=/; Max-Age=' + SESSION_SECONDS + '; HttpOnly; Secure; SameSite=None' });
  }
  if (path === '/api/logout' && request.method === 'POST') return json({ ok: true }, 200, { 'set-cookie': SESSION_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None' });
  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) return handleApi(request, env, url.pathname);
    if (url.pathname === '/proxy' || url.pathname.startsWith('/proxy/')) return handleProxy(request, env);
    return env.ASSETS.fetch(request);
  },
};
