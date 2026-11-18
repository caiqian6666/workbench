import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8797 }); });
after(() => stopServer(S));

describe('M8 · 体验升级（真实浏览器）', () => {

  test('手动保存、板块切换动效、自媒体图表、删除客户都正确', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=extras`, 40000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 20, '检查项太少：' + checks.length);
  });
});
