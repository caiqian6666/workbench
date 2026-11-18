import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8791 }); });
after(() => stopServer(S));

describe('M2 · 组件库（真实浏览器）', () => {

  test('抽屉/弹窗/确认/toast/日期选择/行内编辑全部可用', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=ui`, 20000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 30, '检查项太少：' + checks.length);
  });
});
