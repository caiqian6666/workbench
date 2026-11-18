import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8795 }); });
after(() => stopServer(S));

describe('M6 · 数据与设置（真实浏览器）', () => {

  test('备份、导出、两种恢复、清空、主题全部正确', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=settings`, 50000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 25, '检查项太少：' + checks.length);
  });
});
