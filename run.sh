#!/usr/bin/env bash
# Starts DineSync on Linux/macOS. Phones on the same network can connect unless DINESYNC_HOST=127.0.0.1.
# Set DINESYNC_DEV=1 for developer mode with live reload (not for service).
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"
if [[ -f backend/venv/bin/python ]]; then PYTHON_CMD="$DIR/backend/venv/bin/python"; else PYTHON_CMD="$DIR/backend/venv/Scripts/python.exe"; fi
DINESYNC_HOST="${DINESYNC_HOST:-0.0.0.0}"
BACKEND_PID=""; FRONTEND_PID=""
cleanup() {
  [[ -z "$BACKEND_PID" ]] || kill "$BACKEND_PID" 2>/dev/null || true
  [[ -z "$FRONTEND_PID" ]] || kill "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT TERM
MODE=(preview)
if [[ "${DINESYNC_DEV:-0}" == "1" ]]; then MODE=(); else (cd frontend && node node_modules/vite/bin/vite.js build --logLevel error); fi
"$PYTHON_CMD" -m uvicorn main:app --app-dir backend --host "$DINESYNC_HOST" --port 8000 &
BACKEND_PID=$!
(cd frontend && exec node node_modules/vite/bin/vite.js "${MODE[@]}" --host "$DINESYNC_HOST" --port 5173 --strictPort) &
FRONTEND_PID=$!
printf '%s\n' 'Starting DineSync. When both servers report ready, open http://localhost:5173/' 'Press Ctrl+C to stop.'
wait -n "$BACKEND_PID" "$FRONTEND_PID"
