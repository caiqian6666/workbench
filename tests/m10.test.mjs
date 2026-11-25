import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8840 }); });
after(() => stopServer(S));

const runSuite = async (name, minChecks) => {
  const dom = await dumpDom(`${S.base}/tests/browser.html?suite=${name}`, 30000);
  const checks = extractResult(dom);
  const failed = checks.filter(c => !c.ok);
  assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
  assert.ok(checks.length >= minChecks, '检查项太少：' + checks.length);
};

describe('M10 · 环形枢纽与主题切换', () => {
  test('顶部导航可以切换深浅色，并写入数据', async () => {
    await runSuite('theme', 9);
  });

  test('首页环形枢纽：8 个板块环绕、主圆完成率、悬停让位、点击跳转', async () => {
    await runSuite('hub', 18);
  });

  test('背景氛围层：星空 / 粒子 / 网格 / 噪点，随主题降透明', async () => {
    await runSuite('ambient', 11);
  });

  test('响应式：窄屏环形退化为卡片列表，导航收起文字', async () => {
    await runSuite('responsive', 9);
  });
});
