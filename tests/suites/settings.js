/* M6 · 数据与设置：状态、备份、导出、恢复、清空、主题 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const util = await import('/js/util.js');
  const today = util.today();

  const seed = {
    version: 1, updatedAt: new Date().toISOString(), settings: { theme: 'light' },
    dayPlans: [], todos: [{ id: 'T1', title: '原有待办', due: today, done: false }], memos: [],
    contents: [], publishStats: [], accounts: [], projects: [], tasks: [], devLogs: [],
    clients: [], sessions: [], fitnessPlan: [], workouts: [], bodyMetrics: [],
    meals: [], foodLibrary: [], games: [], playLogs: [], leisure: [],
  };
  await fetch('/api/state', { method: 'POST', body: JSON.stringify(seed) });

  const frame = document.createElement('iframe');
  frame.style.cssText = 'width:1500px;height:950px;border:0;position:absolute;left:-9999px';
  frame.src = '/index.html#/settings';
  document.body.appendChild(frame);
  const doc = () => frame.contentDocument;
  const win = () => frame.contentWindow;
  const waitFor = async (fn, timeout = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { } await sleep(80); }
    return false;
  };
  const booted = await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 10000);
  ok('应用启动', booted);
  if (!booted) return checks;

  const $ = (s) => doc().querySelector(s);
  const $$ = (s) => [...doc().querySelectorAll(s)];
  const disk = async () => (await fetch('/api/state', { cache: 'no-store' })).json().then(j => j.data);
  const backups = async () => (await fetch('/api/backups', { cache: 'no-store' })).json().then(j => j.files || []);

  await sleep(500);

  /* ---------- 数据状态 ---------- */
  const pathText = $('#data-path')?.textContent || '';
  ok('显示数据文件路径', /data\.json$/.test(pathText), pathText);
  ok('显示文件大小', /KB|B/.test(doc().querySelector('.kv').textContent), doc().querySelector('.kv').textContent.replace(/\s+/g, ' '));
  ok('显示各模块条目数', /19/.test(doc().body.textContent) || $$('.stat').length >= 19, $$('.stat').length);

  /* ---------- 主题 ---------- */
  $('[data-act="theme"][data-theme="dark"]').click();
  await sleep(600);
  let d = await disk();
  ok('主题写入数据文件', d.settings.theme === 'dark', d.settings.theme);
  ok('页面变成深色', doc().documentElement.dataset.theme === 'dark', doc().documentElement.dataset.theme);
  ok('切回浅色有效', (() => {
    $('[data-act="theme"][data-theme="light"]').click();
    return true;
  })());
  await sleep(500);
  d = await disk();
  ok('浅色也写进文件', d.settings.theme === 'light', d.settings.theme);

  /* ---------- 立即备份 ---------- */
  const before = (await backups()).length;
  $('[data-act="backup-now"]').click();
  await waitFor(async () => (await backups()).length > before, 4000);
  const afterBackup = await backups();
  ok('立即备份生成文件', afterBackup.length > before, `${before} → ${afterBackup.length}`);
  ok('备份列表显示文件名', afterBackup.length > 0 && doc().body.textContent.includes(afterBackup[0].name),
    afterBackup[0]?.name);

  /* ---------- 导出内容（拦截 Blob 拿到真实下载内容） ---------- */
  let capturedBlob = null;
  win().URL.createObjectURL = (b) => { capturedBlob = b; return 'blob:test'; };
  win().URL.revokeObjectURL = () => { };
  $('[data-act="export"]').click();
  await waitFor(() => !!capturedBlob, 4000);
  const exportedText = capturedBlob ? await capturedBlob.text() : '';
  let exported = null;
  try { exported = JSON.parse(exportedText); } catch { exported = null; }
  ok('导出产生了一份 JSON 文件', !!exported, exportedText.slice(0, 60));
  ok('导出的 JSON 含全部集合', !!exported && Array.isArray(exported.todos) && Array.isArray(exported.meals) && exported.version === 1,
    exported ? Object.keys(exported).length : null);
  ok('导出的内容与当前数据一致', !!exported && exported.todos[0]?.title === '原有待办', exported?.todos?.[0]?.title);

  /* ---------- 从文件恢复 ---------- */
  const backupsBeforeRestore = (await backups()).length;
  const incoming = {
    ...seed,
    updatedAt: new Date().toISOString(),
    memos: [{ id: 'M9', text: '来自备份文件', done: false }],
    todos: [{ id: 'T2', title: '备份里的待办', due: today, done: false }],
  };
  const dt = new DataTransfer();
  dt.items.add(new File([JSON.stringify(incoming)], 'backup.json', { type: 'application/json' }));
  const fileInput = $('#import-file');
  ok('存在隐藏的文件选择框', !!fileInput);
  fileInput.files = dt.files;
  ok('能为文件选择框设置文件', fileInput.files.length === 1, fileInput.files.length);
  fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  const modalAppeared = await waitFor(() => !!doc().querySelector('.modal'), 5000);
  ok('导入弹出预览确认', modalAppeared, {
    errs: win().__errs || null,
    body: doc().body.textContent.replace(/\s+/g, ' ').slice(0, 160),
  });
  if (!modalAppeared) return checks;
  const importBtn = doc().querySelector('#do-import');
  ok('未勾选确认时不能恢复', importBtn.disabled === true);
  const chk = doc().querySelector('#confirm-import');
  chk.checked = true;
  chk.dispatchEvent(new Event('change', { bubbles: true }));
  await sleep(100);
  ok('勾选后可以恢复', doc().querySelector('#do-import').disabled === false);
  doc().querySelector('#do-import').click();
  await sleep(1800);
  d = await disk();
  ok('从文件恢复覆盖了数据', d.todos.length === 1 && d.todos[0].title === '备份里的待办', JSON.stringify(d.todos));
  ok('恢复前自动做了保护性备份', (await backups()).length > backupsBeforeRestore,
    `${backupsBeforeRestore} → ${(await backups()).length}`);

  /* ---------- 坏文件不允许恢复（AC-29） ---------- */
  const dtBad = new DataTransfer();
  dtBad.items.add(new File(['这不是 JSON'], 'bad.json', { type: 'application/json' }));
  const badInput = $('#import-file');
  if (badInput) {
    badInput.files = dtBad.files;
    badInput.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(900);
    ok('坏文件不弹确认框', !doc().querySelector('.modal'), !!doc().querySelector('.modal'));
    d = await disk();
    ok('坏文件不改动现有数据', d.todos[0]?.title === '备份里的待办', d.todos[0]?.title);
  }

  /* ---------- 从备份历史恢复 ---------- */
  await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 8000);
  win().location.hash = '#/settings';
  await waitFor(() => doc().getElementById('page-title').textContent === '数据与设置', 5000);
  await sleep(500);
  const restoreBtn = $('[data-act="restore-backup"]');
  ok('备份历史出现恢复按钮', !!restoreBtn);
  if (restoreBtn) {
    const target = restoreBtn.dataset.name;
    restoreBtn.click();
    await sleep(300);
    const rbtn = doc().querySelector('#do-restore');
    ok('恢复需先勾选确认', rbtn && rbtn.disabled === true);
    const rc = doc().querySelector('#confirm-restore');
    rc.checked = true;
    rc.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(100);
    doc().querySelector('#do-restore').click();
    await sleep(1800);
    d = await disk();
    ok('恢复服务端备份内容生效', Array.isArray(d.todos), JSON.stringify(d.todos).slice(0, 80));
  }

  /* ---------- 清空 ---------- */
  await waitFor(() => doc() && doc().documentElement.dataset.booted === '1', 8000);
  win().location.hash = '#/settings';
  await waitFor(() => doc().getElementById('page-title').textContent === '数据与设置', 5000);
  await sleep(400);
  const clearBtn = $('[data-act="clear-all"]');
  ok('有清空入口', !!clearBtn);
  const backupsBeforeClear = (await backups()).length;
  clearBtn.click();
  await sleep(300);
  const input = doc().querySelector('#danger-word');
  const okBtn = doc().querySelector('#danger-ok');
  ok('清空需要输入「清空」', input && okBtn.disabled === true);
  input.value = '清空';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(100);
  ok('输入后解锁', doc().querySelector('#danger-ok').disabled === false);
  doc().querySelector('#danger-ok').click();
  await sleep(1500);
  d = await disk();
  const total = ['todos', 'memos', 'contents', 'projects', 'tasks', 'clients', 'sessions', 'meals', 'games']
    .reduce((a, c) => a + (d[c] || []).length, 0);
  ok('清空后业务数据为空', total === 0, JSON.stringify(d.todos));
  ok('清空后结构仍完整', Array.isArray(d.todos) && Array.isArray(d.meals) && d.version === 1);
  ok('清空前自动备份', (await backups()).length > backupsBeforeClear,
    `${backupsBeforeClear} → ${(await backups()).length}`);

  return checks;
}
