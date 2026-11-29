#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""工作台 · 服务器模式数据服务（Linux 版）
等价实现 serve.ps1 的 /api 接口，并增加单用户登录（可选）：
前端探测到 /api/meta 就自动切到服务器模式，数据统一存在服务器上的 data.json。

仅用 Python 标准库，Python 3.6+。

用法：
    # 设登录密码（auth.json 生成在数据目录里）：
    python3 server.py --dir /var/lib/gongzuotai --set-password '你的密码'

    # 正常启动（--web 可选：同时托管静态站点，便于本地测试）：
    python3 server.py --dir /var/lib/gongzuotai --port 8788 --web /usr/share/nginx/html

    # 测试便利：用环境变量 GZT_PASSWORD 指定密码启动（不落盘）
    GZT_PASSWORD=test123 python3 server.py --dir /tmp/wb --port 8847 --web /repo

接口：
    GET  /api/meta         → { ok, dataFile, exists, size, mtime, backupDir, version }（公开，用于模式探测）
    GET  /api/session      → { ok, loggedIn, loginEnabled }
    POST /api/login        → body {"password": "..."}；成功 Set-Cookie: wb_session
    POST /api/logout       → 销毁会话
    以下接口在启用登录后都需要有效会话（否则 401）：
    GET/POST /api/state、POST /api/backup、GET /api/backups、POST /api/restore、POST /api/open-folder

安全提示：登录失败有节流（同 IP 连续 5 次错锁 60 秒）；密码 PBKDF2 哈希存 auth.json。
"""

import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import time
from datetime import datetime
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn

try:  # Python 3.7+ 直接有；老 Python（如 3.6）自己混一个
    from http.server import ThreadingHTTPServer
except ImportError:
    class ThreadingHTTPServer(ThreadingMixIn, HTTPServer):
        daemon_threads = True

VERSION = "1.1"
BACKUP_NAME = re.compile(r"^data-\d{8}-\d{6}(-\d+)?\.json$")
SESSION_TTL = 30 * 24 * 3600          # 会话 30 天
PBKDF2_ROUNDS = 120000
LOGIN_MAX_FAILS = 5                   # 连续错 5 次
LOGIN_LOCK_SECONDS = 60               # 锁 60 秒

MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/plain; charset=utf-8",
    ".webm": "video/webm",
    ".mp4": "video/mp4",
    ".webmanifest": "application/manifest+json",
}


def now_stamp():
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def iso_time():
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


class GongzuotaiServer:
    def __init__(self, data_dir, web_dir=None):
        self.data_dir = os.path.abspath(data_dir)
        self.data_file = os.path.join(self.data_dir, "data.json")
        self.backup_dir = os.path.join(self.data_dir, "backups")
        self.auth_file = os.path.join(self.data_dir, "auth.json")
        self.web_dir = os.path.abspath(web_dir) if web_dir else None
        os.makedirs(self.data_dir, exist_ok=True)
        os.makedirs(self.backup_dir, exist_ok=True)
        self.sessions = {}                       # token -> 过期时间戳（落盘，重启不掉登录）
        self.sessions_file = os.path.join(self.data_dir, "sessions.json")
        self.fails = {}                          # ip -> [次数, 锁定截止时间戳]
        self._pw_salt = None                     # GZT_PASSWORD 内存模式
        self._pw_hash = None
        self._load_sessions()
        env_pw = os.environ.get("GZT_PASSWORD")
        if env_pw:
            self._set_password_in_memory(env_pw)

    # ---- 会话持久化 ----
    def _load_sessions(self):
        try:
            with open(self.sessions_file, "r", encoding="utf-8") as f:
                raw = json.load(f)
            self.sessions = {k: float(v) for k, v in raw.items() if isinstance(v, (int, float))}
        except Exception:
            self.sessions = {}

    def _save_sessions(self):
        tmp = self.sessions_file + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(self.sessions, f)
        os.replace(tmp, self.sessions_file)

    # ---- 密码 ----
    @staticmethod
    def _hash(plain, salt_hex):
        return hashlib.pbkdf2_hmac("sha256", plain.encode("utf-8"), bytes.fromhex(salt_hex), PBKDF2_ROUNDS).hex()

    def _set_password_in_memory(self, plain):
        salt = secrets.token_hex(16)
        self._pw_salt = salt
        self._pw_hash = self._hash(plain, salt)

    def set_password(self, plain):
        """把密码写进数据目录的 auth.json（覆盖旧密码）"""
        if not plain or len(plain) < 6:
            raise ValueError("密码至少 6 位")
        salt = secrets.token_hex(16)
        h = self._hash(plain, salt)
        with open(self.auth_file + ".tmp", "w", encoding="utf-8") as f:
            json.dump({"salt": salt, "hash": h}, f, ensure_ascii=False)
        os.replace(self.auth_file + ".tmp", self.auth_file)
        self._pw_salt, self._pw_hash = salt, h

    def login_enabled(self):
        return self._pw_hash is not None or os.path.exists(self.auth_file)

    def check_password(self, plain):
        if not self.login_enabled():
            return False
        salt = self._pw_salt
        h = self._pw_hash
        if h is None:
            try:
                with open(self.auth_file, "r", encoding="utf-8") as f:
                    cfg = json.load(f)
                salt, h = cfg.get("salt"), cfg.get("hash")
            except Exception:
                return False
        if not salt or not h:
            return False
        return hmac.compare_digest(self._hash(plain, salt), h)

    # ---- 会话 ----
    def _clean_sessions(self):
        now = time.time()
        before = len(self.sessions)
        for t in [t for t, exp in self.sessions.items() if exp < now]:
            self.sessions.pop(t, None)
        if len(self.sessions) != before:
            self._save_sessions()

    def create_session(self):
        self._clean_sessions()
        token = secrets.token_hex(32)
        self.sessions[token] = time.time() + SESSION_TTL
        self._save_sessions()
        return token

    def valid_session(self, token):
        self._clean_sessions()
        return bool(token) and self.sessions.get(token, 0) > time.time()

    def drop_session(self, token):
        if token in self.sessions:
            self.sessions.pop(token, None)
            self._save_sessions()

    # ---- 登录节流 ----
    def check_throttle(self, ip):
        now = time.time()
        cnt, lock_until = self.fails.get(ip, (0, 0))
        if lock_until > now:
            return lock_until - now
        return 0

    def record_fail(self, ip):
        now = time.time()
        cnt, _ = self.fails.get(ip, (0, 0))
        cnt += 1
        lock_until = now + LOGIN_LOCK_SECONDS if cnt >= LOGIN_MAX_FAILS else 0
        self.fails[ip] = (0 if lock_until else cnt, lock_until)

    def record_ok(self, ip):
        self.fails.pop(ip, None)

    # ---- 数据文件 ----
    def _read_json(self, path):
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None

    def _unique_path(self, directory, name):
        path = os.path.join(directory, name)
        stem, ext = os.path.splitext(name)
        i = 2
        while os.path.exists(path):
            path = os.path.join(directory, f"{stem}-{i}{ext}")
            i += 1
        return path

    def _save(self, data):
        tmp = self.data_file + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        os.replace(tmp, self.data_file)

    def _backup(self, name=None):
        name = name or f"data-{now_stamp()}.json"
        dest = self._unique_path(self.backup_dir, name)
        if os.path.exists(self.data_file):
            with open(self.data_file, "rb") as src, open(dest, "wb") as dst:
                dst.write(src.read())
        else:
            with open(dest, "w", encoding="utf-8") as f:
                json.dump({"version": 1}, f, ensure_ascii=False)
        return dest, os.path.basename(dest)

    # ---- API 实现（语义与 serve.ps1 对齐）----
    def meta(self):
        exists = os.path.exists(self.data_file)
        size = 0
        mtime = None
        if exists:
            st = os.stat(self.data_file)
            size = st.st_size
            mtime = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%dT%H:%M:%S")
        return {
            "ok": True,
            "dataFile": self.data_file,
            "exists": exists,
            "size": size,
            "mtime": mtime,
            "backupDir": self.backup_dir,
            "version": VERSION,
        }

    def get_state(self):
        if not os.path.exists(self.data_file):
            return {"ok": True, "data": None, "brokenBackup": None}
        parsed = self._read_json(self.data_file)
        if parsed is None or not isinstance(parsed, dict):
            dest = self._unique_path(self.data_dir, f"data.broken-{now_stamp()}.json")
            os.replace(self.data_file, dest)
            return {"ok": True, "data": None, "brokenBackup": os.path.basename(dest)}
        return {"ok": True, "data": parsed, "brokenBackup": None}

    def save_state(self, text):
        try:
            data = json.loads(text)
        except Exception:
            return 400, {"ok": False, "error": "JSON 不合法，数据未写入"}
        if not isinstance(data, dict):
            return 400, {"ok": False, "error": "JSON 不合法，数据未写入"}
        self._save(data)
        return 200, {"ok": True, "savedAt": iso_time()}

    def do_backup(self):
        dest, name = self._backup()
        return {"ok": True, "file": name, "name": name, "path": dest}

    def list_backups(self):
        files = []
        if os.path.isdir(self.backup_dir):
            for f in sorted(os.listdir(self.backup_dir)):
                if not f.endswith(".json"):
                    continue
                p = os.path.join(self.backup_dir, f)
                if not os.path.isfile(p):
                    continue
                files.append({
                    "name": f,
                    "size": os.path.getsize(p),
                    "time": datetime.fromtimestamp(os.path.getmtime(p)).strftime("%Y-%m-%dT%H:%M:%S"),
                })
        files = files[-300:]
        return {"ok": True, "files": files}

    def restore(self, name):
        if not name or not BACKUP_NAME.match(name):
            return 400, {"ok": False, "error": "备份文件名不合法"}
        src = os.path.join(self.backup_dir, name)
        if not os.path.isfile(src):
            return 404, {"ok": False, "error": "找不到这份备份"}
        parsed = self._read_json(src)
        if parsed is None:
            return 400, {"ok": False, "error": "备份内容不是合法 JSON"}
        guard_dest, _guard_name = self._backup(f"data-{now_stamp()}-pre-restore.json")
        self._save(parsed)
        return 200, {"ok": True, "restored": name, "guard": os.path.basename(guard_dest)}

    # ---- 静态文件 ----
    def serve_static(self, path):
        """返回 (bytes, mime) 或 None"""
        if not self.web_dir:
            return None
        rel = path.split("?", 1)[0].lstrip("/")
        if rel == "":
            rel = "index.html"
        full = os.path.realpath(os.path.join(self.web_dir, rel.replace("/", os.sep)))
        if not (full == self.web_dir or full.startswith(self.web_dir + os.sep)):
            return None
        if not os.path.isfile(full):
            return None
        ext = os.path.splitext(full)[1].lower()
        mime = MIME.get(ext) or mimetypes.guess_type(full)[0] or "application/octet-stream"
        with open(full, "rb") as f:
            return f.read(), mime


class Handler(BaseHTTPRequestHandler):
    server_version = "Gongzuotai/1.1"
    app = None  # 由 main 注入

    def log_message(self, fmt, *args):
        pass  # 安静模式；要看访问日志就删掉这行

    # ---- 基础 ----
    def _cookies(self):
        jar = SimpleCookie(self.headers.get("Cookie", ""))
        return {k: v.value for k, v in jar.items()}

    def _session_token(self):
        return self._cookies().get("wb_session", "")

    def _authed(self):
        """登录没启用 → 一律放行（兼容本地无密码模式）；启用了 → 校验会话"""
        if not self.app.login_enabled():
            return True
        return self.app.valid_session(self._session_token())

    def _send(self, status, payload, extra_headers=None):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, status, mime, data):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _unauthorized(self):
        return self._send(401, {"ok": False, "error": "未登录"})

    def _read_body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > 16 * 1024 * 1024:
            return b""
        return self.rfile.read(length)

    def _client_ip(self):
        return self.client_address[0]

    # ---- GET ----
    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/meta":
            return self._send(200, self.app.meta())
        if path == "/api/session":
            return self._send(200, {
                "ok": True,
                "loggedIn": self._authed(),
                "loginEnabled": self.app.login_enabled(),
            })
        # 静态文件公开（登录只保护 /api 数据接口）
        static = self.app.serve_static(self.path)
        if static is not None:
            data, mime = static
            return self._send_bytes(200, mime, data)
        if not self._authed():
            return self._unauthorized()
        if path == "/api/state":
            return self._send(200, self.app.get_state())
        if path == "/api/backups":
            return self._send(200, self.app.list_backups())
        return self._send(404, {"ok": False, "error": "没有这个接口"})

    def do_HEAD(self):
        self.do_GET()

    # ---- POST ----
    def do_POST(self):
        path = self.path.split("?", 1)[0]
        body = self._read_body().decode("utf-8", errors="replace")
        ip = self._client_ip()

        if path == "/api/login":
            if not self.app.login_enabled():
                return self._send(400, {"ok": False, "error": "未配置密码"})
            wait = self.app.check_throttle(ip)
            if wait > 0:
                return self._send(429, {"ok": False, "error": f"尝试太多次，请 {int(wait)} 秒后再试"})
            try:
                pw = json.loads(body).get("password", "") if body else ""
            except Exception:
                pw = ""
            if not self.app.check_password(pw):
                self.app.record_fail(ip)
                return self._send(401, {"ok": False, "error": "密码不对"})
            self.app.record_ok(ip)
            token = self.app.create_session()
            return self._send(200, {"ok": True}, {
                "Set-Cookie": f"wb_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={SESSION_TTL}"
            })

        if path == "/api/logout":
            self.app.drop_session(self._session_token())
            return self._send(200, {"ok": True}, {
                "Set-Cookie": "wb_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
            })

        if not self._authed():
            return self._unauthorized()
        if path == "/api/state":
            status, payload = self.app.save_state(body)
            return self._send(status, payload)
        if path == "/api/backup":
            return self._send(200, self.app.do_backup())
        if path == "/api/restore":
            try:
                name = json.loads(body).get("name") if body else None
            except Exception:
                name = None
            status, payload = self.app.restore(name)
            return self._send(status, payload)
        if path == "/api/open-folder":
            return self._send(200, {"ok": True, "path": self.app.data_dir})
        return self._send(404, {"ok": False, "error": "没有这个接口"})


def main():
    ap = argparse.ArgumentParser(description="工作台 服务器模式数据服务（含单用户登录）")
    ap.add_argument("--dir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"),
                    help="数据目录（data.json / backups / auth.json 所在）")
    ap.add_argument("--port", type=int, default=8788)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--web", default=None, help="可选：同时托管静态站点的目录")
    ap.add_argument("--set-password", nargs="?", const="__PROMPT__", default=None,
                    help="设置登录密码后退出；不给值则从 GZT_SET_PASSWORD 或终端提示读取")
    args = ap.parse_args()

    app = GongzuotaiServer(args.dir, web_dir=args.web)

    if args.set_password is not None:
        plain = args.set_password
        if plain == "__PROMPT__":
            plain = os.environ.get("GZT_SET_PASSWORD")
            if not plain:
                try:
                    import getpass
                    plain = getpass.getpass("新密码（至少 6 位）：")
                except Exception:
                    plain = ""
        try:
            app.set_password(plain)
            print("密码已设置：", app.auth_file)
        except ValueError as e:
            print("设置失败：", e)
            raise SystemExit(1)
        return

    Handler.app = app
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"工作台数据服务已启动: http://{args.host}:{args.port}")
    print(f"数据文件: {app.data_file}")
    print(f"登录: {'已启用' if app.login_enabled() else '未启用（用 --set-password 设置）'}")
    if app.web_dir:
        print(f"静态站点: {app.web_dir}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
