import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
export const PYTHON = 'C:\\Users\\1\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const PS = 'powershell.exe';

/**
 * 测试用的 HTTP 客户端（基于 node:http，每次新建连接）。
 * 不用全局 fetch：undici 会在服务端按 Connection: close 关闭后复用半关闭的
 * socket，触发它自己的内部断言，那是客户端复用策略的问题，与服务端无关。
 */
export function httpFetch(url, opts = {}) {
  const u = new URL(url);
  const method = opts.method || 'GET';
  const body = opts.body != null ? String(opts.body) : null;
  const headers = { ...(opts.headers || {}) };
  if (body != null) {
    headers['content-type'] = headers['content-type'] || 'application/json';
    headers['content-length'] = Buffer.byteLength(body);
  }
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, agent: new http.Agent({ keepAlive: false }) },
      res => {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({
            status: res.statusCode,
            ok: res.statusCode >= 200 && res.statusCode < 300,
            headers: { get: (n) => res.headers[String(n).toLowerCase()] ?? null },
            text: async () => text,
            json: async () => JSON.parse(text),
          });
        });
      }
    );
    req.on('error', reject);
    if (body != null) req.write(body);
    req.end();
  });
}

/** 启动一个隔离的本地服务（独立数据目录、独立端口），返回句柄 */
export async function startServer({ port = 8788, dataDir } = {}) {
  const dir = dataDir || mkdtempSync(path.join(tmpdir(), 'wb-test-'));
  const child = spawn(
    PS,
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'serve.ps1'),
     '-Port', String(port), '-NoBrowser', '-NoExistingCheck', '-DataDir', dir],
    { cwd: ROOT, stdio: 'ignore', windowsHide: true }
  );
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await httpFetch(`${base}/api/state`);
      if (r.status === 200) return { child, base, dir, port };
    } catch { /* 还没起来 */ }
    await delay(150);
  }
  try { child.kill(); } catch { }
  throw new Error(`服务未能在端口 ${port} 启动`);
}

export function stopServer(server) {
  if (!server) return;
  try { server.child.kill(); } catch { }
}

/** 启动 Python 版服务器（server.py；password 传入即启用登录），返回同款句柄 */
export async function startPythonServer({ port = 8847, password = null } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'wb-pysrv-'));
  const child = spawn(
    PYTHON,
    [path.join(ROOT, 'deploy', 'server-mode', 'server.py'),
     '--dir', dir, '--port', String(port), '--web', ROOT],
    {
      cwd: ROOT, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, ...(password ? { GZT_PASSWORD: password } : {}) },
    }
  );
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      const r = await httpFetch(`${base}/api/meta`);
      if (r.status === 200) return { child, base, dir, port };
    } catch { /* 还没起来 */ }
    await delay(150);
  }
  try { child.kill(); } catch { }
  throw new Error(`Python 服务未能在端口 ${port} 启动`);
}

/** 等一小会儿，让服务端的文件写入落盘 */
export const wait = (ms = 400) => delay(ms);

/** 用 Edge 无头模式加载页面，返回渲染完成后的 DOM */
export async function dumpDom(url, budgetMs = 3000) {
  const profile = mkdtempSync(path.join(tmpdir(), 'wb-edge-'));
  try {
    return await new Promise((resolve, reject) => {
      const p = spawn(EDGE, [
        '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        '--disable-extensions', `--user-data-dir=${profile}`,
        '--dump-dom', `--virtual-time-budget=${budgetMs}`, url,
      ], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
      let out = '';
      p.stdout.on('data', d => { out += d.toString('utf8'); });
      p.on('error', reject);
      p.on('close', () => resolve(out));
      setTimeout(() => { try { p.kill(); } catch { } }, budgetMs + 8000);
    });
  } finally {
    try { rmSync(profile, { recursive: true, force: true }); } catch { }
  }
}

/** 从测试页 DOM 里取出 RESULT 并解析 */
export function extractResult(dom) {
  const m = dom.match(/RESULT:([\s\S]*?)<\/pre>/);
  if (!m) {
    const e = dom.match(/ERROR:([\s\S]*?)<\/pre>/);
    throw new Error('测试页没有返回结果' + (e ? '：' + e[1].slice(0, 1200) : '（DOM 尾部：' + dom.slice(-400) + '）'));
  }
  const text = m[1]
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return JSON.parse(text);
}

/** 在页面里跑一段脚本（通过 data URL 引导，避免额外测试页文件） */
export async function runInPage(url, script, budgetMs = 4000) {
  const html = `<!doctype html><meta charset="utf-8"><pre id="out">pending</pre>
<script type="module">
try {
  const base = ${JSON.stringify(url)};
  const res = await (${script})(base);
  document.getElementById('out').textContent = 'RESULT:' + JSON.stringify(res);
} catch (e) {
  document.getElementById('out').textContent = 'ERROR:' + (e && e.message || e);
}
</script>`;
  const fs = await import('node:fs');
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'wb-page-')), 'p.html');
  fs.writeFileSync(file, html, 'utf8');
  const out = await dumpDom('file:///' + file.replace(/\\/g, '/'), budgetMs);
  const m = out.match(/(RESULT|ERROR):([\s\S]*?)<\/pre>/);
  if (!m) return { kind: 'ERROR', payload: 'no result', dom: out.slice(-500) };
  let payload;
  try { payload = JSON.parse(m[2]); } catch { payload = m[2]; }
  return { kind: m[1], payload };
}
