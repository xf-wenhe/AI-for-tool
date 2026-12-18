import assert from 'node:assert/strict';
import { downloadCandidates, normalizeProxy, ProxyPool } from './proxy-pool.mjs';

assert.equal(normalizeProxy('http://1.2.3.4:8080'), 'http://1.2.3.4:8080');
assert.equal(normalizeProxy('1.2.3.4:8080'), 'http://1.2.3.4:8080');
assert.equal(normalizeProxy('999.2.3.4:8080'), null);
assert.equal(normalizeProxy('http://127.0.0.1:8080'), null);
assert.equal(normalizeProxy('http://192.168.1.1:8080'), null);
assert.equal(normalizeProxy('https://1.2.3.4:8080'), null);
console.log('PASS proxy candidate validation');
const mergedCandidates = await downloadCandidates({
  sources: ['source-a', 'source-b', 'source-fails'],
  fetcher: async (source) => {
    if (source === 'source-fails') throw new Error('offline');
    return new Response(source === 'source-a' ? '1.2.3.4:8080\nhttp://5.6.7.8:3128' : '5.6.7.8:3128\n9.8.7.6:80');
  },
});
assert.deepEqual(mergedCandidates, ['http://1.2.3.4:8080', 'http://5.6.7.8:3128', 'http://9.8.7.6']);
console.log('PASS HTTPS source results merge and deduplicate IP:port candidates');

const sampled = new ProxyPool({
  loadCandidates: async () => ['http://1.2.3.4:8080', 'http://5.6.7.8:8080'],
  probe: async (url) => {
    assert.equal(url, 'http://5.6.7.8:8080');
    return { url, country: 'US', latencyMs: 50 };
  },
  agentFactory: () => ({ destroy: async () => {}, close: async () => {} }),
  maxCandidates: 1,
  random: () => 0,
});
await sampled.refresh();
assert.equal(sampled.status().state, 'ready');
assert.equal(sampled.status().tested, 1);
await sampled.close();
console.log('PASS candidates beyond the list prefix can be selected');

const selectable = createPool();
await selectable.refresh();
const automatic = selectable.status();
assert.equal(automatic.selection, 'auto');
assert.equal(automatic.checking, false);
assert.equal(automatic.exits.length, 3);
assert.equal(automatic.exits.filter((exit) => exit.current).length, 1);
assert.equal(automatic.exits[0].current, true);
for (const exit of automatic.exits) {
  assert.deepEqual(Object.keys(exit).sort(), ['checkedAt', 'country', 'current', 'id', 'latencyMs']);
  assert.match(exit.id, /^[a-f0-9]{24}$/);
}
const publicStatus = JSON.stringify(automatic);
assert.equal(publicStatus.includes('dispatcher'), false);
assert.equal(publicStatus.includes('url'), false);
assert.equal(publicStatus.includes('1.2.3.4'), false);
const manualId = automatic.exits[2].id;
selectable.select(manualId);
const manuallySelected = selectable.status();
assert.equal(manuallySelected.selection, manualId);
assert.equal(manuallySelected.exits.find((exit) => exit.id === manualId).current, true);
await assert.rejects(async () => selectable.select('f'.repeat(24)), /线路已失效/);
const recordedDispatchers = [];
selectable.fetcher = async (_url, options) => {
  recordedDispatchers.push(options.dispatcher.url);
  return new Response('ok');
};
await selectable.request(new Request('https://example.com/selected'));
assert.equal(recordedDispatchers[0], 'http://9.8.7.6:8080');
recordedDispatchers.length = 0;
await selectable.request(new Request('https://example.com/selected-head', { method: 'HEAD' }));
assert.equal(recordedDispatchers[0], 'http://9.8.7.6:8080');
await selectable.refresh({ discover: true });
assert.equal(selectable.status().selection, manualId);
assert.equal(selectable.status().exits.find((exit) => exit.id === manualId).current, true);
selectable.select('auto');
assert.equal(selectable.status().selection, 'auto');
assert.equal(selectable.status().exits[0].current, true);
recordedDispatchers.length = 0;
await selectable.request(new Request('https://example.com/automatic'));
assert.equal(recordedDispatchers[0], 'http://1.2.3.4:8080');
await selectable.close();
console.log('PASS selectable exits, safe status, dispatcher priority, and stable selection');

let releaseDiscovery;
const discoveryGate = new Promise((resolve) => { releaseDiscovery = resolve; });
const checkingPool = new ProxyPool({
  loadCandidates: async () => { await discoveryGate; return ['http://1.2.3.4:8080']; },
  probe: async (url) => ({ url, country: 'US', latencyMs: 10 }),
  agentFactory: () => ({ close: async () => {}, destroy: async () => {} }),
});
const checkingRefresh = checkingPool.refresh({ discover: true });
assert.equal(checkingPool.status().checking, true);
releaseDiscovery();
await checkingRefresh;
assert.equal(checkingPool.status().checking, false);
await checkingPool.close();
console.log('PASS checking state spans manual discovery refresh');

let sourceReads = 0;
let blockHealthCheck = false;
let releaseHealthCheck;
const healthCheckGate = new Promise((resolve) => { releaseHealthCheck = resolve; });
const queuedDiscovery = new ProxyPool({
  loadCandidates: async () => {
    sourceReads += 1;
    return sourceReads === 1 ? ['http://1.2.3.4:8080'] : ['http://1.2.3.4:8080', 'http://5.6.7.8:8080'];
  },
  probe: async (url) => {
    if (blockHealthCheck) { blockHealthCheck = false; await healthCheckGate; }
    return { url, country: 'US', latencyMs: url.includes('5.6.7.8') ? 20 : 10 };
  },
  agentFactory: () => ({ close: async () => {}, destroy: async () => {} }),
  maxCandidates: 8,
  concurrency: 1,
});
await queuedDiscovery.refresh();
blockHealthCheck = true;
const healthRefresh = queuedDiscovery.refresh();
await Promise.resolve();
queuedDiscovery.refresh({ discover: true });
releaseHealthCheck();
await healthRefresh;
assert.equal(sourceReads, 2);
assert.equal(queuedDiscovery.status().exits.length, 2);
await queuedDiscovery.close();
console.log('PASS manual discovery queues behind an active health check');

let availableCandidates = ['http://1.2.3.4:8080', 'http://5.6.7.8:8080'];
const discovered = new ProxyPool({
  loadCandidates: async () => availableCandidates,
  probe: async (url) => {
    if (!availableCandidates.includes(url)) throw new Error('stale candidate');
    return { url, country: 'US', latencyMs: availableCandidates.indexOf(url) * 10 + 10, checkedAt: '2026-12-15T00:00:00.000Z' };
  },
  agentFactory: (url) => ({ url, close: async () => {}, destroy: async () => {} }),
  maxCandidates: 8,
  random: () => 0,
});
await discovered.refresh();
assert.equal(discovered.status().exits.length, 2);
const removedId = discovered.status().exits[1].id;
discovered.select(removedId);
availableCandidates = ['http://1.2.3.4:8080', 'http://9.8.7.6:8080'];
await discovered.refresh({ discover: true });
assert.equal(discovered.status().exits.length, 2);
assert.equal(discovered.status().exits.some((exit) => exit.id === removedId), false);
assert.equal(discovered.status().selection, 'auto');
assert.equal(discovered.status().exits.filter((exit) => exit.current).length, 1);
await discovered.close();
console.log('PASS discovery adds exits and removed selection falls back to auto');

function createPool({ fetcher } = {}) {
  const urls = ['http://1.2.3.4:8080', 'http://5.6.7.8:8080', 'http://9.8.7.6:8080'];
  return new ProxyPool({
    loadCandidates: async () => urls,
    probe: async (url) => ({ url, country: 'US', latencyMs: urls.indexOf(url) * 20 + 10, checkedAt: '2026-12-15T00:00:00.000Z' }),
    fetcher: fetcher || (async () => new Response('ok')),
    agentFactory: (url) => ({ url, close: async () => {}, destroy: async () => {} }),
    maxCandidates: 3,
  });
}

const failover = createPool({ fetcher: async (_url, options) => {
  if (options.dispatcher.url === 'http://1.2.3.4:8080') throw new Error('first exit down');
  return new Response('ok');
} });
await failover.refresh();
assert.equal(failover.status().state, 'ready');
assert.equal(failover.status().available, 3);
assert.equal((await failover.request(new Request('https://example.com/'))).status, 200);
assert.equal(failover.status().available, 2);
await assert.rejects(() => failover.request(new Request('http://example.com/')), /只允许 HTTPS/);
await failover.close();
console.log('PASS health sorting, HTTPS-only policy, and GET failover');

let postAttempts = 0;
const postPool = createPool({ fetcher: async () => { postAttempts += 1; throw new Error('exit down'); } });
await postPool.refresh();
await assert.rejects(() => postPool.request(new Request('https://example.com/submit', { method: 'POST', body: 'a=1' })), /表单未自动重试/);
assert.equal(postAttempts, 1);
await postPool.close();
console.log('PASS POST requests are never replayed');

const selectedPostAttempts = [];
const selectedPostPool = createPool({ fetcher: async (_url, options) => {
  selectedPostAttempts.push(options.dispatcher.url);
  throw new Error('selected exit down');
} });
await selectedPostPool.refresh();
const slowestId = selectedPostPool.status().exits[2].id;
selectedPostPool.select(slowestId);
await assert.rejects(() => selectedPostPool.request(new Request('https://example.com/submit', { method: 'POST', body: 'a=1' })), /表单未自动重试/);
assert.deepEqual(selectedPostAttempts, ['http://9.8.7.6:8080']);
assert.equal(selectedPostPool.status().selection, 'auto');
await selectedPostPool.close();
console.log('PASS selected POST uses chosen exit once and returns to auto after failure');
