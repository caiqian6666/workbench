import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8794 }); });
after(() => stopServer(S));

describe('M5 · 生活三模块（真实浏览器）', () => {

  test('健身/饮食/游戏娱乐的记录、统计、联动都正确', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=life`, 45000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 30, '检查项太少：' + checks.length);
  });
});
