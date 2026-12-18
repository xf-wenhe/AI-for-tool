import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import { performance } from 'node:perf_hooks';
import { fetch, ProxyAgent } from 'undici';

export const SOURCES = [
  'https://raw.githubusercontent.com/proxifly/free-proxy-list/main/proxies/protocols/http/data.txt',
  'https://cdn.jsdelivr.net/gh/proxifly/free-proxy-list@main/proxies/protocols/http/data.txt',
  'https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/http.txt',
  'https://raw.githubusercontent.com/TheSpeedX/SOCKS-List/master/http.txt',
];
const TRACE_URL = 'https://www.cloudflare.com/cdn-cgi/trace';
const VERIFY_URL = 'https://example.com/';
const MAX_SOURCE_BYTES = 1024 * 1024;
const proxyId = (url) => createHash('sha256').update(url).digest('hex').slice(0, 24);

// A downloaded list cannot point at the LAN: accept only public IPv4 literals.
export function normalizeProxy(value) {
  try {
    const candidate = value.trim();
    const raw = candidate.includes('://') ? candidate : /^\d{1,3}(?:\.\d{1,3}){3}:\d{1,5}$/.test(candidate) ? 'http://' + candidate : '';
    if (!raw) return null;
    const url = new URL(raw);
    if (url.protocol !== 'http:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    if (isIP(url.hostname) !== 4) return null;
    const [a, b, c] = url.hostname.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && [0, 168].includes(b)) ||
      (a === 192 && b === 2) || (a === 198 && [18, 19].includes(b)) ||
      (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113)) return null;
    return url.origin;
  } catch { return null; }
}

async function boundedText(response, limit = MAX_SOURCE_BYTES) {
  if (!response.ok || !response.body) throw new Error('SOURCE_UNAVAILABLE');
  let size = 0;
  const chunks = [];
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('RESPONSE_TOO_LARGE'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks).toString('utf8');
}

export async function downloadCandidates({ fetcher = fetch, sources = SOURCES } = {}) {
  const results = await Promise.allSettled(sources.map(async (source) => {
    const response = await fetcher(source, { signal: AbortSignal.timeout(10000), redirect: 'error' });
    return boundedText(response);
  }));
  const candidates = [...new Set(results.flatMap((result) =>
    result.status === 'fulfilled' ? result.value.split(/\s+/).map(normalizeProxy).filter(Boolean) : []))];
  if (candidates.length) return candidates;
  throw new Error('无法下载代理名单；请检查网络，稍后重启。');
}

function makeAgent(uri) {
  return new ProxyAgent({ uri, connections: 6, connectTimeout: 3500,
    requestTls: { rejectUnauthorized: true }, proxyTls: { rejectUnauthorized: true } });
}

export async function probeProxy(uri, signal) {
  const dispatcher = makeAgent(uri);
  const started = performance.now();
  try {
    // Both requests use CONNECT and normal certificate/hostname validation.
    const options = { dispatcher, redirect: 'error', signal };
    const trace = await boundedText(await fetch(TRACE_URL, options), 16384);
    const country = trace.match(/(?:^|\n)loc=([A-Z]{2})(?:\r?\n|$)/)?.[1];
    const ip = trace.match(/(?:^|\n)ip=([^\r\n]+)/)?.[1];
    if (!country || country === 'CN' || !ip || !isIP(ip)) throw new Error('EXIT_NOT_VERIFIED');
    const latencyMs = Math.round(performance.now() - started);
    const page = await boundedText(await fetch(VERIFY_URL, options), 65536);
    if (!page.includes('<title>Example Domain</title>')) throw new Error('PAGE_NOT_VERIFIED');
    return { url: uri, country, latencyMs, checkedAt: new Date().toISOString() };
  } finally { await dispatcher.destroy().catch(() => {}); }
}

export class ProxyPool {
  constructor({ cachePath, loadCandidates = downloadCandidates, probe = probeProxy,
    fetcher = fetch, agentFactory = makeAgent, maxCandidates = 320, concurrency = 32,
    probeTimeoutMs = 6000, scanTimeoutMs = 40000, random = Math.random } = {}) {
    Object.assign(this, { cachePath, loadCandidates, probe, fetcher, agentFactory,
      maxCandidates, concurrency, probeTimeoutMs, scanTimeoutMs, random });
    this.entries = [];
    this.state = 'checking';
    this.tested = 0;
    this.message = '正在下载名单并检测 HTTPS 出口。';
    this.closed = false;
    this.selection = 'auto';
    this.checking = false;
    this.discoveryQueued = false;
    this.discoveryInFlight = false;
    this.lifetime = new AbortController();
  }

  orderedEntries() {
    const selected = this.entries.find((entry) => entry.id === this.selection);
    return selected ? [selected, ...this.entries.filter((entry) => entry !== selected)] : this.entries;
  }

  status() {
    const current = this.orderedEntries()[0];
    return { mode: 'auto-proxy', state: this.state, country: current?.country || '',
      latencyMs: current?.latencyMs ?? null, checkedAt: current?.checkedAt || null,
      available: this.entries.length, tested: this.tested, message: this.message,
      selection: this.selection, checking: this.checking,
      exits: this.entries.map(({ id, country, latencyMs, checkedAt }) => ({ id, country, latencyMs, checkedAt, current: id === current?.id })) };
  }

  select(id) {
    if (id !== 'auto' && !this.entries.some((entry) => entry.id === id)) throw new Error('该线路已失效，请重新选择。');
    this.selection = id;
    return this.status();
  }

  async cachedCandidates() {
    if (!this.cachePath) return [];
    try {
      const data = JSON.parse(await readFile(this.cachePath, 'utf8'));
      return Array.isArray(data) ? data.slice(0, 10).map((entry) => normalizeProxy(entry.url)).filter(Boolean) : [];
    } catch { return []; }
  }

  refresh({ discover = false } = {}) {
    if (this.closed) return Promise.resolve();
    if (this.refreshing) {
      if (discover && !this.discoveryInFlight) this.discoveryQueued = true;
      return this.refreshing;
    }
    this.checking = true;
    this.refreshing = (async () => {
      let includeDiscovery = discover;
      try {
        do {
          this.discoveryQueued = false;
          this.discoveryInFlight = includeDiscovery;
          await this.scan({ discover: includeDiscovery });
          includeDiscovery = this.discoveryQueued;
        } while (includeDiscovery && !this.closed);
      } finally {
        this.discoveryQueued = false;
        this.discoveryInFlight = false;
        this.refreshing = null;
        this.checking = false;
      }
    })();
    return this.refreshing;
  }

  async scan({ discover = false } = {}) {
    const rechecking = this.entries.length > 0;
    if (!rechecking) this.state = 'checking';
    this.tested = 0;
    const cached = rechecking ? [] : await this.cachedCandidates();
    const currentUrls = this.entries.map((entry) => entry.url);
    const discovering = discover || !rechecking;
    let downloaded = [];
    let sourceError = '';
    if (discovering) {
      try { downloaded = await this.loadCandidates(); }
      catch (error) { sourceError = error.message; }
    }
    downloaded = [...new Set(downloaded.map(normalizeProxy).filter(Boolean))];
    // Lists may keep stale proxies at the front. Sample the entire list each scan,
    // while cached working exits retain priority and still require a fresh probe.
    if (discovering) {
      for (let i = downloaded.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [downloaded[i], downloaded[j]] = [downloaded[j], downloaded[i]];
      }
    }
    const candidates = [...new Set([...currentUrls, ...cached, ...downloaded].map(normalizeProxy).filter(Boolean))].slice(0, discovering ? this.maxCandidates : 5);
    const scanSignal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(this.scanTimeoutMs)]);
    const found = [];
    let index = 0;
    await Promise.all(Array.from({ length: Math.min(this.concurrency, candidates.length) }, async () => {
      while (!scanSignal.aborted && !this.closed && index < candidates.length) {
        const uri = candidates[index++];
        this.tested += 1;
        try {
          const result = await this.probe(uri, AbortSignal.any([scanSignal, AbortSignal.timeout(this.probeTimeoutMs)]));
          if (!scanSignal.aborted && result.country && result.country !== 'CN') found.push(result);
        } catch { /* Failed probes never enter the usable pool. */ }
      }
    }));
    if (this.closed) return;
    if (rechecking && !found.length && !discovering) {
      await Promise.allSettled(this.entries.map((entry) => entry.dispatcher.destroy()));
      this.entries = [];
      return this.scan();
    }
    found.sort((a, b) => a.latencyMs - b.latencyMs);
    const retained = found.slice(0, 5);
    const selected = found.find((entry) => proxyId(entry.url) === this.selection);
    if (selected && !retained.includes(selected)) retained[retained.length - 1] = selected;
    const previous = this.entries;
    this.entries = retained.map((entry) => ({ ...entry, id: proxyId(entry.url), dispatcher: this.agentFactory(entry.url) })).sort((a, b) => a.latencyMs - b.latencyMs);
    if (!this.entries.some((entry) => entry.id === this.selection)) this.selection = 'auto';
    for (const entry of previous) void entry.dispatcher.close().catch(() => {});
    this.state = this.entries.length ? 'ready' : 'unavailable';
    this.message = this.entries.length ? '已选择通过两站 HTTPS 检测的出口；探测耗时不代表带宽。' :
      (sourceError || '本轮未找到通过检测的代理。转发已停止，5 分钟后重试或重启。');
    if (this.cachePath && this.entries.length) {
      try {
        await mkdir(new URL('.', this.cachePath), { recursive: true });
        await writeFile(this.cachePath, JSON.stringify(retained, null, 2));
      } catch { /* Cache is optional; never weaken routing on a write failure. */ }
    }
  }

  async request(request) {
    if (new URL(request.url).protocol !== 'https:') throw new Error('免费公共代理模式只允许 HTTPS 网址。');
    if (!this.entries.length) throw new Error('暂无通过检测的代理，转发已停止。');
    const method = request.method;
    const body = method === 'POST' ? new Uint8Array(await request.arrayBuffer()) : undefined;
    // POST may already have reached the destination: never replay it on another exit.
    const candidates = this.orderedEntries().slice(0, ['GET', 'HEAD'].includes(method) ? 3 : 1);
    for (const entry of candidates) {
      try {
        return await this.fetcher(request.url, { method, headers: request.headers, body,
          dispatcher: entry.dispatcher, redirect: 'manual',
          signal: AbortSignal.any([this.lifetime.signal, request.signal, AbortSignal.timeout(30000)]) });
      } catch {
        this.entries = this.entries.filter((candidate) => candidate !== entry);
        if (this.selection === entry.id) this.selection = 'auto';
        void entry.dispatcher.destroy().catch(() => {});
        if (!this.entries.length) {
          this.state = 'unavailable';
          this.message = '已检测出口连接失败，转发已停止；正在重新选线。';
          void this.refresh();
        }
      }
    }
    throw new Error(method === 'POST' ? '代理连接失败，表单未自动重试，请确认提交结果。' : '可用代理连接失败，请稍后重试。');
  }

  async close() {
    this.closed = true;
    this.lifetime.abort();
    await Promise.allSettled(this.entries.map((entry) => entry.dispatcher.destroy()));
    await this.refreshing;
    this.entries = [];
  }
}
