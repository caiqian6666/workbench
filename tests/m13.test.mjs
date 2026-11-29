import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startPythonServer, stopServer, dumpDom, extractResult, httpFetch } from './helpers.mjs';

const PASSWORD = 'm13-pass-123';

let S;
before(async () => { S = await startPythonServer({ port: 8847, password: PASSWORD }); });
after(() => stopServer(S));

describe('M13 · 登录（方案 A 单用户）', () => {
  test('接口层：会话 / 401 保护 / 登录 / 登出 / 静态公开', async () => {
    const meta = await httpFetch(`${S.base}/api/meta`);
    assert.equal(meta.status, 200, 'meta 应公开');

    const s0 = await httpFetch(`${S.base}/api/session`).then(r => r.json());
    assert.equal(s0.loginEnabled, true);
    assert.equal(s0.loggedIn, false);

    assert.equal((await httpFetch(`${S.base}/api/state`)).status, 401, '未登录读 state 应 401');

    const idx = await httpFetch(`${S.base}/index.html`);
    assert.equal(idx.status, 200, '静态文件应公开');
    assert.ok((await idx.text()).includes('pet-root'));

    const bad = await httpFetch(`${S.base}/api/login`, { method: 'POST', body: JSON.stringify({ password: 'wrong' }) });
    assert.equal(bad.status, 401, '错误密码应 401');

    const okRes = await httpFetch(`${S.base}/api/login`, { method: 'POST', body: JSON.stringify({ password: PASSWORD }) });
    assert.equal(okRes.status, 200, '正确密码应 200');
    const rawCookie = okRes.headers.get('set-cookie');
    const cookie = (Array.isArray(rawCookie) ? rawCookie[0] : String(rawCookie || '')).split(';')[0];
    assert.ok(cookie.startsWith('wb_session='), '应种下会话 Cookie');

    const s1 = await httpFetch(`${S.base}/api/session`, { headers: { cookie } }).then(r => r.json());
    assert.equal(s1.loggedIn, true, '带 Cookie 应已登录');

    assert.equal((await httpFetch(`${S.base}/api/state`, { headers: { cookie } })).status, 200);

    const sv = await httpFetch(`${S.base}/api/state`, {
      method: 'POST', headers: { cookie },
      body: JSON.stringify({ version: 1, settings: { theme: 'dark' } }),
    });
    assert.equal(sv.status, 200, '登录后保存应 200');

    assert.equal(
      (await httpFetch(`${S.base}/api/state`, { method: 'POST', body: JSON.stringify({ version: 1 }) })).status,
      401, '未登录保存应 401'
    );

    await httpFetch(`${S.base}/api/logout`, { method: 'POST', headers: { cookie } });
    assert.equal((await httpFetch(`${S.base}/api/state`, { headers: { cookie } })).status, 401, '登出后应 401');
  });

  test('浏览器 E2E：登录页 → 登录 → 使用 → 刷新免登录 → 退出', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=auth`, 45000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 11, '检查项太少：' + checks.length);
  });
});
