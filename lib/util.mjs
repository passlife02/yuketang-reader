import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/**
 * Make a string safe to use as a single path segment on Windows/macOS/Linux.
 */
export function safeName(input, maxLength = 60) {
  let s = String(input ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[<>:"/\\|?*]/g, '_')
    .trim()
    .replace(/[. ]+$/g, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(s)) s = `_${s}`;
  if (!s) s = 'untitled';
  const chars = [...s];
  if (chars.length > maxLength) s = chars.slice(0, maxLength).join('').replace(/[. ]+$/g, '') || 'untitled';
  return s;
}

export function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function writeJson(file, data) {
  ensureDir(path.dirname(file));
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return file;
}

export function cookieHeader(cookies, url) {
  const host = new URL(url).hostname;
  return cookies
    .filter((c) => {
      const domain = String(c.domain || '').replace(/^\./, '');
      return host === domain || host.endsWith(`.${domain}`);
    })
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
}

export async function waitUntil(fn, timeoutMs, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (await fn()) return true;
    } catch {
      // navigation in progress; try again
    }
    await sleep(intervalMs);
  }
  return false;
}

export async function fetchWithRetry(url, options = {}) {
  const {
    headers = {},
    method = 'GET',
    retries = 3,
    timeoutMs = 30000,
    backoffMs = 800,
    body,
  } = options;
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} ${text.slice(0, 180)}`);
      }
      return res;
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(backoffMs * attempt);
    }
  }
  throw lastError;
}

export async function getJson(url, headers = {}, options = {}) {
  const res = await fetchWithRetry(url, { headers, ...options });
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`响应不是 JSON：${text.slice(0, 200)}`);
  }
}

export async function downloadFile(url, file, options = {}) {
  const {
    headers = {},
    retries = 3,
    timeoutMs = 40000,
    minBytes = 2000,
    force = false,
  } = options;
  if (!force) {
    try {
      const stat = await fsp.stat(file);
      if (stat.size >= minBytes) return { skipped: true, bytes: stat.size };
    } catch {
      // missing file
    }
  }
  let lastError;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < minBytes) throw new Error(`文件过小（${buf.length} 字节）`);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.part`;
      await fsp.writeFile(tmp, buf);
      await fsp.rename(tmp, file);
      return { skipped: false, bytes: buf.length };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await sleep(800 * attempt);
    }
  }
  throw lastError;
}

export async function runPool(items, worker, concurrency = 8) {
  const list = [...items];
  const results = new Array(list.length);
  let cursor = 0;
  async function next() {
    while (true) {
      const index = cursor++;
      if (index >= list.length) return;
      results[index] = await worker(list[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, list.length) }, next));
  return results;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
