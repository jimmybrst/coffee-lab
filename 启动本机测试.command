#!/bin/zsh
cd "${0:A:h}" || exit 1
url='http://127.0.0.1:8765'
if ! /usr/bin/curl -fsS "$url/api/stock" 2>/dev/null | /usr/bin/grep -q '"revision"'; then
  python3 -B server.py &
  pid=$!
  trap 'kill "$pid" 2>/dev/null' EXIT
  for attempt in {1..30}; do
    /usr/bin/curl -fsS "$url/api/stock" >/dev/null 2>&1 && break
    sleep 0.2
  done
  kill -0 "$pid" 2>/dev/null || exit 1
fi
open "$url/#stock"
if [[ -n "$pid" ]]; then
  echo "测试期间保留本窗口，按 Ctrl+C 停止服务。"
  wait "$pid"
fi
