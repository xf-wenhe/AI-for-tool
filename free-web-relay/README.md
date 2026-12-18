# 远线 · Free Web Relay

浏览器 → 本地 Worker → 在线公开 HTTP 代理 → HTTPS 目标网页。项目只在本机运行，未部署公网。

## 本地使用

1. Windows 运行 `start.ps1`，或执行 `npm install` 后运行 `node scripts/local.mjs`。需要 Node.js 22.19.0 或更新版本。
2. 打开 `https://localhost:8787`，不需要填写口令。启动器每次生成临时会话密钥，并只监听本机回环地址。
3. 页面会自动检测线路。可选择线路并点“应用线路”，也可点“重新检测”。按 Ctrl+C 停止服务。

本地启动不读取 `.dev.vars`。已有旧文件可以留着，当前启动器不会使用它。

## 代理池

启动时从 Proxifly、monosans、TheSpeedX 的公开名单和镜像下载候选。每轮随机抽查最多 320 条，并通过 Cloudflare 出口信息及 example.com 的 HTTPS 检查后才加入可选线路。每 5 分钟复查；也可以手动重新检测。候选地址不等于可用线路。免费代理常失效；可用数量、出口地区和速度都不保证。探测延迟不代表网页带宽。

只允许 HTTPS 目标。没有通过检查的线路时，转发会停止，不会改走本机直连。GET/HEAD 连接失败时最多切换其他线路；POST 不自动重发。

公开代理由陌生运营者控制。TLS 会保护 HTTPS 页面内容，但代理仍能看到访问域名和连接时间，也不能证明代理可信。请只访问公开网页，不要登录或提交个人、支付信息。本项目不是 VPN。

## Cloudflare 部署

公网部署需要自己的 Cloudflare 账号和访问口令。按你的选择，本次没有登录或部署。

```powershell
npm install
node node_modules/wrangler/bin/wrangler.js login
node node_modules/wrangler/bin/wrangler.js deploy
node node_modules/wrangler/bin/wrangler.js secret put PROXY_ACCESS_KEY
```

`secret put` 时设置访问口令。公网 Worker 保留口令认证，但不使用本地代理池，也不保证境外出口。

## 限制

- 支持 GET、HEAD、POST；重写常见 HTML/CSS 链接和重定向。动态脚本请求、复杂 SPA、登录、验证码、流媒体和 DRM 不保证工作。
- 代理页使用隔离 iframe。HTML 最多 4 MB，CSS 和 POST 内容各最多 2 MB。旧编码网页可能乱码。
- 拒绝本机、内网、保留域名和非标准端口。当前不校验 DNS 解析后的地址。只供个人本机使用。

## 检查

```powershell
npm run check
npm test
# 本地服务运行时：
node scripts/smoke.mjs
```
