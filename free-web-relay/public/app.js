const form = document.querySelector('#connect-form');
const targetInput = document.querySelector('#target-url');
const accessInput = document.querySelector('#access-key');
const accessControls = document.querySelector('#access-controls');
const accessPlaceholder = accessInput.placeholder;
const message = document.querySelector('#form-message');
const statusPill = document.querySelector('#relay-status');
const heroIntro = document.querySelector('#hero-intro');
const routeModeLabel = document.querySelector('#route-mode-label');
const localSessionNote = document.querySelector('#local-session-note');
const submitButton = form.querySelector('button[type="submit"]');
const viewer = document.querySelector('#proxy-viewer');
const proxyFrame = document.querySelector('#proxy-frame');
const transportStatus = document.querySelector('#transport-status');
const transportWarning = document.querySelector('#transport-warning');
const exitControls = document.querySelector('#exit-controls');
const exitPicker = document.querySelector('#proxy-exit');
const applyExitButton = document.querySelector('#apply-exit');
const refreshExitsButton = document.querySelector('#refresh-exits');
const exitMessage = document.querySelector('#exit-message');
const routeHeadline = document.querySelector('#route-headline');
const routeDetail = document.querySelector('#route-detail');
const routeCountry = document.querySelector('#route-country');
const routeLatency = document.querySelector('#route-latency');
const routeAvailable = document.querySelector('#route-available');
const routeTested = document.querySelector('#route-tested');
const routeNoteTitle = document.querySelector('#exit-note-title');
const routeNoteCopy = document.querySelector('#exit-note-copy');
const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames('zh-CN', { type: 'region' }) : null;
let lastStatus;
let pendingSelection = false;
let pendingSelectionId = 'auto';

function showMessage(text, type = 'error') {
  message.textContent = text;
  message.dataset.type = type;
  message.dataset.visible = 'true';
}

function clearMessage() {
  message.textContent = '';
  message.dataset.visible = 'false';
}

function showExitMessage(text, type = 'info') {
  exitMessage.textContent = text;
  exitMessage.dataset.type = type;
  exitMessage.hidden = !text;
}

function updateClock() {
  const now = new Date();
  const offset = -now.getTimezoneOffset() / 60;
  const zone = 'UTC' + (offset >= 0 ? '+' : '') + offset + ':00';
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(now);
  document.querySelector('#clock').textContent = zone + ' · ' + time;
}

function setRelayStatus(state, label) {
  statusPill.dataset.state = state;
  statusPill.querySelector('span').textContent = label;
}

function showTransportStatus(transport) {
  const localMode = transport?.mode === 'auto-proxy';
  transportStatus.hidden = !localMode;
  localSessionNote.hidden = !localMode;
  heroIntro.textContent = localMode
    ? '输入网址，经在线公开代理打开 HTTPS 网页。无需安装扩展，也无需输入口令。'
    : '输入网址，经你的 Cloudflare Worker 打开网页。无需安装浏览器扩展。';
  routeModeLabel.textContent = localMode ? 'PUBLIC EXIT' : 'CLOUDFLARE EDGE';
  routeNoteTitle.textContent = localMode ? '公开代理出口' : '边缘网络出口';
  routeNoteCopy.textContent = localMode
    ? '可用地区、速度和线路寿命由公开代理决定。'
    : '出口位置与可达性由 Cloudflare 网络决定。';
  if (!localMode) return;

  const checking = transport.checking === true || transport.state === 'checking';
  const available = Number.isFinite(transport.available) ? transport.available : 0;
  const tested = Number.isFinite(transport.tested) ? transport.tested : 0;
  const countryCode = /^[A-Z]{2}$/.test(transport.country || '') ? transport.country : '';
  const country = countryCode ? (regionNames?.of(countryCode) || countryCode) : '—';
  transportStatus.dataset.state = checking ? 'checking' : transport.state === 'ready' ? 'ready' : 'unavailable';
  routeCountry.textContent = country;
  routeLatency.textContent = Number.isFinite(transport.latencyMs) ? transport.latencyMs + ' ms' : '—';
  routeAvailable.textContent = available + ' 条';
  routeTested.textContent = tested + ' 条';
  transportWarning.textContent = '公开代理由陌生运营者维护。代理可见访问域名和连接时间；只浏览公开网页，不要登录或提交敏感信息。';

  if (checking) {
    routeHeadline.textContent = available ? '正在复查线路' : '正在检测公开线路';
    routeDetail.textContent = available
      ? '现有可用线路仍可使用，检测完成后会更新列表。'
      : `已检查 ${tested} 条候选；等待找到通过 HTTPS 验证的出口。`;
    document.querySelector('#route-live-tag').textContent = 'SCANNING';
  } else if (transport.state === 'ready') {
    routeHeadline.textContent = transport.selection && transport.selection !== 'auto' ? '手动线路已接通' : '自动线路已接通';
    routeDetail.textContent = '线路已通过出口和 HTTPS 网页检查。探测延迟不代表网页带宽。';
    document.querySelector('#route-live-tag').textContent = 'CONNECTED';
  } else {
    routeHeadline.textContent = '暂无可用线路';
    routeDetail.textContent = '网页请求已暂停。重新检测会从公开名单抽查新线路。';
    document.querySelector('#route-live-tag').textContent = 'PAUSED';
  }
}

function updateExitPicker(status) {
  const localMode = status.transport?.mode === 'auto-proxy';
  exitControls.hidden = !localMode;
  if (!localMode) return;

  const transport = status.transport;
  const checking = transport.checking === true || transport.state === 'checking';
  const exits = Array.isArray(transport.exits) ? transport.exits.filter((exit) =>
    exit && typeof exit.id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(exit.id)) : [];
  const selected = typeof transport.selection === 'string' ? transport.selection : 'auto';
  exitControls.dataset.empty = String(exits.length === 0);
  exitPicker.dataset.empty = String(exits.length === 0);
  if (pendingSelection && pendingSelectionId !== 'auto' && !exits.some((exit) => exit.id === pendingSelectionId) && !checking) {
    pendingSelection = false;
    pendingSelectionId = selected;
    showExitMessage('待应用线路已失效，已恢复当前设置。', 'error');
  }

  const previousValue = pendingSelection ? pendingSelectionId : selected;
  exitPicker.replaceChildren(new Option('自动选择最快线路', 'auto'));
  for (const exit of exits) {
    const code = /^[A-Z]{2}$/.test(exit.country || '') ? exit.country : '';
    const country = code ? (regionNames?.of(code) || code) + ' (' + code + ')' : '未知地区';
    const latency = Number.isFinite(exit.latencyMs) ? exit.latencyMs + ' ms' : '延迟未知';
    const option = new Option(country + ' · ' + latency, exit.id);
    if (exit.current === true) option.text += ' · 当前';
    exitPicker.add(option);
  }
  if ([...exitPicker.options].some((option) => option.value === previousValue)) {
    exitPicker.value = previousValue;
  } else {
    exitPicker.value = 'auto';
    if (pendingSelection && !checking) {
      pendingSelection = false;
      pendingSelectionId = selected;
      showExitMessage('待应用线路已失效，已恢复当前设置。', 'error');
    }
  }

  exitPicker.disabled = checking || exits.length === 0;
  applyExitButton.hidden = exits.length === 0;
  applyExitButton.disabled = checking || !pendingSelection;
  refreshExitsButton.disabled = checking;
  if (checking) refreshExitsButton.textContent = '正在检测…';
  else refreshExitsButton.textContent = exits.length ? '重新检测' : '搜索可用线路';
  document.querySelector('#exit-note').textContent = exits.length
    ? '只显示已通过 HTTPS 检查的线路。探测延迟不代表网页带宽；手动选择会影响此服务的所有会话。'
    : checking ? '正在扫描公开名单，完成前暂时没有线路可选。'
      : '当前没有通过检查的线路。点“搜索可用线路”重新抽查名单。';
}

async function checkRelay() {
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    if (!response.ok) throw new Error('status unavailable');
    const status = await response.json();
    lastStatus = status;
    showTransportStatus(status.transport);
    updateExitPicker(status);
    const authenticated = status.configured && status.authenticated;
    const localMode = status.transport?.mode === 'auto-proxy';
    accessControls.hidden = localMode;
    accessInput.disabled = authenticated;
    accessInput.required = !authenticated && !localMode;
    accessInput.placeholder = authenticated ? '会话有效，无需重复输入' : accessPlaceholder;
    if (authenticated) accessInput.value = '';
    if (localMode) {
      localSessionNote.textContent = authenticated
        ? '本地会话已建立，无需填写口令。'
        : '本地会话正在自动建立，无需填写口令。';
      const checking = status.transport.checking === true || status.transport.state === 'checking';
      if (checking) setRelayStatus('checking', '正在检测线路');
      else if (status.transport.state === 'ready') setRelayStatus('ready', '线路已接通');
      else setRelayStatus('offline', '暂无可用线路');
    } else if (!status.configured) {
      setRelayStatus('offline', '中继未配置');
    } else {
      setRelayStatus('ready', authenticated ? '中继会话已认证' : '等待认证');
    }
    return status;
  } catch {
    setRelayStatus('offline', '中继状态未知');
    throw new Error('无法检查中继状态，请确认中继可用后重试。');
  }
}

function normalizeTarget(value) {
  const raw = value.trim();
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw;
  const target = new URL(candidate);
  if (!['http:', 'https:'].includes(target.protocol)) throw new Error('只支持 HTTP 或 HTTPS 网址。');
  if (!target.hostname.includes('.')) throw new Error('请输入完整域名，例如 example.com。');
  return target.href;
}

async function postJson(path, payload) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    credentials: 'same-origin',
  });
  let result;
  try { result = await response.json(); }
  catch { throw new Error('中继返回了无效响应。'); }
  if (!response.ok) throw new Error(result.error || '请求失败，请稍后重试。');
  return result;
}

async function ensureSession() {
  let status = await checkRelay();
  if (status.authenticated) return status;
  if (status.transport?.mode === 'auto-proxy') {
    await postJson('/api/login', {});
    status = await checkRelay();
    if (!status.authenticated) throw new Error('本地会话未建立，请刷新页面重试。');
    return status;
  }
  if (!accessInput.value) {
    accessInput.focus();
    throw new Error('请输入公网部署时设置的访问口令。');
  }
  try { await postJson('/api/login', { accessKey: accessInput.value }); }
  catch (error) {
    accessInput.focus();
    showMessage(error.message || '中继认证失败。');
    throw error;
  }
  accessInput.value = '';
  status = await checkRelay();
  if (!status.authenticated) throw new Error('中继认证未成功，请检查口令。');
  return status;
}

async function applySelectedExit() {
  const id = exitPicker.value || 'auto';
  await postJson('/api/select-proxy', { id });
  pendingSelection = false;
  pendingSelectionId = id;
  showExitMessage(id === 'auto' ? '已切换为自动选择最快线路。' : '已应用所选线路。');
  return checkRelay();
}

exitPicker.addEventListener('change', () => {
  pendingSelection = true;
  pendingSelectionId = exitPicker.value || 'auto';
  showExitMessage('已选择线路，点击“应用线路”保存。');
});

applyExitButton.addEventListener('click', async () => {
  applyExitButton.disabled = true;
  try {
    await ensureSession();
    await applySelectedExit();
  } catch (error) {
    if (/中继口令/.test(error.message)) showMessage(error.message);
    else showExitMessage(error.message || '线路切换失败。', 'error');
  } finally {
    applyExitButton.disabled = lastStatus?.transport?.checking === true || !pendingSelection;
  }
});

refreshExitsButton.addEventListener('click', async () => {
  refreshExitsButton.disabled = true;
  refreshExitsButton.textContent = '正在启动…';
  try {
    await ensureSession();
    await postJson('/api/refresh-proxies', {});
    pendingSelection = false;
    pendingSelectionId = 'auto';
    showExitMessage('已开始重新检测线路，列表会自动更新。');
    await checkRelay();
  } catch (error) {
    if (/中继口令/.test(error.message)) showMessage(error.message);
    else showExitMessage(error.message || '重新检测失败。', 'error');
  } finally {
    refreshExitsButton.disabled = lastStatus?.transport?.checking === true;
    if (!lastStatus?.transport?.checking) refreshExitsButton.textContent = lastStatus?.transport?.available ? '重新检测' : '搜索可用线路';
  }
});

document.querySelectorAll('[data-url]').forEach((button) => {
  button.addEventListener('click', () => {
    targetInput.value = button.dataset.url;
    targetInput.focus();
    clearMessage();
  });
});

document.querySelector('#close-viewer').addEventListener('click', () => {
  proxyFrame.removeAttribute('src');
  viewer.hidden = true;
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearMessage();
  let target;
  try {
    target = normalizeTarget(targetInput.value);
  } catch (error) {
    showMessage(error.message);
    targetInput.focus();
    return;
  }
  submitButton.disabled = true;
  submitButton.querySelector('span').textContent = '正在接入…';
  try {
    let status = await ensureSession();
    if (!status.configured) throw new Error('请先在中继上配置访问口令。');
    if (pendingSelection) status = await applySelectedExit();
    if (status.transport?.mode === 'auto-proxy') {
      if (new URL(target).protocol !== 'https:') throw new Error('本地公开线路只允许打开 HTTPS 网页。');
      if (status.transport.state !== 'ready') throw new Error('没有通过检查的公开线路，已暂停网页请求。');
    }
    proxyFrame.src = '/proxy?u=' + encodeURIComponent(target);
    document.querySelector('#viewer-target').textContent = new URL(target).hostname.toUpperCase();
    viewer.hidden = false;
    viewer.scrollIntoView({ behavior: 'smooth', block: 'start' });
    showMessage('已向中继发起请求，请在下方查看结果。隔离模式会限制部分动态网站功能。', 'success');
  } catch (error) {
    showMessage(error.message || '中继连接失败。请检查部署状态。');
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector('span').textContent = '打开网页';
  }
});

updateClock();
setInterval(updateClock, 1000);
checkRelay().then(async (status) => {
  if (status.transport?.mode === 'auto-proxy' && !status.authenticated) {
    await postJson('/api/login', {});
    await checkRelay();
  }
}).catch((error) => showMessage(error.message)).finally(() => {
  submitButton.disabled = false;
});
setInterval(() => { checkRelay().catch(() => {}); }, 15000);
