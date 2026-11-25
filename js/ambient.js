/* 工作台 · 氛围粒子层
   纯 Canvas，无第三方库。极低对比的粒子场 + 邻近细线，
   只做背景氛围，不抢主体信息；尊重 prefers-reduced-motion。 */

export function initAmbient() {
  const canvas = document.getElementById('ambient');
  if (!canvas || !canvas.getContext) return;

  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COUNT = 46;
  const LINK = 132;

  let w = 0;
  let h = 0;
  let dpr = 1;
  let raf = 0;
  let last = performance.now();
  const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  const dots = [];

  const isDark = () => document.documentElement.dataset.theme === 'dark';

  function seed() {
    dots.length = 0;
    for (let i = 0; i < COUNT; i++) {
      dots.push({
        x: Math.random(),
        y: Math.random(),
        z: 0.35 + Math.random() * 0.65,
        r: 0.6 + Math.random() * 1.3,
        vx: (Math.random() - 0.5) * 0.00016,
        vy: (Math.random() - 0.5) * 0.00016,
      });
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.clientWidth || window.innerWidth;
    h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function frame(now) {
    const dt = Math.min(now - last, 48);
    last = now;

    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;

    ctx.clearRect(0, 0, w, h);
    const dark = isDark();
    const dotColor = dark ? '232, 236, 243' : '24, 32, 54';
    const lineColor = dark ? '160, 178, 214' : '60, 76, 120';

    for (const d of dots) {
      d.x += d.vx * dt * d.z;
      d.y += d.vy * dt * d.z;
      if (d.x < -0.05) d.x = 1.05;
      if (d.x > 1.05) d.x = -0.05;
      if (d.y < -0.05) d.y = 1.05;
      if (d.y > 1.05) d.y = -0.05;
    }

    const px = (pointer.x - 0.5) * 26;
    const py = (pointer.y - 0.5) * 18;

    const pts = dots.map((d) => ({
      x: d.x * w + px * d.z,
      y: d.y * h + py * d.z,
      z: d.z,
    }));

    // 邻近细线
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x;
        const dy = pts[i].y - pts[j].y;
        const dist = Math.hypot(dx, dy);
        if (dist > LINK) continue;
        const a = (1 - dist / LINK) * 0.05 * Math.min(pts[i].z, pts[j].z);
        ctx.strokeStyle = `rgba(${lineColor}, ${a.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }
    }

    // 粒子
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const p = pts[i];
      const a = 0.1 + d.z * 0.22;
      ctx.fillStyle = `rgba(${dotColor}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, d.r * d.z, 0, Math.PI * 2);
      ctx.fill();
    }

    raf = requestAnimationFrame(frame);
  }

  function start() {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  function stop() {
    if (!raf) return;
    cancelAnimationFrame(raf);
    raf = 0;
  }

  seed();
  resize();
  start();

  window.addEventListener('resize', () => { resize(); }, { passive: true });
  window.addEventListener('pointermove', (e) => {
    pointer.tx = e.clientX / (window.innerWidth || 1);
    pointer.ty = e.clientY / (window.innerHeight || 1);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!reduce) start();
  });

  if (reduce) {
    stop();
    // 静态一帧：仍然有氛围，但不动
    frame(performance.now());
    cancelAnimationFrame(raf);
    raf = 0;
  }
}
