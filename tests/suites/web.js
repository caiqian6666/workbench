/* 网页版（静态托管、无 /api）的浏览器检查：
   1. 没有服务端接口时自动进入 local 模式
   2. 数据写进 localStorage，刷新后还在
   3. 设置页切换成"浏览器存储"的说法，没有服务端才有的按钮
   4. 导出能拿到完整 JSON */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  try { localStorage.clear(); } catch { }

  const fr = document.createElement('iframe');
  fr.style.cssText = 'width:1300px;height:860px;border:0';
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const w = () => fr.contentWindow;
  const wait = async (fn, timeout = 10000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(80); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('网页版能启动', booted);
  if (!booted) return checks;

  const wb = w().__wb;
  ok('自动识别为 local 模式', wb && wb.mode === 'local', wb && wb.mode);
  ok('没有走服务端接口', !wb || wb.store.apiBase === '');

  const key = 'workbench.state.v1';
  ok('首次启动就把空结构写进浏览器', !!localStorage.getItem(key));
  const first = JSON.parse(localStorage.getItem(key) || '{}');
  ok('写入的结构有 19 个集合', Object.keys(first).filter(k => Array.isArray(first[k])).length === 19,
    Object.keys(first).filter(k => Array.isArray(first[k])).length);

  /* 写一条备忘 */
  const input = d().querySelector('#memo-input');
  ok('首页有备忘输入框', !!input);
  input.value = '网页版持久化测试';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(800);
  const saved = JSON.parse(localStorage.getItem(key) || '{}');
  ok('备忘写进 localStorage', (saved.memos || []).some(m => m.text === '网页版持久化测试'),
    (saved.memos || []).length);

  /* 刷新后还在 */
  fr.src = '/index.html?v=2#/home';
  await sleep(500);
  const booted2 = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('刷新后能重新启动', booted2);
  ok('刷新后备忘还在', d().body.textContent.includes('网页版持久化测试'));

  /* 设置页的网页版形态 */
  w().location.hash = '#/settings';
  await wait(() => d().getElementById('page-title')?.textContent === '数据与设置', 5000);
  await sleep(400);
  const txt = d().body.textContent.replace(/\s+/g, ' ');
  ok('设置页说明数据在浏览器里', /浏览器/.test(txt) && /localStorage|本地存储/.test(txt), txt.slice(0, 120));
  ok('网页版没有"立即备份"按钮', !d().querySelector('[data-act="backup-now"]'));
  ok('网页版没有"打开数据文件夹"', !d().querySelector('[data-act="open-folder"]'));
  ok('网页版保留导出与导入', !!d().querySelector('[data-act="export"]') && !!d().querySelector('[data-act="import"]'));

  /* 导出内容完整 */
  let blob = null;
  w().URL.createObjectURL = (b) => { blob = b; return 'blob:test'; };
  w().URL.revokeObjectURL = () => { };
  d().querySelector('[data-act="export"]').click();
  await wait(() => !!blob, 4000);
  const text = blob ? await blob.text() : '';
  let exported = null;
  try { exported = JSON.parse(text); } catch { exported = null; }
  ok('导出的 JSON 可解析', !!exported, text.slice(0, 40));
  ok('导出的内容包含刚才的备忘',
    !!exported && (exported.memos || []).some(m => m.text === '网页版持久化测试'));

  return checks;
}
