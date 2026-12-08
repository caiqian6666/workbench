/* 工作台 · 氛围层（纯 Canvas，无第三方库）
   蓝色粒子场 + 邻近细线 + 一个缓慢旋转的线框八面体。
   只做背景点缀：低透明度、不遮挡正文、页面隐藏时暂停。
   只使用 #3B82F6 一种颜色。 */

const BLUE = '59, 130, 246';

export function initAmbient() {
  const canvas = document.getElementById('ambient');
  if (!canvas || !canvas.getContext) return;

  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COUNT = 84;
  const LINK = 128;
  const STARS = 70;

  let w = 0;
  let h = 0;
  let dpr = 1;
  let raf = 0;
  let last = performance.now();
  let rotY = 0.6;
  let rotX = 0.32;

  const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  const dots = [];
  const stars = [];
  let themeFactor = 1;

  for (let i = 0; i < COUNT; i++) {
    dots.push({
      x: Math.random(),
      y: Math.random(),
      z: 0.35 + Math.random() * 0.65,
      // 大小不一：多数是小点，少数是大光点（平方分布，大的更稀有）
      r: 1.1 + Math.pow(Math.random(), 2) * 3.6,
      vx: (Math.random() - 0.5) * 0.00014,
      vy: (Math.random() - 0.5) * 0.00014,
    });
  }

  for (let i = 0; i < STARS; i++) {
    stars.push({
      x: Math.random(),
      y: Math.random() * 0.92,
      r: 0.35 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      speed: 0.00035 + Math.random() * 0.0006,
    });
  }

  // 八面体：6 顶点 / 12 棱
  const V = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];
  const E = [];
  for (let i = 0; i < 6; i++) {
    for (let j = i + 1; j < 6; j++) {
      if (V[i][0] === -V[j][0] && V[i][1] === -V[j][1] && V[i][2] === -V[j][2]) continue;
      E.push([i, j]);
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

  function project(p, cx, cy, scale) {
    const [x, y, z] = p;
    // 先绕 Y 再绕 X
    const cosY = Math.cos(rotY); const sinY = Math.sin(rotY);
    const x1 = x * cosY - z * sinY;
    const z1 = x * sinY + z * cosY;
    const cosX = Math.cos(rotX); const sinX = Math.sin(rotX);
    const y1 = y * cosX - z1 * sinX;
    const z2 = y * sinX + z1 * cosX;
    const persp = 2.6 / (2.6 + z2);
    return { x: cx + x1 * scale * persp, y: cy + y1 * scale * persp, z: z2 };
  }

  function drawWireframe(t) {
    const scale = Math.min(w, h) * 0.15;
    const cx = w * 0.79;
    const cy = h * 0.3;
    const pts = V.map((v) => project(v, cx, cy, scale));

    ctx.lineWidth = 1;
    for (const [a, b] of E) {
      const pa = pts[a];
      const pb = pts[b];
      const depth = (pa.z + pb.z) / 2;          // -1..1
      const alpha = (0.05 + (1 - (depth + 1) / 2) * 0.1) * themeFactor;
      ctx.strokeStyle = `rgba(${BLUE}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    for (const p of pts) {
      const alpha = (0.1 + (1 - (p.z + 1) / 2) * 0.16) * themeFactor;
      ctx.fillStyle = `rgba(${BLUE}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function render(dt, now = performance.now()) {
    ctx.clearRect(0, 0, w, h);
    const dark = document.documentElement.dataset.theme !== 'light';
    themeFactor = dark ? 1 : 0.45;
    const mode = dark ? 'dark' : 'light';
    if (canvas.dataset.mode !== mode) canvas.dataset.mode = mode;

    // 星空：细碎星点，缓慢闪烁
    for (const st of stars) {
      const twinkle = 0.55 + 0.45 * Math.sin(now * st.speed + st.phase);
      const a = (0.1 + twinkle * 0.32) * themeFactor;
      ctx.fillStyle = dark
        ? `rgba(255, 255, 255, ${a.toFixed(3)})`
        : `rgba(59, 130, 246, ${(a * 0.8).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    rotY += dt * 0.00006;
    rotX += dt * 0.000018;

    pointer.x += (pointer.tx - pointer.x) * 0.04;
    pointer.y += (pointer.ty - pointer.y) * 0.04;

    for (const d of dots) {
      d.x += d.vx * dt * d.z;
      d.y += d.vy * dt * d.z;
      if (d.x < -0.05) d.x = 1.05;
      if (d.x > 1.05) d.x = -0.05;
      if (d.y < -0.05) d.y = 1.05;
      if (d.y > 1.05) d.y = -0.05;
    }

    const px = (pointer.x - 0.5) * 22;
    const py = (pointer.y - 0.5) * 16;
    const pts = dots.map((d) => ({ x: d.x * w + px * d.z, y: d.y * h + py * d.z, z: d.z }));

    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x;
        const dy = pts[i].y - pts[j].y;
        const dist = Math.hypot(dx, dy);
        if (dist > LINK) continue;
        const a = (1 - dist / LINK) * 0.045 * Math.min(pts[i].z, pts[j].z) * themeFactor;
        ctx.strokeStyle = `rgba(${BLUE}, ${a.toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pts[i].x, pts[i].y);
        ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
      }
    }

    for (let i = 0; i < dots.length; i++) {
      const d = dots[i];
      const p = pts[i];
      const radius = d.r * d.z;
      const a = (0.1 + d.z * 0.16) * themeFactor;
      // 大粒子给一层极淡光晕，小的只有实心点
      if (radius > 1.8) {
        ctx.fillStyle = `rgba(${BLUE}, ${(a * 0.28).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius * 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = `rgba(${BLUE}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    drawWireframe();
  }

  function frame(now) {
    const dt = Math.min(now - last, 48);
    last = now;
    try {
      render(dt, now);
    } catch (e) {
      // 氛围层出错不能影响正文：记录下来并停下，主界面照常用
      canvas.dataset.err = String((e && e.message) || e);
      stop();
      return;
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

  resize();
  canvas.dataset.ready = '1';
  canvas.dataset.stars = String(STARS);
  canvas.dataset.particles = String(COUNT);
  canvas.dataset.particleRange = [Math.min(...dots.map(d => d.r)), Math.max(...dots.map(d => d.r))].map(v => v.toFixed(1)).join('-');
  if (reduce) {
    render(0, performance.now());
  } else {
    start();
  }

  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pointermove', (e) => {
    pointer.tx = e.clientX / (window.innerWidth || 1);
    pointer.ty = e.clientY / (window.innerHeight || 1);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else if (!reduce) start();
  });
}
