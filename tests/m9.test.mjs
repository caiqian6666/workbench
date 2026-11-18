import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { dumpDom, extractResult, ROOT, EDGE } from './helpers.mjs';

const PORT = 8810;
let server;
let distDir;

function mime(p) {
  switch (path.extname(p).toLowerCase()) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.json': return 'application/json; charset=utf-8';
    case '.webmanifest': return 'application/manifest+json; charset=utf-8';
    case '.png': return 'image/png';
    default: return 'application/octet-stream';
  }
}

function startStatic(dir, port) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent((req.url || '/').split('?')[0]);
    if (p === '/' || p === '') p = '/index.html';
    const full = path.join(dir, p);
    if (!full.startsWith(dir)) { res.writeHead(403); res.end('forbidden'); return; }
    fs.readFile(full, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('404'); return; }
      res.writeHead(200, { 'content-type': mime(full), 'cache-control': 'no-store' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => s.listen(port, '127.0.0.1', () => resolve(s)));
}

before(async () => {
  assert.ok(fs.existsSync(EDGE), '找不到 Edge');
  distDir = path.join(os.tmpdir(), 'wb-dist-' + Date.now());
  await new Promise((resolve, reject) => {
    const p = spawn('powershell.exe', [
      '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'tools', 'build-web.ps1'),
      '-Out', distDir,
    ], { cwd: ROOT, stdio: 'ignore', windowsHide: true });
    p.on('close', (c) => (c === 0 ? resolve() : reject(new Error('打包失败，退出码 ' + c))));
    p.on('error', reject);
  });
  server = await startStatic(distDir, PORT);
});

after(() => {
  try { server && server.close(); } catch { }
  try { fs.rmSync(distDir, { recursive: true, force: true }); } catch { }
});

describe('M9 · 网页版（纯静态，无服务端）', () => {

  test('打包产物齐全且没有服务端文件', () => {
    const files = [];
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) walk(p); else files.push(path.relative(distDir, p).replace(/\\/g, '/'));
      }
    };
    walk(distDir);
    for (const need of ['index.html', 'sw.js', 'manifest.webmanifest', 'css/app.css', 'js/app.js', 'js/persist.js', 'assets/icon-192.png', 'assets/icon-512.png']) {
      assert.ok(files.includes(need), '缺少 ' + need);
    }
    for (const forbidden of ['serve.ps1', 'serve.bat', 'tests/helpers.mjs', 'data.json']) {
      assert.ok(!files.includes(forbidden), '不该打包 ' + forbidden);
    }
    assert.ok(files.length >= 20, '文件太少：' + files.length);
  });

  test('静态托管下自动切到 local 模式并持久化到浏览器', async () => {
    // 把测试用的驱动页放进这次构建产物里（真实部署的 dist 不含 tests）
    fs.mkdirSync(path.join(distDir, 'tests', 'suites'), { recursive: true });
    fs.copyFileSync(path.join(ROOT, 'tests', 'browser.html'), path.join(distDir, 'tests', 'browser.html'));
    fs.copyFileSync(path.join(ROOT, 'tests', 'suites', 'web.js'), path.join(distDir, 'tests', 'suites', 'web.js'));

    const dom = await dumpDom(`http://127.0.0.1:${PORT}/tests/browser.html?suite=web`, 25000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 12, '检查项太少：' + checks.length);
  });
});
