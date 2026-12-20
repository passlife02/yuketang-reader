import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { waitUntil, sleep } from './util.mjs';

const HOST = '127.0.0.1';

async function httpJson(url, options = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(5000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

export async function isBrowserRunning(port = 9333) {
  try {
    await httpJson(`http://${HOST}:${port}/json/version`);
    return true;
  } catch {
    return false;
  }
}

export async function listPages(port = 9333) {
  const list = await httpJson(`http://${HOST}:${port}/json/list`);
  return list.filter((t) => t.type === 'page');
}

export async function createPage(port, url = 'about:blank') {
  const endpoint = `http://${HOST}:${port}/json/new?${encodeURIComponent(url)}`;
  let lastError;
  for (const method of ['PUT', 'GET']) {
    try {
      const res = await fetch(endpoint, { method, signal: AbortSignal.timeout(10000) });
      if (res.ok) return await res.json();
      lastError = new Error(`HTTP ${res.status}`);
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`无法新建浏览器标签页：${lastError?.message || lastError}`);
}

export function findBrowserExecutable() {
  if (process.env.CHROME_PATH) {
    if (fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
    throw new Error(`CHROME_PATH 不存在：${process.env.CHROME_PATH}`);
  }
  const candidates = [];
  if (process.platform === 'win32') {
    const pf = process.env.PROGRAMFILES || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(
      path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    );
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
      '/snap/bin/chromium',
    );
  }
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (found) return found;

  if (process.platform !== 'win32') {
    for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      const result = spawnSync('which', [name], { encoding: 'utf8' });
      if (result.status === 0 && result.stdout.trim()) return result.stdout.trim();
    }
  }
  throw new Error('未找到 Chrome/Chromium/Edge。请安装 Chrome，或用环境变量 CHROME_PATH 指定可执行文件路径。');
}

function listProfileBrowserPids(profileDir) {
  if (process.platform !== 'win32') return [];
  const script = "$ErrorActionPreference='SilentlyContinue'; $p=$env:YTR_PROFILE; $ps=Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\"; $ids=@($ps | Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($p,[System.StringComparison]::OrdinalIgnoreCase) -ge 0 -and $_.CommandLine -match '--user-data-dir' } | ForEach-Object { $_.ProcessId }); ($ids -join ',')";
  try {
    const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 10000,
      env: { ...process.env, YTR_PROFILE: profileDir },
    });
    if (result.status !== 0 || !result.stdout) return [];
    return result.stdout.trim().split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0 && n !== process.pid);
  } catch {
    return [];
  }
}

function closeProfileBrowsers(profileDir) {
  const pids = listProfileBrowserPids(profileDir);
  for (const pid of pids) {
    try { process.kill(pid); } catch { /* already gone */ }
  }
  return pids;
}

function tailFile(file, maxChars = 800) {
  try {
    const stat = fs.statSync(file);
    const length = Math.min(maxChars, stat.size);
    const buffer = Buffer.alloc(length);
    const fd = fs.openSync(file, 'r');
    try { fs.readSync(fd, buffer, 0, length, stat.size - length); } finally { fs.closeSync(fd); }
    return buffer.toString('utf8').trim();
  } catch {
    return '';
  }
}

export async function ensureBrowser({ port = 9333, profileDir, headless = false, url = 'about:blank' } = {}) {
  if (await isBrowserRunning(port)) return { launched: false };

  if (!profileDir) throw new Error('缺少浏览器配置目录 profileDir');
  fs.mkdirSync(profileDir, { recursive: true });
  const launchLog = path.join(profileDir, 'chrome-launch.log');
  try {
    fs.writeFileSync(launchLog, '', { flag: 'a' });
  } catch (error) {
    throw new Error(`浏览器配置目录不可写：${profileDir}。请检查文件夹权限，或用 --profile 指定一个可写目录（${error.code || error.message}）`);
  }

  // Only this tool uses this dedicated profile. A leftover Chrome (for example a
  // headless run that finished on another port) would receive our new command
  // line through Chrome's single-instance hand-off and exit, so the requested
  // debugging port would never open. Close such leftovers before launching.
  const stale = closeProfileBrowsers(profileDir);
  if (stale.length) {
    console.log(`检测到本工具配置目录下有残留的 Chrome 进程，正在关闭并重新启动……`);
    await sleep(1200);
  }

  const executable = findBrowserExecutable();
  const args = [
    `--remote-debugging-port=${port}`,
    '--remote-allow-origins=*',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1360,900',
  ];
  if (headless) args.push('--headless=new', '--disable-gpu');
  else args.push('--new-window');
  if (process.platform === 'linux' && typeof process.getuid === 'function' && process.getuid() === 0) {
    args.push('--no-sandbox');
  }
  args.push(url);

  let logFd = null;
  try {
    logFd = fs.openSync(launchLog, 'a');
    fs.writeSync(logFd, `\n[${new Date().toISOString()}] launch: ${executable} ${args.join(' ')}\n`);
  } catch { logFd = null; }
  const child = spawn(executable, args, {
    detached: true,
    stdio: logFd == null ? 'ignore' : ['ignore', logFd, logFd],
    // 不让 Chromium 继承隐藏控制台：某些启动器（无控制台窗口）下会让 headless 直接退出
    windowsHide: false,
  });
  let spawnError = null;
  let exitCode = null;
  child.on('error', (err) => { spawnError = err; });
  child.on('exit', (code, signal) => { exitCode = code == null ? signal : code; });
  child.unref();
  if (logFd != null) { try { fs.closeSync(logFd); } catch { /* ignore */ } }

  const ready = await waitUntil(() => isBrowserRunning(port), 25000, 500);
  if (!ready) {
    let detail = '';
    if (spawnError) detail += `（启动错误：${spawnError.message}）`;
    if (exitCode !== null) detail += `（Chrome 进程已提前退出：${exitCode}）`;
    const logTail = tailFile(launchLog, 600);
    if (logTail) console.error(`Chrome 启动日志（${launchLog}）：\n${logTail}`);
    throw new Error(`Chrome 已启动但调试端口 ${port} 未就绪。请关闭后重试，或检查浏览器是否被安全软件拦截。${detail}`);
  }
  await sleep(500);
  return { launched: true, executable, pid: child.pid };
}

export async function closeBrowser(port = 9333) {
  if (!(await isBrowserRunning(port))) return false;
  const version = await httpJson(`http://${HOST}:${port}/json/version`);
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('连接浏览器超时')), 10000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve();
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('连接浏览器失败'));
    };
  });
  try {
    ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
    await sleep(800);
  } catch {
    // The socket may close before the response arrives.
  } finally {
    try {
      ws.close();
    } catch {
      // ignore
    }
  }
  return true;
}

export class CdpPage {
  constructor(port, target, ws) {
    this.port = port;
    this.id = target.id;
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.onmessage = (event) => {
      const raw = typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8');
      let message;
      try {
        message = JSON.parse(raw);
      } catch {
        return;
      }
      if (!message.id || !this.pending.has(message.id)) return;
      const entry = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) entry.reject(new Error(`${entry.method}: ${message.error.message || JSON.stringify(message.error)}`));
      else entry.resolve(message.result || {});
    };
    ws.onclose = () => {
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('浏览器连接已关闭'));
      }
      this.pending.clear();
    };
  }

  send(method, params = {}, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      if (this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('浏览器连接未就绪'));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP 超时：${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails) {
      const detail = result.exceptionDetails.exception?.description || result.exceptionDetails.text || '页面脚本异常';
      throw new Error(detail);
    }
    return result.result?.value;
  }

  async navigate(url, timeoutMs = 30000) {
    const result = await this.send('Page.navigate', { url }, timeoutMs);
    if (result.errorText) throw new Error(`导航失败：${result.errorText}`);
    return result;
  }

  async currentTarget() {
    const pages = await listPages(this.port);
    return pages.find((t) => t.id === this.id) || null;
  }

  async waitForUrl(predicate, timeoutMs = 30000) {
    let matched = false;
    await waitUntil(async () => {
      const target = await this.currentTarget();
      if (target && predicate(target.url || '', target)) {
        matched = true;
        return true;
      }
      return false;
    }, timeoutMs, 600);
    return matched;
  }

  async screenshot(file) {
    const result = await this.send('Page.captureScreenshot', { format: 'png' }, 20000);
    if (!result.data) throw new Error('截图失败');
    fs.writeFileSync(file, Buffer.from(result.data, 'base64'));
    return file;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

export async function connectPage(port = 9333, { prefer = [], createUrl = 'about:blank' } = {}) {
  let pages = await listPages(port);
  let target = null;
  for (const part of prefer) {
    target = pages.find((t) => (t.url || '').includes(part));
    if (target) break;
  }
  target ||= pages.find((t) => /yuketang\.cn|xuetangx\.com/.test(t.url || '')) || pages[0];
  if (!target) {
    target = await createPage(port, createUrl);
    pages = await listPages(port);
    target = pages.find((t) => t.id === target.id) || target;
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('连接页面超时')), 10000);
    ws.onopen = () => {
      clearTimeout(timer);
      resolve();
    };
    ws.onerror = () => {
      clearTimeout(timer);
      reject(new Error('连接页面失败'));
    };
  });
  return new CdpPage(port, target, ws);
}
