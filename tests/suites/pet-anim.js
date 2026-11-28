/* 阶段 1 · 播放层 + 状态机
   验的是大肥鱼会「动」：DOM 里有 video、开机就是 idle 在播、点一下切 poke、
   poke 结束回 idle、拖动切 drag、松手回 idle；立绘那只（custom）仍是 <img>，没被牵连。

   无头环境的注意点：--virtual-time-budget 会把定时器瞬间烧完，所以
   「等一会儿」不能只靠 setTimeout 判断播放进度，得同时接受「没暂停 + 已有帧」这种证据。 */

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export async function run() {
  const checks = [];
  const ok = (name, cond, info = null) => checks.push({ name, ok: !!cond, info });

  const fr = document.createElement('iframe');
  fr.style.cssText = 'width:1400px;height:900px;border:0';
  fr.src = '/index.html#/home';
  document.body.appendChild(fr);
  const d = () => fr.contentDocument;
  const w = () => fr.contentWindow;
  const wait = async (fn, timeout = 12000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { if (await fn()) return true; } catch { /* 还没好 */ } await sleep(70); }
    return false;
  };

  const booted = await wait(() => d() && d().documentElement.dataset.booted === '1');
  ok('应用启动', booted);
  if (!booted) return checks;

  /* 大肥鱼在不在 */
  const feiyu = d().getElementById('pet-feiyu');
  ok('桌面上有大肥鱼', !!feiyu);
  if (!feiyu) return checks;

  ok('大肥鱼标着皮肤 feiyu', feiyu.dataset.skin === 'feiyu', feiyu.dataset.skin);

  const videos = [...feiyu.querySelectorAll('video')];
  ok('大肥鱼用 video 播放', videos.length >= 1, videos.length);
  ok('video 全部 muted', videos.every(v => v.muted), videos.map(v => v.muted));
  ok('video 全部 loop', videos.every(v => v.loop), videos.map(v => v.loop));
  ok('video 全部 playsinline', videos.every(v => v.playsInline), videos.map(v => v.playsInline));

  /* 开机就是 idle，而且在播
     说明：这里只验「播放器被真的启动了」（有 metadata、没暂停、src 对）。
     能不能解出画面由 m12 第一个用例（canvas 抓帧 + poster 透明通道）负责——
     无头模式带 --virtual-time-budget，媒体解码是真实时间，readyState>=2 在这里偶发不可靠。 */
  ok('初始状态是 idle', feiyu.dataset.state === 'idle', feiyu.dataset.state);
  /* 交叉淡入期间两层都带 .on，取最后一个（最新切过去的那层） */
  const active = () => {
    const ons = feiyu.querySelectorAll('.pet-video.on');
    return (ons.length ? ons[ons.length - 1] : null) || videos[0];
  };
  const playing = await wait(() => !active().paused || active().readyState >= 1, 12000);
  ok('idle 动画已开始（播放请求已发出 / 已就绪）', playing, { paused: active().paused, readyState: active().readyState });
  ok('idle 里放的是 idle.webm', /idle\.webm/.test(active().currentSrc), active().currentSrc.split('/').pop());

  /* 点一下 → poke（两套回应随机挑，都是合法源） */
  const r = feiyu.getBoundingClientRect();
  const cx = r.left + 40;
  const cy = r.top + 40;
  const POKE_SET = ['poke.webm', 'poke2.webm'];
  const clickOnce = (pid) => {
    feiyu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: cx, clientY: cy, button: 0, pointerId: pid }));
    feiyu.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx, clientY: cy, button: 0, pointerId: pid }));
  };
  clickOnce(11);
  await sleep(260);   // 等交叉淡入完成，旧层摘掉 .on，active() 才准
  ok('点一下切到 poke', feiyu.dataset.state === 'poke', feiyu.dataset.state);
  ok('poke 放的是回应片段之一', POKE_SET.some(f => active().currentSrc.endsWith(f)), active().currentSrc.split('/').pop());

  /* poke 那层被真的 play() 了（paused 一旦为 false 就代表播放请求已发出） */
  const pokeLayer = videos.find(v => POKE_SET.some(f => v.currentSrc.endsWith(f))) || null;
  const started = !!pokeLayer && !pokeLayer.paused;
  ok('poke 的播放已启动（没暂停）', started, { paused: pokeLayer && pokeLayer.paused, readyState: pokeLayer && pokeLayer.readyState });

  /* poke 播完回 idle（≤ 4s） */
  const backToIdle = await wait(() => feiyu.dataset.state === 'idle', 4500);
  ok('poke 之后自动回 idle', backToIdle, feiyu.dataset.state);

  /* 连点几次，出现的回应都属于允许的两套（不越界） */
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    clickOnce(30 + i);
    await sleep(280);
    const src = active().currentSrc.split('/').pop();
    seen.add(POKE_SET.some(f => src.endsWith(f)) ? 'ok' : src);
  }
  ok('连续点 5 次每次都是合法回应', seen.size === 1 && seen.has('ok'), [...seen]);
  await wait(() => feiyu.dataset.state === 'idle', 4500);

  /* 拖动 → drag */
  const p0 = feiyu.getBoundingClientRect();
  const mx = p0.left + 40;
  const my = p0.top + 40;
  feiyu.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: mx, clientY: my, button: 0, pointerId: 12 }));
  feiyu.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: mx + 120, clientY: my - 80, pointerId: 12 }));
  await sleep(280);
  ok('拖动中状态是 drag', feiyu.dataset.state === 'drag', feiyu.dataset.state);
  ok('drag 放的是 drag.webm', /drag\.webm/.test(active().currentSrc), active().currentSrc.split('/').pop());
  const moved = feiyu.getBoundingClientRect();
  ok('拖动真的动了', Math.abs(moved.left - p0.left) > 40 || Math.abs(moved.top - p0.top) > 40,
    { from: { left: Math.round(p0.left), top: Math.round(p0.top) }, to: { left: Math.round(moved.left), top: Math.round(moved.top) } });

  feiyu.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: mx + 120, clientY: my - 80, button: 0, pointerId: 12 }));
  await sleep(120);
  ok('松手回 idle', feiyu.dataset.state === 'idle', feiyu.dataset.state);

  /* 睡着的互动：点一下是先「起来」再回 idle */
  w().__wb.pet.debugSetPetState('feiyu', 'sleep');
  await sleep(80);
  ok('强制入睡成功', feiyu.dataset.state === 'sleep', feiyu.dataset.state);
  clickOnce(13);
  await sleep(280);
  ok('睡着被点会播 wake', feiyu.dataset.state === 'wake', feiyu.dataset.state);
  ok('wake 放的是 wake.webm', active().currentSrc.endsWith('wake.webm'), active().currentSrc.split('/').pop());
  const woken = await wait(() => feiyu.dataset.state === 'idle', 4500);
  ok('醒过来之后回 idle', woken, feiyu.dataset.state);

  /* 双击：抛一张表情包 */
  feiyu.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await sleep(60);
  const meme = feiyu.querySelector('.pet-meme');
  ok('双击抛出了表情包', !!meme, meme && meme.getAttribute('src'));
  ok('表情包来自 memes 目录', !!meme && /memes\//.test(meme.getAttribute('src') || ''), meme && meme.getAttribute('src'));

  /* 立绘那只不受影响 */
  const custom = d().getElementById('pet');
  ok('立绘那只还在', !!custom);
  ok('立绘那只仍然是 img', !!custom.querySelector('img') && custom.querySelectorAll('video').length === 0);
  ok('立绘那只的状态是 custom', custom.dataset.skin === 'custom', custom.dataset.skin);

  return checks;
}
