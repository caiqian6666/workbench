/* 工作台 · 登录页（单用户方案 A）
   只在「服务器模式 + 服务器启用登录」时出现；电脑版（serve.ps1）和网页版（localStorage）
   都没有登录，一切照旧。

   流程：boot 时先问 /api/session → 没启用/已登录 直接放行；
   否则弹出覆盖层，密码正确后（服务器种下 wb_session Cookie）由调用方继续启动。 */

import { fetchSession, login, logout } from './persist.js';

let overlay = null;   // { el, onSuccess }
let cached = null;    // { loginEnabled, loggedIn }

/** 同步读缓存的会话信息（未探测过返回 null） */
export function getAuthInfo() {
  return cached;
}

export async function refreshAuthInfo() {
  cached = await fetchSession();
  return cached;
}

/** 如果服务器要求登录且当前没登录，弹登录页；否则直接继续 */
export async function ensureAuth(onReady) {
  await refreshAuthInfo();
  if (!cached || !cached.loginEnabled || cached.loggedIn) {
    onReady();
    return;
  }
  showLogin(onReady);
}

export function showLogin(onSuccess) {
  if (overlay) { overlay.onSuccess = onSuccess; return; }

  const el = document.createElement('div');
  el.className = 'auth-overlay';
  el.innerHTML = `
    <form class="auth-box" id="auth-form">
      <h1 class="auth-title">工作台</h1>
      <p class="auth-sub">登录后才能读写数据</p>
      <input class="auth-input" id="auth-password" type="password"
             autocomplete="current-password" placeholder="密码" required>
      <p class="auth-error" id="auth-error" hidden></p>
      <button class="btn btn-primary auth-submit" type="submit">登录</button>
    </form>`;
  document.body.appendChild(el);
  overlay = { el, onSuccess };

  const pw = el.querySelector('#auth-password');
  const err = el.querySelector('#auth-error');
  const btn = el.querySelector('.auth-submit');

  el.querySelector('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    btn.disabled = true;
    err.hidden = true;
    try {
      await login('', pw.value);
      cached = { loginEnabled: true, loggedIn: true };
      const go = onSuccess;
      hideLogin();
      if (go) go();
    } catch (ex) {
      err.textContent = ex && ex.message ? ex.message : '登录失败';
      err.hidden = false;
      pw.select();
    } finally {
      btn.disabled = false;
    }
  });

  setTimeout(() => pw.focus(), 60);
}

export function hideLogin() {
  if (overlay) {
    overlay.el.remove();
    overlay = null;
  }
}

export function loginVisible() {
  return !!overlay;
}

/** 设置页「退出登录」：清掉会话后刷新，回到登录页 */
export async function logoutAndReload() {
  await logout();
  cached = { loginEnabled: true, loggedIn: false };
  location.reload();
}
