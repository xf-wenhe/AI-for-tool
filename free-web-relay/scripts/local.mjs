import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { ProxyPool } from './proxy-pool.mjs';

const root = new URL('../', import.meta.url);
const pool = new ProxyPool({ cachePath: new URL('.wrangler/proxy-cache.json', root) });
let runtime;
let timer;
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  await pool.close();
  if (runtime) await runtime.dispose();
}
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());

try {
  if (process.argv.includes('--check-proxies')) {
    await pool.refresh();
    console.log(JSON.stringify(pool.status(), null, 2));
    process.exitCode = pool.status().state === 'ready' ? 0 : 1;
    await stop();
  } else {
    const secret = randomBytes(32).toString('base64url');
    runtime = new Miniflare(convertV4MiniflareOptions({
      modules: true, scriptPath: fileURLToPath(new URL('src/worker.js', root)),
      compatibilityDate: '2026-12-15', host: '127.0.0.1', port: 8787, https: true,
      assets: { directory: fileURLToPath(new URL('public/', root)), binding: 'ASSETS',
        routerConfig: { has_user_worker: true },
        run_worker_first: ['/api/*', '/proxy', '/proxy/*'] },
      bindings: { PROXY_ACCESS_KEY: secret, LOCAL_PROXY_ONLY: true },
      serviceBindings: { LOCAL_PROXY_STATUS: async (request) => {
        const path = new URL(request.url).pathname;
        if (path === '/status' && request.method === 'GET') return Response.json(pool.status());
        if (path === '/select' && request.method === 'POST') {
          const { id } = await request.json();
          try { return Response.json({ ok: true, transport: pool.select(id) }); }
          catch (error) { return Response.json({ error: error.message }, { status: 409 }); }
        }
        if (path === '/refresh' && request.method === 'POST') {
          void pool.refresh({ discover: true }).catch((error) => console.error('代理检测失败：' + error.message));
          return Response.json({ ok: true, transport: pool.status() }, { status: 202 });
        }
        return Response.json({ error: 'Not found' }, { status: 404 });
      } },
      outboundService: async (request) => {
        try { return await pool.request(request); }
        catch (error) { return new Response(error.message, { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }
      },
    }));
    await runtime.ready;
    console.log('远线已启动：https://127.0.0.1:8787');
    console.log('本地会话密钥已随机生成，无需设置口令。正在检测免费代理；无可用出口时停止转发。Ctrl+C 关闭。');
    console.log('公共代理只用于公开网页。不要输入敏感账号或支付信息。');
    const refresh = async () => {
      await pool.refresh();
      if (!stopping) console.log(JSON.stringify(pool.status()));
    };
    void refresh();
    timer = setInterval(() => void refresh(), 5 * 60 * 1000);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
  await stop();
}
