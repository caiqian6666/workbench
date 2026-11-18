/* M2 · 组件库检查（抽屉 / 弹窗 / 确认 / toast / 日期选择 / 行内编辑） */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const q = (s, r = document) => r.querySelector(s);

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const ui = await import('/js/ui.js?v=' + Date.now());

  /* ---------- 1. toast + 撤销 ---------- */
  let undone = false;
  ui.toast('已删除「测试项」', { action: { label: '撤销', run: () => { undone = true; } } });
  const t = q('.toast');
  ok('toast 出现', !!t, t && t.textContent);
  ok('toast 带撤销按钮', !!t && !!t.querySelector('.toast-act'));
  t.querySelector('.toast-act').click();
  await sleep(30);
  ok('点撤销回调被执行', undone);
  ok('撤销后 toast 消失', !q('.toast'));

  /* ---------- 2. 抽屉：渲染、保存、关闭 ---------- */
  let got = null;
  ui.openDrawer({
    title: '测试抽屉',
    fields: [
      { name: 'title', label: '标题', required: true },
      { name: 'note', label: '备注', type: 'textarea' },
      { name: 'kind', label: '类型', type: 'select', options: [{ value: 'a', label: '甲' }, { value: 'b', label: '乙' }] },
      { name: 'num', label: '数量', type: 'number' },
    ],
    values: { kind: 'b', num: 3 },
    onSave: (v) => { got = v; },
  });
  const drawer = q('.drawer');
  ok('抽屉打开', !!drawer);
  ok('抽屉字段齐全', drawer && drawer.querySelectorAll('.field').length >= 4,
    drawer && drawer.querySelectorAll('.field').length);
  ok('select 回填默认值', drawer && q('[name="kind"]', drawer).value === 'b');
  ok('number 回填默认值', drawer && q('[name="num"]', drawer).value === '3');

  q('[name="title"]', drawer).value = '写一条';
  q('[name="note"]', drawer).value = '备注内容';
  q('[name="num"]', drawer).value = '7';
  q('[data-x="save"]', drawer).click();
  await sleep(60);
  ok('保存回调拿到表单值', got && got.title === '写一条' && got.note === '备注内容' && got.num === 7, got);
  ok('保存后抽屉关闭', !q('.drawer'), !!q('.drawer'));

  /* ---------- 3. 必填拦截 ---------- */
  let called = false;
  ui.openDrawer({ title: '必填测试', fields: [{ name: 'a', label: '必填项', required: true }], onSave: () => { called = true; } });
  const d2 = q('.drawer');
  q('[data-x="save"]', d2).click();
  await sleep(40);
  ok('必填为空时不保存', called === false);
  ok('必填为空时显示错误', !q('.drawer-err', d2).hidden && /必填项/.test(q('.drawer-err', d2).textContent));
  ok('必填为空时抽屉不关', !!q('.drawer'));

  /* ---------- 4. validate 拦截 ---------- */
  let vCalled = false;
  q('[name="a"]', d2).value = 'x';
  q('[data-x="save"]', d2).click();
  await sleep(40);
  // 没有 validate，应该保存成功
  ok('填好后可以保存', called === true);
  ok('保存后关闭', !q('.drawer'));

  ui.openDrawer({ title: '校验测试', fields: [{ name: 'n', label: '数字' }], validate: (v) => (v.n === 'abc' ? '不能是 abc' : null), onSave: () => { vCalled = true; } });
  const d3 = q('.drawer');
  q('[name="n"]', d3).value = 'abc';
  q('[data-x="save"]', d3).click();
  await sleep(40);
  ok('validate 拦截保存', vCalled === false);
  ok('validate 错误显示', /不能是 abc/.test(q('.drawer-err', d3).textContent));
  q('[name="n"]', d3).value = '123';
  q('[data-x="save"]', d3).click();
  await sleep(40);
  ok('改正后能保存', vCalled === true);

  /* ---------- 5. Esc 关闭 ---------- */
  ui.openDrawer({ title: 'Esc 测试', fields: [{ name: 'a', label: 'A' }], onSave: () => { } });
  ok('Esc 前抽屉存在', !!q('.drawer'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(60);
  ok('Esc 关闭抽屉', !q('.drawer'), !!q('.drawer'));

  /* ---------- 6. 日期字段与日历 ---------- */
  const util = await import('/js/util.js');
  let dateVals = null;
  ui.openDrawer({
    title: '日期测试',
    fields: [{ name: 'd', label: '日期', type: 'date' }],
    onSave: (v) => { dateVals = v; },
  });
  const d4 = q('.drawer');
  const dateInput = q('.date-input', d4);
  ok('日期字段渲染成只读输入', dateInput && dateInput.readOnly);
  dateInput.click();
  await sleep(50);
  ok('点击后弹出小日历', !!q('.cal-pop'));
  q('.cal-pop [data-quick="1"]').click();
  await sleep(50);
  ok('选「明天」后填入日期', dateInput.dataset.val === util.addDays(util.today(), 1), dateInput.dataset.val);
  ok('选完日历关闭', !q('.cal-pop'));
  ok('日期显示为中文', /月\d+日/.test(dateInput.value), dateInput.value);

  // 清除
  dateInput.click();
  await sleep(40);
  q('.cal-pop [data-quick="clear"]').click();
  await sleep(40);
  ok('可以清除日期', dateInput.dataset.val === '' && dateInput.value === '');

  // 选一个具体日期
  dateInput.click();
  await sleep(40);
  const cell = q('.cal-pop .cal-mini:not(.mute)');
  const cellDate = cell.dataset.date;
  cell.click();
  await sleep(40);
  ok('点具体日期生效', dateInput.dataset.val === cellDate, dateInput.dataset.val + ' vs ' + cellDate);

  q('[data-x="save"]', q('.drawer')).click();
  await sleep(50);
  ok('日期值随表单提交', dateVals && dateVals.d === cellDate, dateVals && dateVals.d);

  /* ---------- 7. tags 多选 ---------- */
  let tagsOut = null;
  ui.openDrawer({
    title: '标签测试',
    fields: [{ name: 'plats', label: '平台', type: 'tags', options: ['抖音', 'B站', '小红书'] }],
    onSave: (v) => { tagsOut = v; },
  });
  const d5 = q('.drawer');
  const chips = d5.querySelectorAll('.chip-row .chip');
  ok('tags 渲染三个选项', chips.length === 3);
  chips[0].click(); chips[1].click();
  q('[data-x="save"]', d5).click();
  await sleep(50);
  ok('多选结果正确', tagsOut && Array.isArray(tagsOut.plats) && tagsOut.plats.join(',') === '抖音,B站', tagsOut && tagsOut.plats);

  /* ---------- 8. 弹窗 ---------- */
  let clicked = false;
  ui.openModal({ title: '弹窗', body: '<p id="mb">内容</p>', actions: [{ label: '好了', kind: 'primary', run: () => { clicked = true; } }] });
  ok('弹窗打开', !!q('.modal'));
  ok('弹窗内容正确', q('#mb') && q('#mb').textContent === '内容');
  q('.modal-ft .btn').click();
  await sleep(40);
  ok('弹窗按钮回调', clicked);
  ok('弹窗关闭', !q('.modal'));

  /* ---------- 9. 危险确认 ---------- */
  const p = ui.confirmDanger({ title: '清空', text: '会删除全部数据', expectWord: '清空', okText: '确认清空' });
  await sleep(40);
  const okBtn = q('#danger-ok');
  ok('确认按钮默认禁用', okBtn.disabled === true);
  q('#danger-word').value = '不对';
  q('#danger-word').dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(20);
  ok('输入不匹配仍禁用', okBtn.disabled === true);
  q('#danger-word').value = '清空';
  q('#danger-word').dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(20);
  ok('输入匹配后解锁', okBtn.disabled === false);
  okBtn.click();
  const confirmed = await p;
  await sleep(30);
  ok('确认返回 true', confirmed === true);
  ok('确认后弹窗关闭', !q('.modal'));

  /* ---------- 10. 行内编辑 ---------- */
  let committed = null;
  const inp = ui.inlineInput({ value: '旧值', onCommit: (v) => { committed = v; } });
  document.body.appendChild(inp);
  inp.value = '新值';
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await sleep(30);
  ok('回车提交行内编辑', committed === '新值', committed);
  inp.remove();

  let cancelled = null;
  const inp2 = ui.inlineInput({ value: '原文', onCommit: () => { }, onCancel: () => { cancelled = true; } });
  document.body.appendChild(inp2);
  inp2.value = '改了';
  inp2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(30);
  ok('Esc 放弃行内修改', cancelled === true);

  /* ---------- 11. 小组件 ---------- */
  ok('starsHtml 渲染 5 星', (ui.starsHtml(3).match(/data-star/g) || []).length === 5);
  ok('emptyHtml 有行动按钮', /data-act="add"/.test(ui.emptyHtml('空', { action: { label: '新建', act: 'add' } })));
  ok('segHtml 高亮当前项', /class="on" data-seg="b"/.test(ui.segHtml(['a', 'b'], 'b')));
  ok('progressHtml 计算百分比', /width:50%/.test(ui.progressHtml(1, 2)));

  return checks;
}
