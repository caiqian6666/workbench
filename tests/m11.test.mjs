import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8845 }); });
after(() => stopServer(S));

const runSuite = async (name, minChecks) => {
  const dom = await dumpDom(`${S.base}/tests/browser.html?suite=${name}`, 30000);
  const checks = extractResult(dom);
  const failed = checks.filter(c => !c.ok);
  assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
  assert.ok(checks.length >= minChecks, '检查项太少：' + checks.length);
};

describe('M11 · 桌面宠物', () => {
  test('拖动 / 停靠 / 说话 / 显隐都正常', async () => {
    await runSuite('pet', 14);
  });
});
