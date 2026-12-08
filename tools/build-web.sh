#!/usr/bin/env bash
# 网页版打包（Linux/macOS 版，供 GitHub Actions 用；Windows 上用 build-web.ps1）
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/dist"

rm -rf "$OUT"
mkdir -p "$OUT/assets/pet"

cp "$ROOT/index.html" "$ROOT/manifest.webmanifest" "$ROOT/sw.js" "$OUT/"
cp -r "$ROOT/css" "$ROOT/js" "$OUT/"
cp "$ROOT/assets/icon-192.png" "$ROOT/assets/icon-512.png" "$OUT/assets/"
if [ -d "$ROOT/assets/pet" ]; then
  cp -r "$ROOT/assets/pet/." "$OUT/assets/pet/"
fi

echo "网页版已打包到: $OUT（$(find "$OUT" -type f | wc -l) 个文件）"
