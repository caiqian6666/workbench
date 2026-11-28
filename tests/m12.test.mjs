import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, dumpDom, extractResult } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8846 }); });
after(() => stopServer(S));

const runSuite = async (name, minChecks) => {
  const dom = await dumpDom(`${S.base}/tests/browser.html?suite=${name}`, 40000);
  const checks = extractResult(dom);
  const failed = checks.filter(c => !c.ok);
  assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
  assert.ok(checks.length >= minChecks, '检查项太少：' + checks.length);
};

describe('M12 · 大肥鱼素材', () => {
  test('十三段动画与静态兜底都能用', async () => {
    await runSuite('pet-assets', 36);
  });

  test('播放层与状态机（idle / poke / drag / wake / 表情包）', async () => {
    await runSuite('pet-anim', 22);
  });

  test('多实例 / 大小 / 设置页 / 旧数据迁移', async () => {
    await runSuite('pet-multi', 20);
  });

  test('兼容与省电（静态兜底 / 隐藏暂停 / 恢复播放）', async () => {
    await runSuite('pet-fallback', 9);
  });

  test('右键互动菜单（干饭 / 跳舞 / 写代码 / 敲桌面）', async () => {
    await runSuite('pet-actions', 14);
  });
});
