import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8792 }); });
after(() => stopServer(S));

describe('M3 · 首页 + 今日计划（真实浏览器）', () => {

  test('首页摘要、勾选、备忘、待办池引用关系、复盘、撤销全部正确', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=home-plan`, 40000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 35, '检查项太少：' + checks.length);
  });
});
