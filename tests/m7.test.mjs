import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { startServer, stopServer, dumpDom, extractResult, ROOT, httpFetch } from './helpers.mjs';

let S;
before(async () => { S = await startServer({ port: 8796 }); });
after(() => stopServer(S));

describe('M7 · 打磨与质量底线', () => {

  test('快捷键、长列表截断、空状态巡检、单页刷新都正常', async () => {
    const dom = await dumpDom(`${S.base}/tests/browser.html?suite=polish`, 50000);
    const checks = extractResult(dom);
    const failed = checks.filter(c => !c.ok);
    assert.equal(failed.length, 0, '未通过：' + JSON.stringify(failed, null, 2));
    assert.ok(checks.length >= 22, '检查项太少：' + checks.length);
  });

  test('前端源码里没有任何外链资源', () => {
    const files = [];
    const walk = (dir) => {
      for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, f.name);
        if (f.isDirectory()) { if (!['tests', 'node_modules', 'backups', '_snapshots'].includes(f.name)) walk(p); }
        else if (/\.(html|css|js)$/.test(f.name)) files.push(p);
      }
    };
    walk(ROOT);
    assert.ok(files.length >= 10, '源码文件太少');
    const offenders = [];
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      const matches = text.match(/https?:\/\/[^\s"'`)<>]+/g) || [];
      for (const m of matches) {
        if (m.includes('127.0.0.1') || m.includes('localhost')) continue;
        offenders.push(`${path.relative(ROOT, f)}: ${m}`);
      }
    }
    assert.deepEqual(offenders, [], '发现外部资源引用：' + JSON.stringify(offenders));
  });

  test('每个视图文件都真实实现（不再是占位）', () => {
    const dir = path.join(ROOT, 'js', 'views');
    for (const name of ['home.js', 'plan.js', 'media.js', 'dev.js', 'consult.js', 'fitness.js', 'diet.js', 'play.js', 'settings.js']) {
      const text = fs.readFileSync(path.join(dir, name), 'utf8');
      assert.ok(text.length > 2000, `${name} 太短，疑似占位`);
      assert.ok(/export default/.test(text), `${name} 没有导出默认对象`);
    }
  });

  test('所有集合都有对应的视图用到（没有写了不用的死代码）', () => {
    const all = ['dayPlans', 'todos', 'memos', 'contents', 'publishStats', 'accounts', 'projects', 'tasks',
      'devLogs', 'clients', 'sessions', 'fitnessPlan', 'workouts', 'bodyMetrics', 'meals', 'foodLibrary',
      'games', 'playLogs', 'leisure'];
    const dir = path.join(ROOT, 'js');
    const read = (p) => fs.readFileSync(p, 'utf8');
    const views = fs.readdirSync(path.join(dir, 'views')).map(f => read(path.join(dir, 'views', f))).join('\n');
    const model = read(path.join(dir, 'model.js'));
    const summary = read(path.join(dir, 'summary.js'));
    const settings = read(path.join(dir, 'views', 'settings.js'));
    const hay = views + model + summary + settings;
    const missing = all.filter(c => !hay.includes(`'${c}'`));
    assert.deepEqual(missing, [], '这些集合没有视图使用：' + missing.join(','));
  });
});

describe('M7 · 启动脚本的硬性要求（回归：曾因换行符导致双击打不开）', () => {

  test('serve.bat 必须是 CRLF 换行的纯 ASCII', () => {
    const buf = fs.readFileSync(path.join(ROOT, 'serve.bat'));
    const text = buf.toString('latin1');

    // 1) 只允许 CRLF：出现单独的 LF，cmd.exe 会把命令切错，窗口一闪就没了
    const stripped = text.split('\r\n').join('');
    assert.equal(stripped.includes('\n'), false, 'serve.bat 存在单独 LF 换行，cmd.exe 会解析失败');
    assert.ok(text.includes('\r\n'), 'serve.bat 没有 CRLF 换行');

    // 2) 只允许 ASCII：中文 Windows 的 cmd 按 GBK 读批处理
    const bad = [...buf].filter(b => b > 0x7e || (b < 0x20 && b !== 0x0d && b !== 0x0a));
    assert.deepEqual(bad, [], 'serve.bat 含非 ASCII 字节：' + bad.map(b => b.toString(16)).join(','));

    // 3) 关键命令还在
    assert.match(text, /powershell/i);
    assert.match(text, /ExecutionPolicy\s+Bypass/i);
    assert.match(text, /serve\.ps1/);
    assert.match(text, /pause/, '失败时要停住，否则窗口一闪而过看不到报错');
  });

  test('serve.ps1 是 UTF-8 带 BOM，且保留关键实现', () => {
    const buf = fs.readFileSync(path.join(ROOT, 'serve.ps1'));
    assert.deepEqual([...buf.slice(0, 3)], [0xef, 0xbb, 0xbf], 'serve.ps1 必须是 UTF-8 BOM，否则 PowerShell 5.1 按 GBK 读会语法报错');
    const text = buf.toString('utf8');
    assert.match(text, /TcpListener/, '应使用 TcpListener（HttpListener 非管理员会 AccessDenied）');
    assert.match(text, /\.tmp/, '写入要经过 .tmp 再替换（原子写）');
    assert.match(text, /IsReadOnly/, '只读文件要明确拒绝，不能绕过');
  });
});

describe('M7 · 快捷入口', () => {

  test('已有实例在跑时，再启动会直接退出，不会占掉第二个端口', async () => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'serve.ps1'),
       '-Port', '8796', '-NoBrowser', '-DataDir', S.dir],
      { cwd: ROOT, stdio: 'ignore', windowsHide: true }
    );
    const code = await new Promise((resolve) => {
      const timer = setTimeout(() => { try { child.kill(); } catch { } resolve('timeout'); }, 20000);
      child.on('close', (c) => { clearTimeout(timer); resolve(c); });
      child.on('error', () => { clearTimeout(timer); resolve('error'); });
    });
    assert.notEqual(code, 'timeout', '第二个实例没有及时退出（会开出两个服务）');
    assert.equal(code, 0, '已有实例时应正常退出');
    const r = await httpFetch(`${S.base}/api/state`);
    assert.equal(r.status, 200, '原实例应继续可用');
  });

  test('快捷方式依赖的资源就位：图标 + 一键生成脚本', () => {
    const ico = path.join(ROOT, 'assets', 'icon.ico');
    assert.ok(fs.existsSync(ico), '缺少 assets/icon.ico');
    const buf = fs.readFileSync(ico);
    assert.deepEqual([...buf.slice(0, 4)], [0, 0, 1, 0], 'icon.ico 不是合法 ICO');
    assert.ok(buf.length > 1000, '图标文件太小');

    const script = path.join(ROOT, 'tools', 'setup-shortcut.ps1');
    assert.ok(fs.existsSync(script), '缺少 tools/setup-shortcut.ps1');
    const t = fs.readFileSync(script, 'utf8');
    assert.match(t, /serve\.bat/, '快捷方式应指向 serve.bat');
    assert.match(t, /CreateShortcut/, '应使用 WScript.Shell 创建快捷方式');
    assert.match(t, /icon\.ico/, '应设置自定义图标');
  });
});

describe('M7 · 服务端接口完整性', () => {

  test('/api/meta 返回数据文件信息', async () => {
    const r = await httpFetch(`${S.base}/api/meta`);
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.match(j.dataFile, /data\.json$/);
    assert.match(j.backupDir, /backups$/);
  });

  test('/api/restore 拒绝非法文件名', async () => {
    const r = await httpFetch(`${S.base}/api/restore`, { method: 'POST', body: JSON.stringify({ name: '../../serve.ps1' }) });
    assert.equal(r.status, 400);
  });
});
