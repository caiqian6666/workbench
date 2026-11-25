import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, stopServer, wait, dumpDom, httpFetch, extractResult } from './helpers.mjs';

const PORT = 8789;
let S;
let storeMod;
let util;

before(async () => {
  S = await startServer({ port: PORT });
  globalThis.fetch = httpFetch;                  // store 用全局 fetch，换成无 keep-alive 的实现
  storeMod = await import('../js/store.js');
  util = await import('../js/util.js');
  storeMod.store.apiBase = S.base;
});
after(() => stopServer(S));

describe('M1 · util 纯函数', () => {

  test('日期格式与今天是本地 YYYY-MM-DD', () => {
    const t = util.today();
    assert.match(t, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(t, util.ymd(new Date()));
    assert.equal(util.ymd(new Date(2026, 10, 17)), '2026-11-17');
  });

  test('addDays 跨月跨年正确', () => {
    assert.equal(util.addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(util.addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(util.addDays('2026-03-01', -1), '2026-02-28');
  });

  test('weekRange 从周一到周日', () => {
    // 2026-11-17 是周二
    const { start, end } = util.weekRange(new Date(2026, 10, 17));
    assert.equal(start, '2026-11-16');
    assert.equal(end, '2026-11-22');
    // 周日应落在同一周（周一为起点）
    const sun = util.weekRange(new Date(2026, 10, 22));
    assert.equal(sun.start, '2026-11-16');
  });

  test('中文日期与星期', () => {
    assert.equal(util.weekdayCN('2026-11-17'), '周二');
    assert.match(util.fmtCN('2026-11-17'), /11月17日/);
  });

  test('hoursText / minutesText', () => {
    assert.equal(util.hoursText(0), '0');
    assert.equal(util.hoursText(0.5), '30m');
    assert.equal(util.hoursText(1.5), '1h30m');
    assert.equal(util.hoursText(2), '2h');
    assert.equal(util.minutesText(45), '45 分钟');
    assert.match(util.minutesText(90), /1 小时 30 分/);
  });

  test('esc 转义防止 HTML 注入', () => {
    assert.equal(util.esc('<b>"x"&</b>'), '&lt;b&gt;&quot;x&quot;&amp;&lt;/b&gt;');
    assert.equal(util.esc(null), '');
  });

  test('uid 每次不同', () => {
    const a = util.uid(), b = util.uid();
    assert.notEqual(a, b);
    assert.ok(a.length > 8);
  });

  test('inRange 边界包含', () => {
    assert.equal(util.inRange('2026-11-16', '2026-11-16', '2026-11-22'), true);
    assert.equal(util.inRange('2026-11-22', '2026-11-16', '2026-11-22'), true);
    assert.equal(util.inRange('2026-11-23', '2026-11-16', '2026-11-22'), false);
  });
});

describe('M1 · store 数据层', () => {

  test('首次启动初始化 19 个集合并落盘', async () => {
    const { store, COLLECTIONS } = storeMod;
    await store.load();
    assert.equal(COLLECTIONS.length, 19);
    for (const c of COLLECTIONS) assert.ok(Array.isArray(store.state[c]), `${c} 不是数组`);
    assert.equal(store.state.settings.theme, 'dark');

    await wait(300);
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    assert.ok(disk.data, '首次启动应把空结构写入 data.json');
    assert.equal(disk.data.version, 1);
  });

  test('update 后 300ms 自动落盘', async () => {
    const { store } = storeMod;
    store.add('memos', { text: '第一条备忘', done: false });
    assert.equal(store.status, 'pending');
    await wait(900);
    assert.equal(store.status, 'saved');
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    assert.equal(disk.data.memos.length, 1);
    assert.equal(disk.data.memos[0].text, '第一条备忘');
    assert.ok(disk.data.memos[0].id, '应自动生成 id');
  });

  test('patch 修改指定条目', async () => {
    const { store } = storeMod;
    const id = store.list('memos')[0].id;
    store.patch('memos', id, { done: true });
    await store.flush();
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    assert.equal(disk.data.memos.find(m => m.id === id).done, true);
  });

  test('remove 返回的恢复函数能原样还原', async () => {
    const { store } = storeMod;
    const id = store.list('memos')[0].id;
    const restore = store.remove('memos', id);
    assert.equal(store.list('memos').length, 0);
    assert.equal(store.find('memos', id), null);
    restore();
    assert.equal(store.list('memos').length, 1);
    assert.equal(store.list('memos')[0].id, id);
    assert.equal(store.list('memos')[0].text, '第一条备忘');
    await store.flush();
  });

  test('19 个集合都能写入并读回', async () => {
    const { store, COLLECTIONS } = storeMod;
    store.update(s => {
      for (const c of COLLECTIONS) s[c].push({ id: `probe-${c}`, createdAt: '2026-11-17' });
    });
    await store.flush();
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    for (const c of COLLECTIONS) {
      const item = disk.data[c].find(x => x.id === `probe-${c}`);
      assert.ok(item, `${c} 未写入`);
    }
  });

  test('主题设置写入文件并在重新加载后保留', async () => {
    const { store } = storeMod;
    store.update(s => { s.settings.theme = 'dark'; });
    await store.flush();
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    assert.equal(disk.data.settings.theme, 'dark');

    await store.load();
    assert.equal(store.state.settings.theme, 'dark');
  });

  test('服务不可用时状态变 error，恢复后重试可 saved', async () => {
    const { store } = storeMod;
    stopServer(S);                       // 杀掉服务，模拟文件写不进去
    await wait(400);

    store.update(s => { s.memos.push({ id: 'during-down', text: '断线时写的', createdAt: 'x' }); });
    await wait(1200);
    assert.equal(store.status, 'error', '服务挂了却没变成 error');
    assert.ok(store.error, '应记录错误原因');
    assert.ok(store.state.memos.some(m => m.id === 'during-down'), '失败时不能丢内存数据');

    S = await startServer({ port: PORT, dataDir: S.dir });   // 同一数据目录重启
    for (let i = 0; i < 12; i++) {
      await store.flush();
      if (store.status === 'saved') break;
      await wait(500);
    }
    assert.equal(store.status, 'saved');
    const disk = await (await httpFetch(`${S.base}/api/state`)).json();
    assert.ok(disk.data.memos.some(m => m.id === 'during-down'), '重试后应写入');
  });

  test('normalize 能补齐残缺数据', () => {
    const { normalize } = storeMod;
    const out = normalize({ version: 'bad', memos: 'not-array', settings: null });
    assert.equal(out.version, 1);
    assert.deepEqual(out.memos, []);
    assert.equal(out.settings.theme, 'dark');
    assert.equal(out.todos.length, 0);
  });

  test('数据文件损坏时客户端拿到 brokenBackup 标记', async () => {
    const { store } = storeMod;
    fs.writeFileSync(path.join(S.dir, 'data.json'), '{坏的', 'utf8');
    await store.load();
    assert.ok(store.brokenBackup, '应拿到损坏备份文件名');
    assert.match(store.brokenBackup, /^data\.broken-.*\.json$/);
    assert.equal(store.list('memos').length, 0, '应以空数据启动');
  });
});

describe('M1 · 浏览器里的外壳与保存指示灯', () => {

  test('iframe 加载真实 index.html：导航、主题、保存灯、路由都正常', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=boot`, 20000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 10, '检查项太少：' + checks.length);
  });
});
