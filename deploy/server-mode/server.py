#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""工作台 · 服务器模式数据服务（Linux 版）
等价实现 serve.ps1 的 /api 接口：前端探测到 /api/meta 就自动切到服务器模式，
数据统一存在服务器上的 data.json，带时间戳备份。

仅用 Python 标准库，Python 3.6+ 即可。

用法：
    python3 server.py --dir /var/lib/gongzuotai --port 8788

接口（与 serve.ps1 一致）：
    GET  /api/meta        → { ok, dataFile, exists, size, mtime, backupDir, version }
    GET  /api/state       → { ok, data, brokenBackup }
    POST /api/state       → 保存整份 JSON；{ ok, savedAt } 或 400 { ok:false, error }
    POST /api/backup      → 立即备份一份 → { ok, file, name, path }
    GET  /api/backups     → { ok, files: [{ name, size, time }] }
    POST /api/restore     → body {"name": "data-20261129-093000.json"} → { ok, restored, guard }
    POST /api/open-folder → { ok, path }（服务器上只是返回路径，不会弹窗口）

安全提示：/api/state 无鉴权，任何能访问的人都能改数据。
个人使用建议在 Nginx 层给 /api/ 加 basic auth（见 nginx-server.conf 注释）。
"""

import argparse
import json
import os
import re
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VERSION = "1.0"
BACKUP_NAME = re.compile(r"^data-\d{8}-\d{6}(-\d+)?\.json$")


def now_stamp():
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def iso_time():
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


class GongzuotaiServer:
    def __init__(self, data_dir):
        self.data_dir = os.path.abspath(data_dir)
        self.data_file = os.path.join(self.data_dir, "data.json")
        self.backup_dir = os.path.join(self.data_dir, "backups")
        os.makedirs(self.data_dir, exist_ok=True)
        os.makedirs(self.backup_dir, exist_ok=True)

    # ---- helpers ----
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
            # 坏数据不覆盖：挪到 data.broken-<时间戳>.json，再以空数据启动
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
        # 恢复前先把当前数据另存一份，防手滑
        guard_dest, guard_name = self._backup(f"data-{now_stamp()}-pre-restore.json")
        self._save(parsed)
        return 200, {"ok": True, "restored": name, "guard": os.path.basename(guard_dest)}


class Handler(BaseHTTPRequestHandler):
    server_version = "Gongzuotai/1.0"
    app = None  # 由 main 注入

    def log_message(self, fmt, *args):
        pass  # 安静模式；要看访问日志就删掉这行

    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = 0
        if length <= 0 or length > 16 * 1024 * 1024:
            return b""
        return self.rfile.read(length)

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/meta":
            return self._send(200, self.app.meta())
        if path == "/api/state":
            return self._send(200, self.app.get_state())
        if path == "/api/backups":
            return self._send(200, self.app.list_backups())
        return self._send(404, {"ok": False, "error": "没有这个接口"})

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        body = self._read_body().decode("utf-8", errors="replace")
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
    ap = argparse.ArgumentParser(description="工作台 服务器模式数据服务")
    ap.add_argument("--dir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"),
                    help="数据目录（data.json 与 backups/ 所在，默认脚本旁的 data/）")
    ap.add_argument("--port", type=int, default=8788)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()

    app = GongzuotaiServer(args.dir)
    Handler.app = app
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"工作台数据服务已启动: http://{args.host}:{args.port}")
    print(f"数据文件: {app.data_file}")
    print(f"备份目录: {app.backup_dir}")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
