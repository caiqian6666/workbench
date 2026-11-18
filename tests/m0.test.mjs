import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, stopServer, wait, dumpDom, EDGE, httpFetch as fetch } from './helpers.mjs';

const PORT = 8788;
let S;

before(async () => { S = await startServer({ port: PORT }); });
after(() => stopServer(S));

describe('M0 · 本地服务', () => {

  test('首页返回 200 且是 HTML', async () => {
    const r = await fetch(`${S.base}/`);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    const t = await r.text();
    assert.match(t, /工作台/);
    assert.match(t, /js\/app\.js/);
  });

  test('静态资源 MIME 正确', async () => {
    const css = await fetch(`${S.base}/css/app.css`);
    assert.equal(css.status, 200);
    assert.match(css.headers.get('content-type'), /text\/css/);
    const js = await fetch(`${S.base}/js/app.js`);
    assert.equal(js.status, 200);
    assert.match(js.headers.get('content-type'), /javascript/);
  });

  test('不存在 的文件返回 404', async () => {
    const r = await fetch(`${S.base}/no-such-file.js`);
    assert.equal(r.status, 404);
  });

  test('路径穿越被拒绝', async () => {
    // 用原始 socket 发，避免 fetch 在客户端就把 .. 规范化掉
    const net = await import('node:net');
    const status = await new Promise((resolve, reject) => {
      const sock = net.connect(S.port, '127.0.0.1', () => {
        sock.write('GET /../serve.ps1 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
      });
      let buf = '';
      sock.on('data', d => { buf += d.toString('utf8'); });
      sock.on('end', () => resolve(buf.split('\r\n')[0]));
      sock.on('error', reject);
      setTimeout(() => { sock.destroy(); resolve(buf.split('\r\n')[0] || 'timeout'); }, 3000);
    });
    assert.match(status, /404/);
  });

  test('没有数据文件时 GET /api/state 返回空数据', async () => {
    const r = await fetch(`${S.base}/api/state`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.data, null);
    assert.equal(j.brokenBackup, null);
  });

  test('POST /api/state 写入成功并可读回', async () => {
    const payload = { version: 1, hello: '世界', list: [1, 2, 3] };
    const r = await fetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify(payload) });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);

    const back = await (await fetch(`${S.base}/api/state`)).json();
    assert.equal(back.data.hello, '世界');
    assert.deepEqual(back.data.list, [1, 2, 3]);

    // 落盘文件是 UTF-8 中文而不是乱码
    const raw = fs.readFileSync(path.join(S.dir, 'data.json'), 'utf8');
    assert.match(raw, /世界/);
    assert.ok(!raw.includes('\uFFFD'), '文件中出现乱码');
  });

  test('写入是非原子的可见风险：不产生 .tmp 残留', async () => {
    await wait(200);
    const files = fs.readdirSync(S.dir);
    assert.ok(!files.includes('data.json.tmp'), '残留了 tmp 文件');
  });

  test('非法 JSON 被拒绝且不破坏现有数据', async () => {
    const before = fs.readFileSync(path.join(S.dir, 'data.json'), 'utf8');
    const r = await fetch(`${S.base}/api/state`, { method: 'POST', body: '{坏的' });
    assert.equal(r.status, 400);
    const after = fs.readFileSync(path.join(S.dir, 'data.json'), 'utf8');
    assert.equal(after, before);
  });

  test('数据文件损坏时改名留证并返回空数据', async () => {
    fs.writeFileSync(path.join(S.dir, 'data.json'), '{坏的', 'utf8');
    const j = await (await fetch(`${S.base}/api/state`)).json();
    assert.equal(j.ok, true);
    assert.equal(j.data, null);
    assert.match(j.brokenBackup, /^data\.broken-.*\.json$/);

    const kept = fs.readFileSync(path.join(S.dir, j.brokenBackup), 'utf8');
    assert.equal(kept, '{坏的');
    assert.ok(!fs.existsSync(path.join(S.dir, 'data.json')));
  });

  test('立即备份生成文件并出现在列表里', async () => {
    await fetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify({ version: 1, x: 1 }) });
    const r = await fetch(`${S.base}/api/backup`, { method: 'POST' });
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.match(j.file, /^data-\d{8}-\d{6}(-\d+)?\.json$/);
    assert.ok(fs.existsSync(path.join(S.dir, 'backups', j.file)));

    const list = await (await fetch(`${S.base}/api/backups`)).json();
    assert.equal(list.ok, true);
    assert.ok(Array.isArray(list.files));
    assert.ok(list.files.some(f => f.name === j.file));
    assert.ok(list.files[0].time);
  });

  test('不支持的请求方法返回 405', async () => {
    const r = await fetch(`${S.base}/api/state`, { method: 'PUT', body: '{}' });
    assert.equal(r.status, 405);
  });

  test('数据文件只读时写入失败且原数据不受影响（AC-06）', async () => {
    const dataPath = path.join(S.dir, 'data.json');
    await fetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify({ version: 1, mark: 'before-readonly' }) });
    const before = fs.readFileSync(dataPath, 'utf8');
    fs.chmodSync(dataPath, 0o444);   // Windows 上等于只读属性
    try {
      const r = await fetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify({ version: 1, mark: 'after' }) });
      assert.equal(r.status, 500, '只读时应返回写入失败');
      const j = await r.json();
      assert.equal(j.ok, false);
      assert.match(j.error, /写入文件失败|拒绝|denied|ReadOnly|只读/i);
      assert.equal(fs.readFileSync(dataPath, 'utf8'), before, '只读时不应改动原文件');
      assert.ok(!fs.existsSync(dataPath + '.tmp'), '失败后不应留下临时文件');
    } finally {
      fs.chmodSync(dataPath, 0o666);
    }
    // 解除只读后可以正常写入
    const ok = await fetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify({ version: 1, mark: 'after' }) });
    assert.equal(ok.status, 200);
    assert.match(fs.readFileSync(dataPath, 'utf8'), /after/);
  });
});

describe('M0 · 页面外壳（真实浏览器）', () => {

  test('首页能渲染出 9 个导航入口', async () => {
    assert.ok(fs.existsSync(EDGE), '找不到 Edge，无法做浏览器测试');
    const dom = await dumpDom(`${S.base}/`, 2500);
    const navItems = dom.match(/class="nav-item/g) || [];
    assert.equal(navItems.length, 9, `导航项数量应为 9，实际 ${navItems.length}`);
    assert.match(dom, /data-booted="1"/, '应用脚本未执行完成');
    for (const label of ['首页总览', '今日计划', '自媒体', '开发工作', '咨询工作', '健身计划', '饮食计划', '游戏娱乐', '数据与设置']) {
      assert.ok(dom.includes(label), `导航缺少 ${label}`);
    }
    assert.match(dom, /data-theme="(light|dark)"/);
    assert.match(dom, /id="save-indicator"/);
  });

  test('直接访问 hash 路由也能渲染且导航高亮正确', async () => {
    const dom = await dumpDom(`${S.base}/#/dev`, 2500);
    assert.match(dom, /开发工作/);
    assert.match(dom, /class="nav-item on"[^>]*data-key="dev"|data-key="dev"[^>]*class="nav-item on"/);
  });
});
