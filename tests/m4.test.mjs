import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8793 }); });
after(() => stopServer(S));

describe('M4 · 工作三模块（真实浏览器）', () => {

  test('开发/咨询/自媒体的增删改、拖拽、统计都正确', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=work`, 45000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 30, '检查项太少：' + checks.length);
  });
});
